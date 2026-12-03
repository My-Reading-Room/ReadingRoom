-- Flexible current, upcoming and retrospective reading challenges.
-- The cutoff for a historical event is at least 48 hours after its creation,
-- so participants may opt in and review logged activity. Newly created or
-- backdated sessions count only if created before the event cutoff.
-- Keep the original RPC signature and privilege grants intact.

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
    if grp is null and p_input->>'metric' not in ('minutes','books','goal_days','tracked_pages') then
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


create or replace function public.my_reading_competitions(p_group uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'creator_id',c.creator_id,'invitee_id',c.invitee_id,
    'label',c.label,'metric',c.metric,'first_day',c.first_day,'last_day',c.last_day,
    'cutoff',c.cutoff,'state',c.state,
    'cutoff_elapsed',now() >= c.cutoff,'registration_open',case when c.last_day < (now() at time zone 'UTC')::date
      then now() < c.cutoff else (now() at time zone 'UTC')::date <= c.last_day end,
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

