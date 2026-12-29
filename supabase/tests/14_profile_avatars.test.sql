-- Animal avatars: a reader changes only their own; only short lowercase names are
-- accepted; friends, group members and likers see it without new profile access.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- r is friends with f and g; f and g aren't friends; s is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('a3000000-0000-4000-8000-000000000001'::uuid, 'r@avatar.test'),
             ('a3000000-0000-4000-8000-000000000002'::uuid, 'f@avatar.test'),
             ('a3000000-0000-4000-8000-000000000003'::uuid, 'g@avatar.test'),
             ('a3000000-0000-4000-8000-000000000004'::uuid, 's@avatar.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by) values
  ('a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'accepted', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'accepted', 'a3000000-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('a3eeeeee-0000-4000-8000-000000000001', 'Avatar work');
insert into public.editions (id, work_id, title, page_count) values
  ('a3eeeeee-1111-4000-8000-000000000001', 'a3eeeeee-0000-4000-8000-000000000001', 'Avatar edition', 200);
insert into public.user_books (id, user_id, edition_id, status, started_on) values
  ('a3000000-1111-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'a3eeeeee-1111-4000-8000-000000000001', 'reading', '2026-12-01');
insert into public.reading_sessions (id, user_id, user_book_id, duration_minutes, log_type, session_date) values
  ('a3000000-2222-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'a3000000-1111-4000-8000-000000000001', 20, 'time_only', '2026-12-02');

-- Writing your own avatar
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select lives_ok($$ update public.profiles set avatar = 'owl' where id = 'a3000000-0000-4000-8000-000000000002' $$,
  'a reader picks an animal');
select is((select avatar from public.profiles where id = 'a3000000-0000-4000-8000-000000000002'), 'owl',
  '...and it is saved');
select throws_ok($$ update public.profiles set avatar = '../owl' where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '23514', null, 'a value that is not a short lowercase name is rejected (no paths)');
select throws_ok($$ update public.profiles set avatar = 'Owl' where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '23514', null, '...nor capitals');
select throws_ok($$ update public.profiles set avatar = repeat('a', 21) where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '23514', null, '...nor more than 20 letters');
select lives_ok($$ update public.profiles set avatar = 'zula' where id = 'a3000000-0000-4000-8000-000000000002' $$,
  'a newer animal needs no migration');
select lives_ok($$ update public.profiles set avatar = null where id = 'a3000000-0000-4000-8000-000000000002' $$,
  'going back to initials is allowed');
update public.profiles set avatar = 'owl' where id = 'a3000000-0000-4000-8000-000000000002';
-- Setup as the database owner (RLS would rightly stop the friend from doing this).
reset role;
update public.profiles set avatar = 'fox' where id = 'a3000000-0000-4000-8000-000000000001';

-- Nobody else's
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select is_empty($$ update public.profiles set avatar = 'cat' where id = 'a3000000-0000-4000-8000-000000000001' returning id $$,
  'a friend cannot change someone else''s avatar');
reset role;
select is((select avatar from public.profiles where id = 'a3000000-0000-4000-8000-000000000001'), 'fox',
  '...which is unchanged');
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000004');
select is_empty($$ update public.profiles set avatar = 'cat' where id = 'a3000000-0000-4000-8000-000000000002' returning id $$,
  'a stranger cannot change it either');
select is_empty($$ select avatar from public.profiles where id = 'a3000000-0000-4000-8000-000000000002' $$,
  'a stranger cannot read it');

-- Reading it where names are already shown
reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000001');
select is((select avatar from public.my_friendships() where other_id = 'a3000000-0000-4000-8000-000000000002'), 'owl',
  'a friend sees the avatar in my_friendships');
select set_config('t.group', public.create_reading_group('Animals')::text, true);
insert into public.reading_group_members (group_id, user_id) values
  (current_setting('t.group')::uuid, 'a3000000-0000-4000-8000-000000000002'),
  (current_setting('t.group')::uuid, 'a3000000-0000-4000-8000-000000000003');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000003');
select ok((public.reading_group_details(current_setting('t.group')::uuid) -> 'members')
    @> '[{"id": "a3000000-0000-4000-8000-000000000002", "avatar": "owl"}]',
  'a group member sees another member''s avatar without being friends');
select is_empty($$ select 1 from public.profiles where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '...still without reading their profile directly');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
insert into public.feed_likes (target_kind, book_id, session_id)
  values ('session', 'a3000000-1111-4000-8000-000000000001', 'a3000000-2222-4000-8000-000000000001');
reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000001');
select is((public.feed_social(array['a3000000-1111-4000-8000-000000000001'::uuid]) -> 'likes' -> 0 ->> 'avatar'), 'owl',
  'feed_social returns the avatar of whoever liked it');

-- Only the columns the app edits can be updated (20261229153059_profile_update_columns)
reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select throws_ok($$ update public.profiles set created_at = now() - interval '10 years'
  where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '42501', null, 'a reader cannot change when their profile was created');
select throws_ok($$ update public.profiles set id = id where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '42501', null, '...or its id');
select lives_ok($$ update public.profiles set display_name = 'Fern', tracking_start_goal_minutes = 25
  where id = 'a3000000-0000-4000-8000-000000000002' $$,
  'a reader still edits their name and goal');
select lives_ok($$ update public.profiles set tracking_start_date = '2026-01-01', avatar = 'deer'
  where id = 'a3000000-0000-4000-8000-000000000002' $$,
  '...and their tracking start and animal');

select * from finish();
rollback;
