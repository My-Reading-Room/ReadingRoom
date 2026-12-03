create table public.book_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  description text not null default '' check (length(description) <= 1000),
  invite_code uuid not null unique default gen_random_uuid()
);
create table public.book_group_members (
  group_id uuid not null references public.book_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index book_group_member_reader on public.book_group_members(user_id);
create table public.reading_competitions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.book_groups(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid references auth.users(id) on delete cascade,
  label text not null check (length(label) between 1 and 100),
  metric text not null check (metric in ('minutes','books','goal_days','tracked_pages','longest','busiest','night','weekend')),
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  cutoff timestamptz not null,
  state text not null check (state in ('invited','open','closed','cancelled','declined')),
  check ((group_id is null) = (invitee_id is not null)),
  check (creator_id is distinct from invitee_id)
);
create table public.reading_competition_entries (
  competition_id uuid not null references public.reading_competitions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  final_score bigint,
  primary key (competition_id, user_id)
);
create table public.reader_challenge_blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  primary key (user_id, blocked_id)
);
do $$
declare t text;
begin
  foreach t in array array['book_groups','book_group_members','reading_competitions',
    'reading_competition_entries','reader_challenge_blocks'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
  end loop;
end;
$$;

-- All reads and writes to group tables go through these narrowly scoped RPCs.
create function public.book_group_action(p_operation text, p_id uuid default null, p_input jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  g public.book_groups%rowtype;
  person uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_operation = 'create' then
    insert into public.book_groups (owner_id,name,description) values
      (me,trim(p_input->>'name'),coalesce(trim(p_input->>'description'),'')) returning * into g;
    insert into public.book_group_members(group_id,user_id) values(g.id,me);
    return g.id;
  end if;
  if p_operation = 'join' then
    select * into g from public.book_groups where invite_code = p_id for update;
    if not found then raise exception 'This group invite is unavailable.'; end if;
    if (select count(*) from public.book_group_members m where m.group_id = g.id) >= 100
        and not exists(select 1 from public.book_group_members m where m.group_id = g.id and m.user_id = me) then
      raise exception 'This group is full.';
    end if;
    insert into public.book_group_members(group_id,user_id) values(g.id,me) on conflict do nothing;
    return g.id;
  end if;
  select * into g from public.book_groups where id = p_id for update;
  if not found or not exists(select 1 from public.book_group_members m where m.group_id = g.id and m.user_id = me)
    then raise exception 'This group is unavailable.'; end if;
  if p_operation = 'leave' and me <> g.owner_id then
    delete from public.book_group_members where group_id = g.id and user_id = me;
    delete from public.reading_competition_entries e using public.reading_competitions c
      where e.competition_id = c.id and c.group_id = g.id and c.state <> 'closed' and e.user_id = me;
  elsif me <> g.owner_id then raise exception 'Only the group owner can make this change.';
  elsif p_operation = 'rotate' then
    update public.book_groups set invite_code = gen_random_uuid() where id = g.id;
  elsif p_operation = 'delete' then
    delete from public.book_groups where id = g.id;
  elsif p_operation in ('transfer','remove') then
    person := (p_input->>'person')::uuid;
    if person = me or not exists(select 1 from public.book_group_members m where m.group_id = g.id and m.user_id = person)
      then raise exception 'Choose a different member of this group.'; end if;
    if p_operation = 'transfer' then
      update public.book_groups set owner_id = person, invite_code = gen_random_uuid() where id = g.id;
    else
      delete from public.book_group_members where group_id = g.id and user_id = person;
      delete from public.reading_competition_entries e using public.reading_competitions c
        where e.competition_id = c.id and c.group_id = g.id and c.state <> 'closed' and e.user_id = person;
    end if;
  else raise exception 'Transfer ownership before leaving.';
  end if;
  return g.id;
end;
$$;

create function public.my_book_groups() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'name',g.name,'description',g.description,'owner_id',g.owner_id,
    'invite_code',case when g.owner_id = auth.uid() then g.invite_code end,
    'members',(select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(p.display_name,'Reader')) order by m.joined_at)
               from public.book_group_members m left join public.profiles p on p.id = m.user_id where m.group_id = g.id)
  ) order by g.name,g.id),'[]'::jsonb)
  from public.book_groups g join public.book_group_members m on g.id = m.group_id where m.user_id = auth.uid()
$$;

-- Only positive recorded minutes and dated finishes contribute; groups never receive book/session rows.
create schema if not exists reader_internal;
revoke all on schema reader_internal from public, anon, authenticated;
create function reader_internal.reading_competition_score(p_reader uuid,p_metric text,p_first date,p_last date,p_cutoff timestamptz)
returns bigint language sql stable security definer set search_path = '' as $$
  with logs as (
    select session_date,duration_minutes,start_local_time,pages_read,activity_mode from public.reading_sessions
    where user_id = p_reader and session_date between p_first and p_last
      and created_at <= p_cutoff and duration_minutes between 1 and 1440
  ), days as (select session_date,sum(duration_minutes) as minutes from logs group by session_date)
  select case p_metric
    when 'longest' then (select max(duration_minutes) from logs)
    when 'busiest' then (select max(minutes) from days)
    when 'tracked_pages' then (select sum(pages_read) from logs where pages_read > 0 and activity_mode <> 'audiobook')
    when 'goal_days' then (select count(*) from days d
      join public.profiles pr on pr.id = p_reader and d.session_date >= coalesce(pr.tracking_start_date,pr.created_at::date)
      where d.minutes >= coalesce(
        (select h.target_minutes from public.reading_goal_history h
          where h.user_id = p_reader and h.effective_date <= d.session_date
            and h.effective_date >= coalesce(pr.tracking_start_date,pr.created_at::date)
          order by h.effective_date desc limit 1),
        pr.tracking_start_goal_minutes,
        (select g.daily_minutes_target from public.reading_goals g
          where g.user_id = p_reader and g.year = extract(year from d.session_date)),
        30
      ))
    when 'night' then (select case when count(start_local_time) >= 5 and count(start_local_time) * 10 >= count(*) * 6
      then round(count(*) filter (where start_local_time >= time '21:00') * 100.0 / nullif(count(start_local_time),0))::bigint end from logs)
    when 'weekend' then (select case when count(*) >= 5
      then round(coalesce(sum(duration_minutes) filter (where extract(dow from session_date) in (0,6)),0) * 100.0 / nullif(sum(duration_minutes),0))::bigint end from logs)
    when 'books' then (select count(*) from public.user_books b where b.user_id = p_reader and (
      (b.status = 'finished' and b.finished_on between p_first and p_last)
      or exists (select 1 from jsonb_array_elements(
            case when jsonb_typeof(b.read_history) = 'array' then b.read_history else '[]'::jsonb end
          ) p where p->>'status' = 'finished' and p->>'finished_on' between p_first::text and p_last::text)))
    else (select sum(duration_minutes) from logs)
  end
$$;

create function public.reading_competition_action(p_operation text,p_id uuid default null,p_input jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.reading_competitions%rowtype;
  grp uuid := (p_input->>'group_id')::uuid;
  friend uuid := (p_input->>'friend_id')::uuid;
  duration text := p_input->>'duration';
  today date := (now() at time zone 'UTC')::date;
  first_date date;
  last_date date;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_operation in ('block','unblock') then
    if p_id is null or p_id = me then raise exception 'Choose a friend.'; end if;
    if p_operation = 'block' then
      insert into public.reader_challenge_blocks values(me,p_id) on conflict do nothing;
      update public.reading_competitions set state = 'cancelled' where state in ('open','invited') and group_id is null
        and ((creator_id = me and invitee_id = p_id) or (creator_id = p_id and invitee_id = me));
    else delete from public.reader_challenge_blocks where user_id = me and blocked_id = p_id;
    end if;
    return p_id;
  end if;
  if p_operation = 'create' then
    if grp is not null then
      perform id from public.book_groups where id = grp for update;
      if not exists(select 1 from public.book_groups g where g.id = grp and g.owner_id = me)
        then raise exception 'Only the group owner can schedule an event.'; end if;
    elsif friend is null or friend = me or not exists(
      select 1 from public.profile_shares s where (s.owner_id = friend and s.viewer_id = me)
        or (s.owner_id = me and s.viewer_id = friend))
      or exists(select 1 from public.reader_challenge_blocks b where
        (b.user_id = me and b.blocked_id = friend) or (b.user_id = friend and b.blocked_id = me))
      then raise exception 'This friend is unavailable for a challenge.';
    end if;
    if duration = 'week' then
      first_date := today + (7 - extract(dow from today)::int);
      last_date := first_date + 6;
    elsif duration = 'month' then
      first_date := (date_trunc('month',today::timestamp) + interval '1 month')::date;
      last_date := (first_date + interval '1 month - 1 day')::date;
    elsif duration = 'year' and grp is not null then
      first_date := (date_trunc('year',today::timestamp) + interval '1 year')::date;
      last_date := make_date(extract(year from first_date)::int,12,31);
    else raise exception 'Choose an eligible timeframe.';
    end if;
    if grp is null and p_input->>'metric' not in ('minutes','books','goal_days','tracked_pages') then
      raise exception 'Choose a challenge metric.';
    end if;
    insert into public.reading_competitions(group_id,creator_id,invitee_id,label,metric,first_day,last_day,cutoff,state)
    values (grp,me,case when grp is null then friend end,trim(p_input->>'label'),p_input->>'metric',
      first_date,last_date,(last_date + 3)::timestamp at time zone 'UTC',
      case when grp is null then 'invited' else 'open' end) returning * into c;
    if grp is null then insert into public.reading_competition_entries(competition_id,user_id) values(c.id,me); end if;
    return c.id;
  end if;
  select * into c from public.reading_competitions where id = p_id;
  if c.group_id is not null then
    perform id from public.book_groups where id = c.group_id for update;
  end if;
  select * into c from public.reading_competitions where id = p_id for update;
  if not found or not (
    (c.group_id is null and me in (c.creator_id,c.invitee_id)) or
    exists (select 1 from public.book_group_members where group_id = c.group_id and user_id = me)
  ) then raise exception 'This event is unavailable.'; end if;
  if p_operation in ('accept','decline') and c.state = 'invited' and c.invitee_id = me and today <= c.last_day then
    if p_operation = 'accept' then
      insert into public.reading_competition_entries(competition_id,user_id) values(c.id,me);
      update public.reading_competitions set state = 'open' where id = c.id;
    else update public.reading_competitions set state = 'declined' where id = c.id;
    end if;
  elsif p_operation = 'join' and c.group_id is not null and c.state = 'open' and today <= c.last_day then
    insert into public.reading_competition_entries(competition_id,user_id) values(c.id,me) on conflict do nothing;
  elsif p_operation = 'leave' and c.group_id is not null and c.state = 'open' and now() < c.cutoff then
    delete from public.reading_competition_entries where competition_id = c.id and user_id = me;
  elsif p_operation = 'cancel' and c.state in ('open','invited') and now() < c.cutoff and
    (c.group_id is null or exists(select 1 from public.book_groups where id = c.group_id and owner_id = me)) then
    update public.reading_competitions set state = 'cancelled' where id = c.id;
  elsif p_operation = 'finalize' and c.state = 'open' and now() >= c.cutoff then
    update public.reading_competition_entries e set final_score =
      reader_internal.reading_competition_score(e.user_id,c.metric,c.first_day,c.last_day,c.cutoff) where e.competition_id = c.id;
    update public.reading_competitions set state = 'closed' where id = c.id;
  else raise exception 'That action is unavailable for this event.';
  end if;
  return c.id;
end;
$$;

create function public.my_reading_competitions(p_group uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'creator_id',c.creator_id,'invitee_id',c.invitee_id,
    'label',c.label,'metric',c.metric,'first_day',c.first_day,'last_day',c.last_day,
    'cutoff',c.cutoff,'state',c.state,
    'cutoff_elapsed',now() >= c.cutoff,'registration_open',(now() at time zone 'UTC')::date <= c.last_day,
    'friend_name',(select display_name from public.profiles where id = case when c.creator_id = auth.uid() then c.invitee_id else c.creator_id end),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object(
                  'id',e.user_id,'name',coalesce(p.display_name,'Reader'),
                  'score',case when c.state = 'closed' then e.final_score
                    when c.state = 'open' then reader_internal.reading_competition_score(e.user_id,c.metric,c.first_day,
                      least(c.last_day,(now() at time zone 'UTC')::date),c.cutoff) end
                ) order by e.user_id),'[]'::jsonb)
              from public.reading_competition_entries e left join public.profiles p on p.id = e.user_id
              where e.competition_id = c.id and c.state in ('open','closed'))
  ) order by c.first_day desc,c.id),'[]'::jsonb)
  from public.reading_competitions c where
    (p_group is null and c.group_id is null and auth.uid() in (c.creator_id,c.invitee_id))
    or (p_group = c.group_id and exists(select 1 from public.book_group_members m
      where m.group_id = p_group and m.user_id = auth.uid()))
$$;

revoke all on function reader_internal.reading_competition_score(uuid,text,date,date,timestamptz) from public,anon,authenticated;
revoke all on function public.book_group_action(text,uuid,jsonb), public.my_book_groups(),
  public.reading_competition_action(text,uuid,jsonb), public.my_reading_competitions(uuid) from public,anon,authenticated;
grant execute on function public.book_group_action(text,uuid,jsonb), public.my_book_groups(),
  public.reading_competition_action(text,uuid,jsonb), public.my_reading_competitions(uuid) to authenticated;
