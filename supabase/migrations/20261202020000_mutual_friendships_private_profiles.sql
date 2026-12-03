-- Batch 07: private-by-default mutual friendships. No legacy one-way share
-- becomes an accepted friendship. Do not auto-promote Full/Summary grants.
-- Requires Batch04 (finish RPC) and Batch06 (feed interactions) migrations.

create table public.friendships (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  state text not null check (state in ('pending','accepted','declined','blocked')),
  blocked_by uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_low,user_high),
  constraint friendship_order check (user_low < user_high),
  constraint friendship_requester check (requested_by in (user_low,user_high)),
  constraint friendship_blocker check (
    (state = 'blocked' and blocked_by in (user_low,user_high)) or
    (state <> 'blocked' and blocked_by is null)
  )
);
create index friendships_high on public.friendships(user_high,state);
alter table public.friendships enable row level security;
revoke all on public.friendships from public,anon,authenticated;
-- All changes and relationship names are handled by narrow SECURITY DEFINER RPCs.
-- The table itself is intentionally not readable through PostgREST.

create table public.friend_invite_codes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz
);
create index friend_invite_active on public.friend_invite_codes(owner_id,expires_at)
  where redeemed_at is null;
alter table public.friend_invite_codes enable row level security;
revoke all on public.friend_invite_codes from public,anon,authenticated;

create or replace function public.are_friends(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and p_other is not null and exists (
    select 1 from public.friendships f where f.state = 'accepted'
      and f.user_low = least((select auth.uid()),p_other)
      and f.user_high = greatest((select auth.uid()),p_other)
  );
$$;
revoke all on function public.are_friends(uuid) from public,anon;
grant execute on function public.are_friends(uuid) to authenticated;

create or replace function public.can_view_full(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and
    (p_owner = (select auth.uid()) or public.are_friends(p_owner));
$$;
create or replace function public.can_view_profile(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and
    (p_owner = (select auth.uid()) or public.are_friends(p_owner));
$$;
-- Existing row-level SELECT policies on books, sessions, shelves, reviews, goals
-- and profiles reference the above functions, so revocations take effect on
-- the very next read, including direct authenticated API reads.

create or replace function public.create_friend_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); code text;
begin
  if me is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if (select count(*) from public.friend_invite_codes c
    where c.owner_id=me and c.expires_at > now() and c.redeemed_at is null) >= 10
    then raise exception 'Too many open invitations. Try again later.'; end if;
  -- 122 bits of cryptographically strong randomness, not guessable user IDs.
  code := upper(replace(gen_random_uuid()::text,'-',''));
  insert into public.friend_invite_codes(owner_id,invite_code) values(me,code);
  return code;
end;
$$;
revoke all on function public.create_friend_invite() from public,anon;
grant execute on function public.create_friend_invite() to authenticated;

-- Redeeming a code sends a PENDING friend request to the code's owner.
-- Only the original recipient can accept; redemption never grants access.
create or replace function public.request_friendship(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  invited public.friend_invite_codes%rowtype;
  lo uuid; hi uuid;
begin
  if me is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if p_code is null or length(trim(p_code)) <> 32 or trim(p_code) !~ '^[a-fA-F0-9]{32}$' then
    raise exception 'This invitation is invalid or expired.';
  end if;
  select * into invited from public.friend_invite_codes
    where invite_code = upper(trim(p_code)) and redeemed_at is null
      and expires_at > now() for update;
  if not found or invited.owner_id = me then
    raise exception 'This invitation is invalid or expired.';
  end if;
  lo := least(me,invited.owner_id); hi := greatest(me,invited.owner_id);
  insert into public.friendships(user_low,user_high,requested_by,state)
    values(lo,hi,me,'pending')
    on conflict(user_low,user_high) do update
      set state='pending', requested_by=excluded.requested_by,
        blocked_by=null, updated_at=now()
      where public.friendships.state = 'declined'
        and public.friendships.updated_at < now() - interval '1 day';
  if not found then
    raise exception 'A friendship or request already exists, or this person is unavailable.';
  end if;
  update public.friend_invite_codes set redeemed_by=me,redeemed_at=now() where id=invited.id;
  return 'Friend request sent. Wait for the recipient to accept.';
end;
$$;
revoke all on function public.request_friendship(text) from public,anon;
grant execute on function public.request_friendship(text) to authenticated;

create or replace function public.friendship_action(p_other uuid,p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f public.friendships%rowtype;
begin
  if me is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if p_other is null or me=p_other then raise exception 'Invalid reader.'; end if;
  if p_action not in ('accept','decline','unfriend','block','unblock','cancel') then
    raise exception 'Invalid friendship action.'; end if;
  select * into f from public.friendships
    where user_low=least(me,p_other) and user_high=greatest(me,p_other) for update;
  if not found then raise exception 'Friend request not found.'; end if;
  if p_action = 'accept' then
    if f.state <> 'pending' or f.requested_by=me then
      raise exception 'Only the recipient can accept a pending request.'; end if;
    update public.friendships set state='accepted',blocked_by=null,updated_at=now()
      where user_low=f.user_low and user_high=f.user_high;
  elsif p_action = 'decline' then
    if f.state <> 'pending' or f.requested_by=me then
      raise exception 'Only the recipient can decline a pending request.'; end if;
    update public.friendships set state='declined',updated_at=now()
      where user_low=f.user_low and user_high=f.user_high;
  elsif p_action = 'cancel' then
    if f.state <> 'pending' or f.requested_by<>me then
      raise exception 'Only the requester can cancel a pending request.'; end if;
    delete from public.friendships where user_low=f.user_low and user_high=f.user_high;
  elsif p_action = 'unfriend' then
    if f.state <> 'accepted' then raise exception 'This friendship is not active.'; end if;
    delete from public.friendships where user_low=f.user_low and user_high=f.user_high;
  elsif p_action = 'block' then
    if f.state = 'blocked' and f.blocked_by <> me then
      raise exception 'This reader is unavailable.'; end if;
    update public.friendships set state='blocked',blocked_by=me,updated_at=now()
      where user_low=f.user_low and user_high=f.user_high;
  elsif p_action = 'unblock' then
    if f.state <> 'blocked' or f.blocked_by<>me then
      raise exception 'You have not blocked this reader.'; end if;
    update public.friendships set state='declined',blocked_by=null,updated_at=now()
      where user_low=f.user_low and user_high=f.user_high;
  end if;
  if p_action in ('unfriend','block') then
    -- Cancels open one-to-one competitions; group memberships are independent.
    update public.reading_competitions set state='cancelled'
      where group_id is null and state in ('open','invited') and
        ((creator_id=me and invitee_id=p_other) or (creator_id=p_other and invitee_id=me));
  end if;
  return p_action;
end;
$$;
revoke all on function public.friendship_action(uuid,text) from public,anon;
grant execute on function public.friendship_action(uuid,text) to authenticated;

create or replace function public.my_friendships()
returns table(other_id uuid,display_name text,state text,requested_by uuid,blocked_by uuid,created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select case when f.user_low=auth.uid() then f.user_high else f.user_low end,
    coalesce(nullif(p.display_name,''),'Reader'),f.state,f.requested_by,f.blocked_by,f.created_at
  from public.friendships f
    join public.profiles p on p.id=case when f.user_low=auth.uid() then f.user_high else f.user_low end
  where auth.uid() is not null and auth.uid() in (f.user_low,f.user_high)
  order by (f.state='pending') desc,f.created_at desc;
$$;
revoke all on function public.my_friendships() from public,anon;
grant execute on function public.my_friendships() to authenticated;

-- Old one-way share codes cannot create/restore profile access.
-- Leave historical rows for audit, but remove browser access and RPC entry points.
revoke all on function public.create_profile_share_invite(text) from public,anon,authenticated;
revoke all on function public.redeem_profile_share_invite(text) from public,anon,authenticated;
revoke all on function public.set_profile_share_level(uuid,text) from public,anon,authenticated;
revoke all on public.profile_shares from public,anon,authenticated;
revoke all on public.profile_share_invites from public,anon,authenticated;

-- B06 feed authorization is now identical to the accepted-friend rule.
create or replace function public.can_interact_feed_event(
  p_owner uuid,p_book uuid,p_kind text,p_pass integer,p_session uuid
) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and exists(select 1 from public.user_books b where b.id=p_book and b.user_id=p_owner)
    and (p_owner=auth.uid() or public.are_friends(p_owner))
    and (
      (p_kind='session' and p_session is not null and exists(
        select 1 from public.reading_sessions rs where rs.id=p_session
          and rs.user_id=p_owner and rs.user_book_id=p_book and rs.read_number=p_pass))
      or (p_kind in ('started','finished') and p_session is null and p_pass between 1 and 10000)
      or (p_kind='review' and p_session is null and p_pass=1
        and exists(select 1 from public.book_reviews rv where rv.book_id=p_book
          and rv.user_id=p_owner and rv.published_at is not null))
    );
$$;

-- The formerly Summary-only function cannot be left with an independent
-- legacy-share authorization path. Its full definition is reinstalled below,
-- retaining all original aggregates but replacing its scope with friendship.

CREATE OR REPLACE FUNCTION "public"."get_viewable_profile_summaries"("p_year" integer DEFAULT NULL::integer) RETURNS TABLE("owner_id" "uuid", "display_name" "text", "year" integer, "books_finished" bigint, "annual_goal" integer, "favorites_count" bigint, "average_rating" numeric, "reading_minutes" bigint, "audiobook_minutes" bigint, "combined_minutes" bigint, "total_minutes" bigint, "sessions_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
 with scope as (
  select (select auth.uid()) as owner_id
  union
  select case when f.user_low=(select auth.uid()) then f.user_high else f.user_low end
  from public.friendships f
  where f.state='accepted' and (select auth.uid()) in (f.user_low,f.user_high)
 ), target as (
  select s.owner_id,coalesce(p_year,extract(year from current_date)::integer) yr
  from scope s where s.owner_id is not null
 )
 select t.owner_id,pr.display_name,t.yr,
    (select count(*) from public.user_books b where b.user_id=t.owner_id
      and (exists (
        select 1 from jsonb_array_elements(b.read_history) pass
        where pass->>'status'='finished'
          and coalesce(nullif(substring(pass->>'finished_on' from 1 for 4), ''), pass->>'finished_year')=t.yr::text
          -- A completion is a historical fact independent of the date
          -- reliable reading-session logging began.
          and (
            (pass->>'finished_on' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
            or (nullif(pass->>'finished_on','') is null and pass->>'finished_year' ~ '^[0-9]{4}$')
          )
      ) or (b.read_history='[]'::jsonb and b.status='finished'
          and extract(year from b.finished_on)=t.yr))),
    coalesce((select g.books_target from public.reading_goals g
      where g.user_id=t.owner_id and g.year=t.yr),12),
    (select count(*) from public.user_books b where b.user_id=t.owner_id and b.favorite),
    (select round(avg(b.rating),2) from public.user_books b
      where b.user_id=t.owner_id and b.rating is not null),
    (select coalesce(sum(s.duration_minutes),0) from public.reading_sessions s
      where s.user_id=t.owner_id and extract(year from s.session_date)=t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode='reading'),
    (select coalesce(sum(s.duration_minutes),0) from public.reading_sessions s
      where s.user_id=t.owner_id and extract(year from s.session_date)=t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode='audiobook'),
    (select coalesce(sum(s.duration_minutes),0) from public.reading_sessions s
      where s.user_id=t.owner_id and extract(year from s.session_date)=t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode='read_listen'),
    (select coalesce(sum(s.duration_minutes),0) from public.reading_sessions s
      where s.user_id=t.owner_id and extract(year from s.session_date)=t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)),
    (select count(*) from public.reading_sessions s
      where s.user_id=t.owner_id and extract(year from s.session_date)=t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date))
 from target t join public.profiles pr on pr.id=t.owner_id;
$_$;

-- Challenge creation and acceptance must not use archived one-way shares.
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
    elsif friend is null or friend = me or not public.are_friends(friend)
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
      if not public.are_friends(c.creator_id) then raise exception 'Friendship no longer active.'; end if;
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

-- New relationships are never created from legacy grants, including two reciprocal Full grants.
-- Review any existing 1v1 events with external participants at deployment signoff.

-- Pin B06 comment-throttle trigger search path (schema-security test requires it).
alter function public.limit_feed_comments() set search_path = '';
