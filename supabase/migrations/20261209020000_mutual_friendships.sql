-- Mutual friendships replace one-way profile shares (Cy's Batch 07, PR #51).
-- A friendship starts as a request from a one-use invite code and grants
-- nothing until the other reader accepts it. An accepted friend sees the
-- other's full profile, so the Summary/Full levels go away.
--
-- On 2026-12-09 production held 8 profile shares, all Full and all mutual
-- (4 pairs). Each mutual Full pair becomes an accepted friendship, so nobody
-- loses access they both already granted. Anything else (one-way or Summary
-- shares) is not converted. Old share rows stay for history but no longer
-- authorize anything.
--
-- Challenge, feed and review rules from Batch 07 arrive with those features.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

create table public.friendships (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  state text not null check (state in ('pending', 'accepted', 'declined', 'blocked')),
  blocked_by uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint friendship_order check (user_low < user_high),
  constraint friendship_requester check (requested_by in (user_low, user_high)),
  constraint friendship_blocker check (
    (state = 'blocked' and blocked_by in (user_low, user_high)) or
    (state <> 'blocked' and blocked_by is null)
  )
);
create index friendships_high on public.friendships (user_high, state);
alter table public.friendships enable row level security;
-- Only the SECURITY DEFINER functions below read or change friendships.
revoke all on public.friendships from public, anon, authenticated;

create table public.friend_invite_codes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz
);
create index friend_invite_active on public.friend_invite_codes (owner_id, expires_at)
  where redeemed_at is null;
alter table public.friend_invite_codes enable row level security;
revoke all on public.friend_invite_codes from public, anon, authenticated;

create function public.are_friends(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and p_other is not null and exists (
    select 1 from public.friendships f where f.state = 'accepted'
      and f.user_low = least((select auth.uid()), p_other)
      and f.user_high = greatest((select auth.uid()), p_other)
  );
$$;

-- Every SELECT policy on books, sessions, goals, shelves, profiles and the
-- shared catalog goes through these two, so a revoked friendship takes effect
-- on the very next read, including direct API calls.
create or replace function public.can_view_full(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and (p_owner = (select auth.uid()) or public.are_friends(p_owner));
$$;
create or replace function public.can_view_profile(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and (p_owner = (select auth.uid()) or public.are_friends(p_owner));
$$;

create function public.create_friend_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); code text;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if (select count(*) from public.friend_invite_codes c
      where c.owner_id = me and c.expires_at > now() and c.redeemed_at is null) >= 10 then
    raise exception 'Too many open invitations. Try again later.';
  end if;
  -- 122 random bits: codes cannot be guessed.
  code := upper(replace(gen_random_uuid()::text, '-', ''));
  insert into public.friend_invite_codes (owner_id, invite_code) values (me, code);
  return code;
end;
$$;

-- Redeeming a code sends a PENDING request to the code's owner; it never grants access.
create function public.request_friendship(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  invited public.friend_invite_codes%rowtype;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_code is null or trim(p_code) !~ '^[a-fA-F0-9]{32}$' then
    raise exception 'This invitation is invalid or expired.';
  end if;
  select * into invited from public.friend_invite_codes
    where invite_code = upper(trim(p_code)) and redeemed_at is null and expires_at > now()
    for update;
  if not found or invited.owner_id = me then
    raise exception 'This invitation is invalid or expired.';
  end if;
  insert into public.friendships (user_low, user_high, requested_by, state)
    values (least(me, invited.owner_id), greatest(me, invited.owner_id), me, 'pending')
    on conflict (user_low, user_high) do update
      set state = 'pending', requested_by = excluded.requested_by, blocked_by = null, updated_at = now()
      where public.friendships.state = 'declined'
        and public.friendships.updated_at < now() - interval '1 day';
  if not found then
    raise exception 'A friendship or request already exists, or this person is unavailable.';
  end if;
  update public.friend_invite_codes set redeemed_by = me, redeemed_at = now() where id = invited.id;
  return 'Friend request sent. Wait for the recipient to accept.';
end;
$$;

create function public.friendship_action(p_other uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f public.friendships%rowtype;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_other is null or me = p_other then raise exception 'Invalid reader.'; end if;
  if p_action not in ('accept', 'decline', 'unfriend', 'block', 'unblock', 'cancel') then
    raise exception 'Invalid friendship action.';
  end if;
  select * into f from public.friendships
    where user_low = least(me, p_other) and user_high = greatest(me, p_other) for update;
  if not found then raise exception 'Friend request not found.'; end if;
  if p_action = 'accept' then
    if f.state <> 'pending' or f.requested_by = me then
      raise exception 'Only the recipient can accept a pending request.';
    end if;
    update public.friendships set state = 'accepted', updated_at = now()
      where user_low = f.user_low and user_high = f.user_high;
  elsif p_action = 'decline' then
    if f.state <> 'pending' or f.requested_by = me then
      raise exception 'Only the recipient can decline a pending request.';
    end if;
    update public.friendships set state = 'declined', updated_at = now()
      where user_low = f.user_low and user_high = f.user_high;
  elsif p_action = 'cancel' then
    if f.state <> 'pending' or f.requested_by <> me then
      raise exception 'Only the requester can cancel a pending request.';
    end if;
    delete from public.friendships where user_low = f.user_low and user_high = f.user_high;
  elsif p_action = 'unfriend' then
    if f.state <> 'accepted' then raise exception 'This friendship is not active.'; end if;
    delete from public.friendships where user_low = f.user_low and user_high = f.user_high;
  elsif p_action = 'block' then
    if f.state = 'blocked' and f.blocked_by <> me then raise exception 'This reader is unavailable.'; end if;
    update public.friendships set state = 'blocked', blocked_by = me, updated_at = now()
      where user_low = f.user_low and user_high = f.user_high;
  elsif p_action = 'unblock' then
    if f.state <> 'blocked' or f.blocked_by <> me then
      raise exception 'You have not blocked this reader.';
    end if;
    update public.friendships set state = 'declined', blocked_by = null, updated_at = now()
      where user_low = f.user_low and user_high = f.user_high;
  end if;
  return p_action;
end;
$$;

-- The reader's own relationships, with the other person's display name (and
-- nothing else), so a pending requester can be recognised before accepting.
create function public.my_friendships()
returns table (other_id uuid, display_name text, state text, requested_by uuid, blocked_by uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.other_id, coalesce(nullif(p.display_name, ''), 'Reader'), f.state, f.requested_by,
    f.blocked_by, f.created_at
  from public.friendships f
  cross join lateral (select case when f.user_low = (select auth.uid()) then f.user_high else f.user_low end as other_id) o
  join public.profiles p on p.id = o.other_id
  where (select auth.uid()) in (f.user_low, f.user_high)
  order by (f.state = 'pending') desc, f.created_at desc;
$$;

revoke all on function public.are_friends(uuid), public.create_friend_invite(),
  public.request_friendship(text), public.friendship_action(uuid, text), public.my_friendships()
  from public, anon;
grant execute on function public.are_friends(uuid), public.create_friend_invite(),
  public.request_friendship(text), public.friendship_action(uuid, text), public.my_friendships()
  to authenticated, service_role;

-- Yearly aggregates now cover the reader and their accepted friends.
create or replace function public.get_viewable_profile_summaries(p_year integer default null)
returns table (owner_id uuid, display_name text, year integer, books_finished bigint,
  annual_goal integer, favorites_count bigint, average_rating numeric, reading_minutes bigint,
  audiobook_minutes bigint, combined_minutes bigint, total_minutes bigint, sessions_count bigint)
language sql stable security definer set search_path = '' as $_$
 with scope as (
  select (select auth.uid()) as owner_id
  union
  select case when f.user_low = (select auth.uid()) then f.user_high else f.user_low end
  from public.friendships f
  where f.state = 'accepted' and (select auth.uid()) in (f.user_low, f.user_high)
 ), target as (
  select s.owner_id, coalesce(p_year, extract(year from current_date)::integer) yr
  from scope s where s.owner_id is not null
 )
 select t.owner_id, pr.display_name, t.yr,
    (select count(*) from public.user_books b where b.user_id = t.owner_id
      and (exists (
        select 1 from jsonb_array_elements(b.read_history) pass
        where pass->>'status' = 'finished'
          and coalesce(nullif(substring(pass->>'finished_on' from 1 for 4), ''), pass->>'finished_year') = t.yr::text
          -- A completion is a historical fact independent of the date
          -- reliable reading-session logging began.
          and (
            (pass->>'finished_on' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
            or (nullif(pass->>'finished_on', '') is null and pass->>'finished_year' ~ '^[0-9]{4}$')
          )
      ) or (b.read_history = '[]'::jsonb and b.status = 'finished'
          and extract(year from b.finished_on) = t.yr))),
    coalesce((select g.books_target from public.reading_goals g
      where g.user_id = t.owner_id and g.year = t.yr), 12),
    (select count(*) from public.user_books b where b.user_id = t.owner_id and b.favorite),
    (select round(avg(b.rating), 2) from public.user_books b
      where b.user_id = t.owner_id and b.rating is not null),
    (select coalesce(sum(s.duration_minutes), 0) from public.reading_sessions s
      where s.user_id = t.owner_id and extract(year from s.session_date) = t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode = 'reading'),
    (select coalesce(sum(s.duration_minutes), 0) from public.reading_sessions s
      where s.user_id = t.owner_id and extract(year from s.session_date) = t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode = 'audiobook'),
    (select coalesce(sum(s.duration_minutes), 0) from public.reading_sessions s
      where s.user_id = t.owner_id and extract(year from s.session_date) = t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)
        and s.activity_mode = 'read_listen'),
    (select coalesce(sum(s.duration_minutes), 0) from public.reading_sessions s
      where s.user_id = t.owner_id and extract(year from s.session_date) = t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date)),
    (select count(*) from public.reading_sessions s
      where s.user_id = t.owner_id and extract(year from s.session_date) = t.yr
        and s.session_date >= coalesce(pr.tracking_start_date, pr.created_at::date))
 from target t join public.profiles pr on pr.id = t.owner_id;
$_$;

-- Mutual Full pairs become accepted friendships (decided 2026-12-09).
insert into public.friendships (user_low, user_high, requested_by, state, created_at, updated_at)
select a.owner_id, a.viewer_id, a.owner_id, 'accepted', least(a.created_at, b.created_at), now()
from public.profile_shares a
join public.profile_shares b on b.owner_id = a.viewer_id and b.viewer_id = a.owner_id
where a.owner_id < a.viewer_id and a.access_level = 'full' and b.access_level = 'full';

-- One-way shares and their invite codes no longer grant or create access.
-- The rows stay for history; nobody can read or change them through the API.
drop function public.create_profile_share_invite(text);
drop function public.redeem_profile_share_invite(text);
drop function public.set_profile_share_level(uuid, text);
revoke all on public.profile_shares, public.profile_share_invites from anon, authenticated;
comment on table public.profile_shares is
  'Historical one-way shares (before 2026-12-09). Not an authorization path; see public.friendships.';

commit;
