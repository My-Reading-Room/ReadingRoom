-- Mutual friendships, friend invites and reading circles (#6, #7; Cy's Batch 07).
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

-- See 01_cross_user.test.sql; always called after `reset role`.
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, jsonb_build_object('display_name', name), now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@friend.test', 'Owner A'),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@friend.test', 'Reader B'),
  ('cccccccc-0000-4000-8000-000000000003'::uuid, 'c@friend.test', 'Reader C')) u(id, email, name);
-- A shared catalog edition for the test book (#19).
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000002', 'Test work');
insert into public.editions (id, work_id, title) values ('eeeeeeee-1111-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000002', 'Test edition');
insert into public.user_books (id, user_id, edition_id, title_override, status, finished_on)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000002', 'A''s book', 'finished', current_date);
-- Historical one-way shares, including a reciprocal Full pair: none of them grants anything now.
insert into public.profile_shares (owner_id, viewer_id, access_level) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'full'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'full'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 'summary');

-- ---------------------------------------------------------------------------
-- Old shares are history, not access.
select hasnt_function('public', 'create_profile_share_invite', 'the share-invite RPC is gone');
select hasnt_function('public', 'redeem_profile_share_invite', 'the share-redeem RPC is gone');
select hasnt_function('public', 'set_profile_share_level', 'the share-level RPC is gone');
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'), false, 'a share made after the migration is not a friendship');
select is_empty($$ select 1 from public.user_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'an old share reveals no books');
select is_empty($$ select 1 from public.get_viewable_profile_summaries() where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'an old share reveals no aggregates');
select throws_ok($$ select 1 from public.profile_shares $$, '42501', null, 'old shares are not readable');
select throws_ok($$ insert into public.profile_shares (owner_id, viewer_id, access_level) values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'full') $$, '42501', null, 'nobody can write a share');
select throws_ok($$ select 1 from public.friendships $$, '42501', null, 'the friendship table is reachable only through its functions');
select throws_ok($$ insert into public.friendships (user_low, user_high, requested_by, state) values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted') $$, '42501', null, 'nobody can write themselves a friendship');

-- ---------------------------------------------------------------------------
-- Invites: a code only starts a request.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.code', public.create_friend_invite(), true);
select ok(current_setting('t.code') ~ '^[A-F0-9]{32}$', 'an invite code has 32 random hex characters');
select throws_ok($$ select public.request_friendship(current_setting('t.code')) $$, 'P0001', 'This invitation is invalid or expired.', 'a reader cannot redeem their own code');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.request_friendship(lower(current_setting('t.code'))), 'Friend request sent. Wait for the recipient to accept.', 'redeeming a code sends a request');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'), false, 'a pending request grants nothing');
select is_empty($$ select 1 from public.user_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a pending requester sees no books');
select is_empty($$ select 1 from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a pending requester cannot read the profile row');
select is((select state from public.my_friendships() where other_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'pending', 'the requester sees their pending request');
select throws_ok($$ select public.friendship_action('aaaaaaaa-0000-4000-8000-000000000001', 'accept') $$, 'P0001', 'Only the recipient can accept a pending request.', 'a requester cannot accept their own request');

reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$ select public.request_friendship(current_setting('t.code')) $$, 'P0001', 'This invitation is invalid or expired.', 'a used code cannot be redeemed again');
select is_empty($$ select 1 from public.my_friendships() $$, 'a stranger sees nobody else''s relationships');

-- Expired codes (aged by the database owner) are refused.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.expired', public.create_friend_invite(), true);
reset role;
update public.friend_invite_codes set expires_at = now() - interval '1 minute' where invite_code = current_setting('t.expired');
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$ select public.request_friendship(current_setting('t.expired')) $$, 'P0001', 'This invitation is invalid or expired.', 'an expired code is refused');
select throws_ok($$ select 1 from public.friend_invite_codes $$, '42501', null, 'nobody can list invite codes');

-- ---------------------------------------------------------------------------
-- Accepted friends see each other, read-only.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select display_name from public.my_friendships() where other_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'Reader B', 'the recipient sees who is asking');
select is(public.friendship_action('bbbbbbbb-0000-4000-8000-000000000002', 'accept'), 'accept', 'the recipient accepts');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'), true, 'acceptance applies both ways');
select isnt_empty($$ select 1 from public.library_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a friend sees the friend''s books');
select is((select books_finished from public.get_viewable_profile_summaries(extract(year from current_date)::int) where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1::bigint, 'a friend gets yearly aggregates');
select is(
  (select pg_get_function_result('public.get_viewable_profile_summaries(integer)'::regprocedure)),
  'TABLE(owner_id uuid, display_name text, year integer, books_finished bigint, annual_goal integer, favorites_count bigint, average_rating numeric, reading_minutes bigint, audiobook_minutes bigint, combined_minutes bigint, total_minutes bigint, sessions_count bigint)',
  'the summary exposes only whitelisted aggregate columns'
);
update public.user_books set title_override = 'edited by B' where id = 'aaaaaaaa-1111-4000-8000-000000000001';
delete from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
select throws_ok($$ insert into public.reading_sessions (user_id, user_book_id, edition_id, duration_minutes, log_type) values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-1111-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000002', 5, 'pages') $$, '42501', null, 'a friend cannot log sessions for the other');
reset role;
select is((select title_override from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'A''s book', 'a friend could not edit or delete the other''s book');

-- ---------------------------------------------------------------------------
-- Unfriending and blocking take effect on the next read.
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.friendship_action('aaaaaaaa-0000-4000-8000-000000000001', 'unfriend'), 'unfriend', 'either friend may unfriend');
select is_empty($$ select 1 from public.library_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'after unfriending, no books');
select is_empty($$ select 1 from public.editions where id = 'eeeeeeee-1111-4000-8000-000000000002' $$, 'after unfriending, no catalog rows either');
select is_empty($$ select 1 from public.get_viewable_profile_summaries(extract(year from current_date)::int) where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'after unfriending, no aggregates');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.code_c', public.create_friend_invite(), true);
reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select lives_ok($$ select public.request_friendship(current_setting('t.code_c')) $$, 'C sends a separate request');
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.friendship_action('cccccccc-0000-4000-8000-000000000003', 'block'), 'block', 'a recipient may block a request');
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.code_c2', public.create_friend_invite(), true);
reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$ select public.request_friendship(current_setting('t.code_c2')) $$, 'P0001', 'A friendship or request already exists, or this person is unavailable.', 'a blocked reader cannot request again');
select throws_ok($$ select public.friendship_action('aaaaaaaa-0000-4000-8000-000000000001', 'unblock') $$, 'P0001', 'You have not blocked this reader.', 'only the blocker can unblock');

-- ---------------------------------------------------------------------------
-- Reading circles hold at most two readers.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.circle', public.create_reading_circle()::text, true);
reset role;
select set_config('t.circle_code', (select invite_code from public.reading_circles where id = current_setting('t.circle')::uuid), true);
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.join_reading_circle(current_setting('t.circle_code')), current_setting('t.circle')::uuid, 'B joins A''s circle');
reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$ select public.join_reading_circle(current_setting('t.circle_code')) $$, 'P0001', 'This reading circle is full.', 'a third reader cannot join a circle');

select * from finish();
rollback;
