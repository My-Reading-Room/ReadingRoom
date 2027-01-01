-- Adding friends (#7): codes auto-accept and can be listed and cancelled;
-- requests by email never reveal whether an address has an account.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- Switching readers happens while signed in, so the signed-in role may call it.
grant execute on function pg_temp.sign_in(uuid) to authenticated;

-- a, b, d and e are confirmed; c signed up with an email they never confirmed.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, confirmed,
  json_build_object('display_name', name), now(), now()
from (values
  ('19a00000-0000-4000-8000-00000000000a'::uuid, 'a@friends19.test', now(), 'Ada'),
  ('19b00000-0000-4000-8000-00000000000b'::uuid, 'B@Friends19.test', now(), 'Bea'),
  ('19c00000-0000-4000-8000-00000000000c'::uuid, 'c@friends19.test', null, 'Cy'),
  ('19d00000-0000-4000-8000-00000000000d'::uuid, 'd@friends19.test', now(), 'Dee'),
  ('19e00000-0000-4000-8000-00000000000e'::uuid, 'e@friends19.test', now(), 'Eve')
) u(id, email, confirmed, name);

-- Codes -------------------------------------------------------------------------

select pg_temp.sign_in('19a00000-0000-4000-8000-00000000000a');
create temp table codes (n serial, code text) on commit drop;
grant all on codes to authenticated;
grant usage on sequence codes_n_seq to authenticated;
insert into codes (code) select public.create_friend_invite();
insert into codes (code) select public.create_friend_invite();
select is((select count(*)::int from public.my_friend_invites()), 2, 'a sees both open codes');

-- b uses a's first code: friends at once, no request.
select pg_temp.sign_in('19b00000-0000-4000-8000-00000000000b');
select is(public.request_friendship((select code from codes where n = 1)), 'You are now friends.', 'using a code makes you friends');
select ok(public.are_friends('19a00000-0000-4000-8000-00000000000a'), 'b and a are friends without an accept step');

select pg_temp.sign_in('19a00000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.my_friend_invites()), 1, 'a used code leaves the list');

-- a cancels the other code; it can't be used and no longer counts.
select ok(public.revoke_friend_invite((select id from public.my_friend_invites())), 'a cancels an open code');
select is((select count(*)::int from public.my_friend_invites()), 0, 'a cancelled code leaves the list');
select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select throws_ok(format('select public.request_friendship(%L)', (select code from codes where n = 2)),
  'This invitation is invalid or expired.', 'a cancelled code can''t be used');

-- Someone else's code can't be listed or cancelled.
select pg_temp.sign_in('19a00000-0000-4000-8000-00000000000a');
insert into codes (code) select public.create_friend_invite();
select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select is((select count(*)::int from public.my_friend_invites()), 0, 'd sees none of a''s codes');
reset role;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to authenticated;
insert into ids select 'a code', id from public.friend_invite_codes c join codes on codes.code = c.invite_code where n = 3;
select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select ok(not public.revoke_friend_invite((select id from ids where name = 'a code')), 'd can''t cancel a''s code');

-- A block still wins over a code.
reset role;
insert into public.friendships (user_low, user_high, requested_by, state, blocked_by) values
  ('19a00000-0000-4000-8000-00000000000a', '19e00000-0000-4000-8000-00000000000e',
   '19a00000-0000-4000-8000-00000000000a', 'blocked', '19a00000-0000-4000-8000-00000000000a');
select pg_temp.sign_in('19e00000-0000-4000-8000-00000000000e');
select throws_ok(format('select public.request_friendship(%L)', (select code from codes where n = 3)),
  'You are already friends, or this person is unavailable.', 'a blocked reader can''t use a code');

-- Requests by email ---------------------------------------------------------------

select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select lives_ok($$ select public.send_friend_email_request('  B@FRIENDS19.test ') $$, 'd asks b by email (any case and spacing)');
select lives_ok($$ select public.send_friend_email_request('nobody@friends19.test') $$, 'd asks an email with no account');
select lives_ok($$ select public.send_friend_email_request('c@friends19.test') $$, 'd asks an unconfirmed email');
select is((select array_agg(email order by email) from public.my_sent_friend_email_requests()),
  array['b@friends19.test', 'c@friends19.test', 'nobody@friends19.test'],
  'd sees all three as sent, whether or not an account exists');
select throws_ok($$ select public.send_friend_email_request('d@friends19.test') $$, '22023', null, 'your own email is refused');
select throws_ok($$ select public.send_friend_email_request('not-an-email') $$, '22023', null, 'a malformed email is refused');
select throws_ok($$ select * from public.friend_email_requests $$, '42501', null, 'the table can''t be read directly');

-- Only the confirmed owner of the address sees a request.
reset role;
insert into ids select 'to b', id from public.friend_email_requests where email = 'b@friends19.test';
select pg_temp.sign_in('19c00000-0000-4000-8000-00000000000c');
select is((select count(*)::int from public.my_incoming_friend_email_requests()), 0, 'an unconfirmed email sees nothing');
select pg_temp.sign_in('19a00000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.my_incoming_friend_email_requests()), 0, 'other readers see nothing');
select throws_ok(format('select public.respond_friend_email_request(%L, true)', (select id from ids where name = 'to b')),
  'This request is no longer available.', 'another reader can''t accept it');
select ok(not public.cancel_friend_email_request((select id from ids where name = 'to b')),
  'another reader can''t cancel it');

-- b declines: hidden for b, still "sent" for d, and re-sending doesn't bring it back.
select pg_temp.sign_in('19b00000-0000-4000-8000-00000000000b');
select is((select display_name from public.my_incoming_friend_email_requests()), 'Dee', 'b sees the request with d''s name');
select is(public.respond_friend_email_request((select id from public.my_incoming_friend_email_requests()), false),
  'Request declined.', 'b declines');
select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select ok(exists (select 1 from public.my_sent_friend_email_requests() where email = 'b@friends19.test'),
  'a declined request still shows as sent');
select public.send_friend_email_request('b@friends19.test');
select pg_temp.sign_in('19b00000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.my_incoming_friend_email_requests()), 0, 're-sending doesn''t undo a decline');

-- e asks b; b accepts; the request is done on both sides.
select pg_temp.sign_in('19e00000-0000-4000-8000-00000000000e');
select public.send_friend_email_request('b@friends19.test');
select pg_temp.sign_in('19b00000-0000-4000-8000-00000000000b');
select is(public.respond_friend_email_request((select id from public.my_incoming_friend_email_requests()), true),
  'You are now friends.', 'b accepts e');
select ok(public.are_friends('19e00000-0000-4000-8000-00000000000e'), 'b and e are friends');
select pg_temp.sign_in('19e00000-0000-4000-8000-00000000000e');
select is((select count(*)::int from public.my_sent_friend_email_requests()), 0, 'an accepted request leaves the sent list');

-- A blocked requester's request never reaches the blocker: a blocked e, so e's request to a is hidden.
select public.send_friend_email_request('a@friends19.test');
select pg_temp.sign_in('19a00000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.my_incoming_friend_email_requests()), 0, 'a request from a blocked reader is hidden');

-- At most 20 waiting requests.
select pg_temp.sign_in('19d00000-0000-4000-8000-00000000000d');
select public.send_friend_email_request('x' || n || '@friends19.test') from generate_series(1, 17) n;
select throws_ok($$ select public.send_friend_email_request('one-more@friends19.test') $$, '22023', null,
  'a 21st waiting request is refused');

select * from finish();
rollback;
