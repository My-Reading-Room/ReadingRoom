-- Book-group club boards, private discussions, nomination/voting, match-up
-- conversations and dated progress timelines. All reads/writes are owner/
-- member-scoped through SECURITY DEFINER RPCs; table access is denied.

create table public.book_group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.book_groups(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 3 and 160),
  body text not null check (length(trim(body)) between 1 and 5000),
  category text not null check (category in ('general','book-club','recommendation','spoilers','announcement')),
  spoiler boolean not null default false,
  created_at timestamptz not null default now()
);
create index book_group_posts_recent on public.book_group_posts(group_id,created_at desc);
create table public.book_group_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.book_group_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2500),
  created_at timestamptz not null default now()
);
create index book_group_replies_post on public.book_group_replies(post_id,created_at);
create table public.book_group_post_reactions (
  post_id uuid not null references public.book_group_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('heart','fire','book','idea')),
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
create table public.book_group_nominations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.book_groups(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  nominator_id uuid not null references auth.users(id) on delete cascade,
  book_title text not null check (length(trim(book_title)) between 1 and 300),
  book_author text not null default '' check (length(book_author) <= 200),
  created_at timestamptz not null default now()
);
create index book_group_nominations_month on public.book_group_nominations(group_id,month);
create unique index book_group_nomination_unique_title on public.book_group_nominations(group_id,month,lower(trim(book_title)));
create table public.book_group_votes (
  group_id uuid not null references public.book_groups(id) on delete cascade,
  month date not null,
  voter_id uuid not null references auth.users(id) on delete cascade,
  nomination_id uuid not null references public.book_group_nominations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(group_id,month,voter_id)
);
create table public.book_group_picks (
  group_id uuid not null references public.book_groups(id) on delete cascade,
  month date not null,
  nomination_id uuid not null references public.book_group_nominations(id) on delete cascade,
  selected_by uuid references auth.users(id) on delete set null,
  selected_at timestamptz not null default now(),
  primary key(group_id,month)
);
create table public.reader_challenge_messages (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.reading_competitions(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('comment','cheer')),
  body text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index reader_challenge_messages_recent on public.reader_challenge_messages(competition_id,created_at desc);

do $$
declare t text;
begin
  foreach t in array array['book_group_posts','book_group_replies','book_group_post_reactions',
    'book_group_nominations','book_group_votes','book_group_picks','reader_challenge_messages'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
  end loop;
end;
$$;

create function public.my_book_group_hub(p_group uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d date := coalesce(p_month, date_trunc('month',now() at time zone 'UTC')::date);
begin
  if auth.uid() is null or not exists(
    select 1 from public.book_group_members m where m.group_id=p_group and m.user_id=auth.uid()
  ) then raise exception 'This group is unavailable.'; end if;
  if extract(day from d) <> 1 then raise exception 'Choose the first day of a month.'; end if;
  return jsonb_build_object(
    'month',d,
    'selected_id',(select nomination_id from public.book_group_picks where group_id=p_group and month=d),
    'nominations',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'title',n.book_title,'author',n.book_author,
      'by',coalesce(p.display_name,'Reader'),
      'votes',(select count(*) from public.book_group_votes v where v.nomination_id=n.id),
      'mine',exists(select 1 from public.book_group_votes v where v.nomination_id=n.id and v.voter_id=auth.uid())
    ) order by n.created_at,n.id),'[]'::jsonb)
      from public.book_group_nominations n left join public.profiles p on p.id=n.nominator_id
      where n.group_id=p_group and n.month=d),
    'posts',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'title',q.title,'body',q.body,'category',q.category,'spoiler',q.spoiler,
      'author_id',q.author_id,'author',coalesce(p.display_name,'Reader'),'created_at',q.created_at,
      'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'mine',r.user_id=auth.uid())), '[]'::jsonb)
        from public.book_group_post_reactions r where r.post_id=q.id),
      'replies',(select coalesce(jsonb_agg(jsonb_build_object(
          'id',r.id,'author_id',r.author_id,'author',coalesce(rp.display_name,'Reader'),
          'body',r.body,'created_at',r.created_at) order by r.created_at,r.id),'[]'::jsonb)
        from public.book_group_replies r left join public.profiles rp on rp.id=r.author_id
        where r.post_id=q.id)
    ) order by q.created_at desc,q.id desc),'[]'::jsonb)
      from (select * from public.book_group_posts where group_id=p_group order by created_at desc,id desc limit 40) q
      left join public.profiles p on p.id=q.author_id)
  );
end;
$$;

create function public.book_group_hub_action(p_group uuid,p_action text,p_input jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_owner uuid;
  post_id uuid;
  nom_id uuid;
  result uuid;
  d date;
  value_text text;
  current_pick uuid;
begin
  select g.owner_id into v_owner from public.book_groups g
    join public.book_group_members m on m.group_id=g.id and m.user_id=me
    where g.id=p_group;
  if me is null or v_owner is null then raise exception 'This group is unavailable.'; end if;
  if p_action in ('post','reply','nominate') and
    (select count(*) from public.book_group_posts where author_id=me and group_id=p_group and created_at>now()-interval '1 hour') > 30
    then raise exception 'Please post less frequently.'; end if;
  if p_action='post' then
    value_text := trim(coalesce(p_input->>'body',''));
    if length(value_text) not between 1 and 5000
      or length(trim(coalesce(p_input->>'title',''))) not between 3 and 160
      or p_input->>'category' not in ('general','book-club','recommendation','spoilers','announcement')
      then raise exception 'Check your discussion title, category and message.'; end if;
    insert into public.book_group_posts (group_id,author_id,title,body,category,spoiler)
      values(p_group,me,trim(p_input->>'title'),value_text,p_input->>'category',
        coalesce((p_input->>'spoiler')::boolean,false) or p_input->>'category'='spoilers') returning id into result;
    return result;
  elsif p_action in ('reply','react','delete_post','delete_reply') then
    post_id := nullif(p_input->>'post_id','')::uuid;
    if not exists(select 1 from public.book_group_posts where id=post_id and group_id=p_group)
      then raise exception 'Discussion unavailable.'; end if;
    if p_action='reply' then
      value_text:=trim(coalesce(p_input->>'body',''));
      if length(value_text) not between 1 and 2500 then raise exception 'Reply must be 1-2500 characters.'; end if;
      insert into public.book_group_replies(post_id,author_id,body) values(post_id,me,value_text) returning id into result;
      return result;
    elsif p_action='react' then
      value_text:=p_input->>'emoji';
      if value_text not in ('heart','fire','book','idea') then raise exception 'Choose a reaction.'; end if;
      if exists(select 1 from public.book_group_post_reactions where post_id=post_id and user_id=me and emoji=value_text) then
        delete from public.book_group_post_reactions where post_id=post_id and user_id=me;
      else
        insert into public.book_group_post_reactions(post_id,user_id,emoji) values(post_id,me,value_text)
        on conflict(post_id,user_id) do update set emoji=excluded.emoji,created_at=now();
      end if;
      return post_id;
    elsif p_action='delete_post' then
      delete from public.book_group_posts where id=post_id and group_id=p_group and (author_id=me or v_owner=me);
      if not found then raise exception 'Only an author or host can delete this post.'; end if;
      return post_id;
    else
      result:=nullif(p_input->>'reply_id','')::uuid;
      delete from public.book_group_replies where id=result and post_id=post_id and (author_id=me or v_owner=me);
      if not found then raise exception 'Only an author or host can delete this reply.'; end if;
      return result;
    end if;
  elsif p_action in ('nominate','vote','unvote','select') then
    if coalesce(p_input->>'month','') !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Choose a month.'; end if;
    d:=(p_input->>'month'||'-01')::date;
    if d < date_trunc('month',now() at time zone 'UTC')::date - interval '24 months'
      or d > date_trunc('month',now() at time zone 'UTC')::date + interval '18 months'
      then raise exception 'Book club month is outside the supported range.'; end if;
    select nomination_id into current_pick from public.book_group_picks where group_id=p_group and month=d;
    if current_pick is not null then raise exception 'This month’s book has already been selected.'; end if;
    if p_action='nominate' then
      if (select count(*) from public.book_group_nominations where group_id=p_group and month=d and nominator_id=me)>=3
        then raise exception 'You can nominate up to three books per month.'; end if;
      if length(trim(coalesce(p_input->>'title',''))) not between 1 and 300
        or length(trim(coalesce(p_input->>'author','')))>200
        then raise exception 'Enter a book title and an optional author.'; end if;
      insert into public.book_group_nominations(group_id,month,nominator_id,book_title,book_author)
        values(p_group,d,me,trim(p_input->>'title'),trim(coalesce(p_input->>'author','')))
        returning id into result;
      return result;
    end if;
    if p_action='unvote' then
      delete from public.book_group_votes where group_id=p_group and month=d and voter_id=me;
      return p_group;
    end if;
    nom_id:=nullif(p_input->>'nomination_id','')::uuid;
    if not exists(select 1 from public.book_group_nominations where id=nom_id and group_id=p_group and month=d)
      then raise exception 'This nominated book is unavailable.'; end if;
    if p_action='vote' then
      insert into public.book_group_votes(group_id,month,voter_id,nomination_id) values(p_group,d,me,nom_id)
      on conflict(group_id,month,voter_id) do update set nomination_id=excluded.nomination_id,created_at=now();
      return nom_id;
    elsif p_action='select' and v_owner=me then
      -- The host confirms the community vote; ties can be resolved by host choice.
      if (select count(*) from public.book_group_votes where group_id=p_group and month=d)=0
        then raise exception 'Wait for at least one vote before selecting a book.'; end if;
      insert into public.book_group_picks(group_id,month,nomination_id,selected_by) values(p_group,d,nom_id,me);
      return nom_id;
    end if;
  end if;
  raise exception 'This group action is unavailable.';
end;
$$;

create function public.my_competition_conversation(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.reading_competitions%rowtype;
begin
  select * into c from public.reading_competitions where id=p_event;
  if auth.uid() is null or not found or not (
    (c.group_id is null and auth.uid() in (c.creator_id,c.invitee_id))
    or exists(select 1 from public.book_group_members where group_id=c.group_id and user_id=auth.uid())
  ) then raise exception 'This challenge is unavailable.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',m.id,'author_id',m.author_id,'author',coalesce(p.display_name,'Reader'),
    'kind',m.kind,'body',m.body,'created_at',m.created_at) order by m.created_at,m.id)
    from (select * from public.reader_challenge_messages where competition_id=p_event order by created_at desc limit 80) m
    left join public.profiles p on p.id=m.author_id),'[]'::jsonb);
end;
$$;

create function public.competition_conversation_action(p_event uuid,p_action text,p_body text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.reading_competitions%rowtype; me uuid:=auth.uid(); result uuid;
begin
  select * into c from public.reading_competitions where id=p_event;
  if me is null or not found or c.state in ('cancelled','declined') or not (
    (c.group_id is null and me in (c.creator_id,c.invitee_id))
    or exists(select 1 from public.book_group_members where group_id=c.group_id and user_id=me)
  ) then raise exception 'This challenge is unavailable.'; end if;
  if p_action not in ('comment','cheer') then raise exception 'Unsupported conversation action.'; end if;
  if length(trim(p_body)) not between 1 and (case when p_action='comment' then 500 else 25 end)
    then raise exception 'Invalid comment or cheer.'; end if;
  if p_action='cheer' and p_body not in ('👏','🔥','📚','🏆','💚')
    then raise exception 'Choose an available cheer.'; end if;
  if (select count(*) from public.reader_challenge_messages where competition_id=p_event and author_id=me
      and created_at > now()-interval '1 hour')>=30 then raise exception 'Please slow down.'; end if;
  insert into public.reader_challenge_messages(competition_id,author_id,kind,body)
    values(p_event,me,p_action,trim(p_body)) returning id into result;
  return result;
end;
$$;

create function public.my_competition_timeline(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.reading_competitions%rowtype;
begin
  select * into c from public.reading_competitions where id=p_event;
  if auth.uid() is null or not found or not (
    (c.group_id is null and auth.uid() in (c.creator_id,c.invitee_id))
    or exists(select 1 from public.book_group_members where group_id=c.group_id and user_id=auth.uid())
  ) then raise exception 'This challenge is unavailable.'; end if;
  if c.state not in ('open','closed') or c.metric not in ('minutes','tracked_pages','progress_pages') then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.user_id,'name',coalesce(p.display_name,'Reader'),
    'date',x.session_date,'value',x.total) order by x.session_date,x.user_id)
    from (select s.user_id,s.session_date,
      sum(case c.metric
        when 'minutes' then s.duration_minutes
        when 'tracked_pages' then case when s.activity_mode <> 'audiobook' and s.log_type <> 'percent' then coalesce(s.pages_read,0) else 0 end
        when 'progress_pages' then (case when s.activity_mode <> 'audiobook' and s.log_type <> 'percent'
          then coalesce(s.pages_read,0) else 0 end) +
          (case when s.log_type='percent' then coalesce(s.estimated_pages,0) else 0 end)
        else 0 end)::bigint as total
      from public.reading_competition_entries e
      join public.reading_sessions s on s.user_id=e.user_id and s.session_date between c.first_day and
        least(c.last_day,(now() at time zone 'UTC')::date) and s.created_at <= c.cutoff
      where e.competition_id=c.id and s.duration_minutes between 1 and 1440
      group by s.user_id,s.session_date) x
      left join public.profiles p on p.id=x.user_id),'[]'::jsonb);
end;
$$;

revoke all on function public.my_book_group_hub(uuid,date),public.book_group_hub_action(uuid,text,jsonb),
  public.my_competition_conversation(uuid),public.competition_conversation_action(uuid,text,text),
  public.my_competition_timeline(uuid) from public,anon,authenticated;
grant execute on function public.my_book_group_hub(uuid,date),public.book_group_hub_action(uuid,text,jsonb),
  public.my_competition_conversation(uuid),public.competition_conversation_action(uuid,text,text),
  public.my_competition_timeline(uuid) to authenticated;

-- Preserve an exact-pages-only metric and offer an explicitly approximate one.
alter table public.reading_competitions drop constraint reading_competitions_metric_check;
alter table public.reading_competitions add constraint reading_competitions_metric_check
  check (metric in ('minutes','books','goal_days','tracked_pages','progress_pages','longest','busiest','night','weekend'));

-- Add optional estimated progress to challenge scoring without modifying measured speed.
create or replace function reader_internal.reading_competition_score(p_reader uuid,p_metric text,p_first date,p_last date,p_cutoff timestamptz)
returns bigint language sql stable security definer set search_path = '' as $$
  with logs as (
    select session_date,duration_minutes,start_local_time,pages_read,estimated_pages,log_type,activity_mode from public.reading_sessions
    where user_id = p_reader and session_date between p_first and p_last
      and created_at <= p_cutoff and duration_minutes between 1 and 1440
  ), days as (select session_date,sum(duration_minutes) as minutes from logs group by session_date)
  select case p_metric
    when 'longest' then (select max(duration_minutes) from logs)
    when 'busiest' then (select max(minutes) from days)
    when 'progress_pages' then (select sum(case when log_type='percent' then coalesce(estimated_pages,0) else case when activity_mode <> 'audiobook' then coalesce(pages_read,0) else 0 end end) from logs)
    when 'tracked_pages' then (select sum(pages_read) from logs where pages_read > 0 and activity_mode <> 'audiobook' and log_type <> 'percent')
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

create or replace function public.reading_competition_action(p_operation text,p_id uuid default null,p_input jsonb default '{}')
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
  date_from text := p_input->>'first_day';
  date_through text := p_input->>'last_day';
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
    if date_from is not null or date_through is not null then
      if date_from is null or date_through is null
        or date_from !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or date_through !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      then raise exception 'Select valid start and end dates.'; end if;
      first_date := date_from::date;
      last_date := date_through::date;
    elsif duration = 'week' then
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
    if last_date < first_date then raise exception 'The event end must be on or after its start.'; end if;
    if last_date - first_date > 365 then raise exception 'Choose a period of at most 366 days.'; end if;
    if first_date < today - 3660 or first_date > today + 730 then
      raise exception 'Choose a start date within ten years past or two years ahead.';
    end if;
    if grp is null and p_input->>'metric' not in ('minutes','books','goal_days','tracked_pages','progress_pages') then
      raise exception 'Choose a challenge metric.';
    end if;
    insert into public.reading_competitions(group_id,creator_id,invitee_id,label,metric,first_day,last_day,cutoff,state)
    values (grp,me,case when grp is null then friend end,trim(p_input->>'label'),p_input->>'metric',
      first_date,last_date,greatest((last_date + 3)::timestamp at time zone 'UTC',
        now() + interval '2 days'),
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
  if p_operation in ('accept','decline') and c.state = 'invited' and c.invitee_id = me and (today <= c.last_day or (c.last_day < today and now() < c.cutoff)) then
    if p_operation = 'accept' then
      insert into public.reading_competition_entries(competition_id,user_id) values(c.id,me);
      update public.reading_competitions set state = 'open' where id = c.id;
    else update public.reading_competitions set state = 'declined' where id = c.id;
    end if;
  elsif p_operation = 'join' and c.group_id is not null and c.state = 'open' and (today <= c.last_day or (c.last_day < today and now() < c.cutoff)) then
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
