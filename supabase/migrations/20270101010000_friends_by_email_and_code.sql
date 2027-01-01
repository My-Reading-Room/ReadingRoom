-- Adding friends (#7), redesigned with the maintainer on 2027-01-01:
-- 1. A friend code now makes you friends straight away. Sharing a code is the
--    owner's consent, and using it is the redeemer's, so there is no request
--    left to accept. Codes stay one-use, 122-bit and 7-day.
-- 2. Readers can list and cancel their open codes. With auto-accept this is
--    the safety valve for a code that went to the wrong person.
-- 3. A reader can send a request to an exact email address. The request is
--    stored against the email, whether or not an account has it, and the
--    sender sees "Sent to <email>" until it is accepted, cancelled or expires
--    (30 days). Nothing the sender sees depends on whether the email has an
--    account, so the feature can't be used to find out who has signed up.
--    The recipient sees it once signed in with that email, confirmed, so a
--    person can't claim someone else's address to receive their requests.

begin;

-- 1. Codes auto-accept ------------------------------------------------------------

create or replace function public.request_friendship(p_code text) returns text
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
  -- A pending or declined pair becomes friends; a block on either side still wins.
  -- friendships_cap enforces the 150-friend limit (22023).
  insert into public.friendships (user_low, user_high, requested_by, state)
    values (least(me, invited.owner_id), greatest(me, invited.owner_id), me, 'accepted')
    on conflict (user_low, user_high) do update
      set state = 'accepted', requested_by = excluded.requested_by, blocked_by = null, updated_at = now()
      where public.friendships.state in ('pending', 'declined');
  if not found then
    raise exception 'You are already friends, or this person is unavailable.';
  end if;
  update public.friend_invite_codes set redeemed_by = me, redeemed_at = now() where id = invited.id;
  return 'You are now friends.';
end;
$$;

-- 2. List and cancel open codes ----------------------------------------------------

-- The caller's codes that can still be used, newest first.
create function public.my_friend_invites()
returns table (id uuid, invite_code text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.invite_code, c.created_at, c.expires_at
  from public.friend_invite_codes c
  where c.owner_id = (select auth.uid()) and c.redeemed_at is null and c.expires_at > now()
  order by c.created_at desc
$$;

-- Cancel one of the caller's open codes by expiring it now; it stops counting toward the 10.
create function public.revoke_friend_invite(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  update public.friend_invite_codes set expires_at = now()
  where id = p_id and owner_id = me and redeemed_at is null and expires_at > now();
  return found;
end;
$$;

-- 3. Requests by email -------------------------------------------------------------

create table public.friend_email_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  -- Normalised (trimmed, lower case) by send_friend_email_request.
  email text not null check (
    email = lower(btrim(email)) and char_length(email) between 3 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  -- Set when the recipient declines: hidden from them, still "Sent" for the requester.
  declined_at timestamptz,
  unique (requester_id, email)
);
create index friend_email_requests_email on public.friend_email_requests (email);
alter table public.friend_email_requests enable row level security;
-- Only the SECURITY DEFINER functions below read or change these rows.
revoke all on public.friend_email_requests from public, anon, authenticated;

-- The caller's confirmed email, lower case, or null.
create function public.my_confirmed_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

-- Send (or re-send) a request to an email. Returns nothing either way: the
-- caller never learns whether the email has an account or what it decided.
create function public.send_friend_email_request(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  target text := lower(btrim(coalesce(p_email, '')));
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if char_length(target) not between 3 and 254
    or target !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a full email address.' using errcode = '22023';
  end if;
  if target = (select lower(u.email) from auth.users u where u.id = me) then
    raise exception 'That is your own email address.' using errcode = '22023';
  end if;
  if (select count(*) from public.friend_email_requests r
      where r.requester_id = me and r.expires_at > now() and r.email <> target) >= 20 then
    raise exception 'You have 20 requests waiting. Cancel one, or wait for them to be accepted.'
      using errcode = '22023';
  end if;
  -- Re-sending renews the 30 days, but a recent decline stays declined so
  -- nobody can be asked again and again.
  insert into public.friend_email_requests (requester_id, email) values (me, target)
    on conflict (requester_id, email) do update
      set created_at = now(), expires_at = now() + interval '30 days',
        declined_at = case when public.friend_email_requests.declined_at > now() - interval '30 days'
          then public.friend_email_requests.declined_at end;
end;
$$;

-- The caller's waiting requests, newest first. Accepted ones are gone (see the trigger below).
create function public.my_sent_friend_email_requests()
returns table (id uuid, email text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.email, r.created_at, r.expires_at
  from public.friend_email_requests r
  where r.requester_id = (select auth.uid()) and r.expires_at > now()
  order by r.created_at desc
$$;

create function public.cancel_friend_email_request(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  delete from public.friend_email_requests where id = p_id and requester_id = me;
  return found;
end;
$$;

-- Requests sent to the caller's confirmed email that they can act on: not
-- declined or expired, and not from someone they're already friends with or
-- who is blocked either way.
create function public.my_incoming_friend_email_requests()
returns table (id uuid, requester_id uuid, display_name text, avatar text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.requester_id, coalesce(nullif(p.display_name, ''), 'Reader'), p.avatar, r.created_at
  from public.friend_email_requests r
  join public.profiles p on p.id = r.requester_id
  where r.email = public.my_confirmed_email()
    and r.requester_id <> (select auth.uid())
    and r.expires_at > now() and r.declined_at is null
    and not exists (
      select 1 from public.friendships f
      where f.user_low = least(r.requester_id, (select auth.uid()))
        and f.user_high = greatest(r.requester_id, (select auth.uid()))
        and f.state in ('accepted', 'blocked')
    )
  order by r.created_at desc
$$;

-- Accept or decline a request sent to the caller's confirmed email.
create function public.respond_friend_email_request(p_id uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  req public.friend_email_requests%rowtype;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into req from public.friend_email_requests r
    where r.id = p_id and r.email = public.my_confirmed_email() and r.requester_id <> me
      and r.expires_at > now() and r.declined_at is null
    for update;
  if not found then raise exception 'This request is no longer available.'; end if;
  if not coalesce(p_accept, false) then
    update public.friend_email_requests set declined_at = now() where id = req.id;
    return 'Request declined.';
  end if;
  insert into public.friendships (user_low, user_high, requested_by, state)
    values (least(me, req.requester_id), greatest(me, req.requester_id), req.requester_id, 'accepted')
    on conflict (user_low, user_high) do update
      set state = 'accepted', requested_by = excluded.requested_by, blocked_by = null, updated_at = now()
      where public.friendships.state in ('pending', 'declined');
  if not found then raise exception 'This request is no longer available.'; end if;
  return 'You are now friends.';
end;
$$;

-- Once two readers are friends, by any path, email requests between them are done.
create function public.friendships_clear_email_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state = 'accepted' then
    delete from public.friend_email_requests r
    using auth.users u
    where u.id in (new.user_low, new.user_high)
      and r.requester_id in (new.user_low, new.user_high)
      and r.requester_id <> u.id
      and r.email = lower(u.email);
  end if;
  return new;
end;
$$;
create trigger friendships_clear_email_requests
  after insert or update of state on public.friendships
  for each row execute function public.friendships_clear_email_requests();

revoke all on function public.my_friend_invites(), public.revoke_friend_invite(uuid),
  public.my_confirmed_email(), public.send_friend_email_request(text),
  public.my_sent_friend_email_requests(), public.cancel_friend_email_request(uuid),
  public.my_incoming_friend_email_requests(), public.respond_friend_email_request(uuid, boolean),
  public.friendships_clear_email_requests()
  from public, anon;
grant execute on function public.my_friend_invites(), public.revoke_friend_invite(uuid),
  public.my_confirmed_email(), public.send_friend_email_request(text),
  public.my_sent_friend_email_requests(), public.cancel_friend_email_request(uuid),
  public.my_incoming_friend_email_requests(), public.respond_friend_email_request(uuid, boolean)
  to authenticated, service_role;

commit;
