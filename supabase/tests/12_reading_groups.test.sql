-- Reading groups: owner adds friends; members share a feed and posts, and
-- nothing else of each other's libraries.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- o is friends with m1 and m2; m1 and m2 aren't friends; x is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('a2000000-0000-4000-8000-000000000001'::uuid, 'o@group.test'),
             ('a2000000-0000-4000-8000-000000000002'::uuid, 'm1@group.test'),
             ('a2000000-0000-4000-8000-000000000003'::uuid, 'm2@group.test'),
             ('a2000000-0000-4000-8000-000000000004'::uuid, 'x@group.test')) u(id, email);
update public.profiles set display_name = 'Em Two' where id = 'a2000000-0000-4000-8000-000000000003';
insert into public.friendships (user_low, user_high, state, requested_by) values
  ('a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'accepted', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000003', 'accepted', 'a2000000-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('a2eeeeee-0000-4000-8000-000000000001', 'Group work');
insert into public.editions (id, work_id, title, page_count) values
  ('a2eeeeee-1111-4000-8000-000000000001', 'a2eeeeee-0000-4000-8000-000000000001', 'Group edition', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on) values
  ('a2000000-1111-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000003', 'a2eeeeee-1111-4000-8000-000000000001', 'reading', '2026-12-01');
insert into public.reading_sessions (id, user_id, user_book_id, duration_minutes, log_type, session_date) values
  ('a2000000-2222-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000003', 'a2000000-1111-4000-8000-000000000003', 25, 'pages', '2026-12-02');
insert into public.book_reviews (book_id, user_id, body, visibility) values
  ('a2000000-1111-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000003', 'For friends.', 'friends');

-- Creating and adding
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000001');
select set_config('t.group', public.create_reading_group('  Family  ')::text, true);
select is((select name from public.reading_groups where id = current_setting('t.group')::uuid), 'Family', 'an owner creates a group (name trimmed)');
select ok(public.is_group_member(current_setting('t.group')::uuid), '...and is its first member');
select lives_ok($$ insert into public.reading_group_members (group_id, user_id) values
  (current_setting('t.group')::uuid, 'a2000000-0000-4000-8000-000000000002'),
  (current_setting('t.group')::uuid, 'a2000000-0000-4000-8000-000000000003') $$,
  'the owner adds friends');
select throws_ok($$ insert into public.reading_group_members (group_id, user_id) values
  (current_setting('t.group')::uuid, 'a2000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'the owner can''t add someone who isn''t their friend');
select throws_ok($$ select public.create_reading_group('   ') $$, '23514', null, 'a group needs a name');
select throws_ok($$ insert into public.reading_groups (owner_id, name) values ('a2000000-0000-4000-8000-000000000001', 'Direct') $$,
  '42501', null, 'groups are created only through create_reading_group');

reset role;
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000002');
select throws_ok($$ insert into public.reading_group_members (group_id, user_id) values
  (current_setting('t.group')::uuid, 'a2000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'a member who isn''t the owner can''t add people');
select is((select pg_catalog.jsonb_array_length(public.reading_group_details(current_setting('t.group')::uuid) -> 'members')), 3,
  'a member sees all three members');
select ok((public.reading_group_details(current_setting('t.group')::uuid) -> 'members') @> '[{"name": "Em Two"}]',
  '...by name, including a member who isn''t their friend');
select is((select pg_catalog.jsonb_array_length(public.my_reading_groups())), 1, 'the group is in their list');

-- Activity: through the group only
select is_empty($$ select 1 from public.user_books where user_id = 'a2000000-0000-4000-8000-000000000003' $$,
  'a group member still can''t read a non-friend member''s library');
select is((select pg_catalog.jsonb_array_length(public.reading_group_activity(current_setting('t.group')::uuid) -> 'sessions')), 1,
  '...but sees their sessions in the group feed');
select is((public.reading_group_activity(current_setting('t.group')::uuid) -> 'books' -> 0 ->> 'title'), 'Group edition',
  '...and their started books');
select ok(not (public.reading_group_activity(current_setting('t.group')::uuid) -> 'books' -> 0) ? 'notes',
  '...without notes');
select lives_ok($$ insert into public.feed_likes (target_kind, book_id, session_id)
  values ('session', 'a2000000-1111-4000-8000-000000000003', 'a2000000-2222-4000-8000-000000000003') $$,
  'a member likes another member''s session');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, review_id)
  values ('review', 'a2000000-1111-4000-8000-000000000003', 'a2000000-1111-4000-8000-000000000003') $$,
  '42501', null, 'groups don''t open friends-only reviews');

-- Posts
select set_config('t.post', 'a2000000-3333-4000-8000-000000000001', true);
select lives_ok($$ insert into public.reading_group_posts (id, group_id, body)
  values (current_setting('t.post')::uuid, current_setting('t.group')::uuid, 'Anyone read Dune?') $$, 'a member posts');
select throws_ok($$ insert into public.reading_group_posts (group_id, body) values (current_setting('t.group')::uuid, '  ') $$,
  '23514', null, 'a post needs text');
update public.reading_groups set name = 'Mine now' where id = current_setting('t.group')::uuid;
select is((select name from public.reading_groups where id = current_setting('t.group')::uuid), 'Family',
  'only the owner can rename the group');

reset role;
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000003');
select lives_ok($$ insert into public.feed_comments (target_kind, post_id, body)
  values ('group_post', current_setting('t.post')::uuid, 'Yes!') $$, 'another member comments on the post');
select lives_ok($$ insert into public.feed_likes (target_kind, post_id) values ('group_post', current_setting('t.post')::uuid) $$,
  '...and likes it');
delete from public.reading_group_posts where id = current_setting('t.post')::uuid;
reset role;
select is((select count(*)::int from public.reading_group_posts where id = current_setting('t.post')::uuid), 1,
  'a member can''t delete someone else''s post');

select pg_temp.sign_in('a2000000-0000-4000-8000-000000000004');
select is_empty($$ select 1 from public.reading_groups where id = current_setting('t.group')::uuid $$, 'a stranger can''t see the group');
select is_empty($$ select 1 from public.reading_group_posts where group_id = current_setting('t.group')::uuid $$, '...or its posts');
select is(public.reading_group_activity(current_setting('t.group')::uuid), null, '...or its activity');
select throws_ok($$ insert into public.reading_group_posts (group_id, body) values (current_setting('t.group')::uuid, 'Let me in') $$,
  '42501', null, '...and can''t post in it');
select throws_ok($$ insert into public.feed_comments (target_kind, post_id, body)
  values ('group_post', current_setting('t.post')::uuid, 'Hi') $$, '42501', null, '...or comment on its posts');

-- The post's author deletes comments on it.
reset role;
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000002');
delete from public.feed_comments where post_id = current_setting('t.post')::uuid;
reset role;
select is((select count(*)::int from public.feed_comments where post_id = current_setting('t.post')::uuid), 0,
  'a post''s author can delete comments on it');

-- Leaving and removing
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000001');
delete from public.reading_group_members where group_id = current_setting('t.group')::uuid and user_id = 'a2000000-0000-4000-8000-000000000001';
reset role;
select ok((select count(*) = 1 from public.reading_group_members where group_id = current_setting('t.group')::uuid
  and user_id = 'a2000000-0000-4000-8000-000000000001'), 'the owner can''t leave (they delete the group instead)');

select pg_temp.sign_in('a2000000-0000-4000-8000-000000000002');
delete from public.reading_group_members where group_id = current_setting('t.group')::uuid and user_id = 'a2000000-0000-4000-8000-000000000002';
select is_empty($$ select 1 from public.reading_group_posts where group_id = current_setting('t.group')::uuid $$,
  'a member who leaves loses the posts at once');
select is_empty($$ select 1 from public.feed_likes where session_id = 'a2000000-2222-4000-8000-000000000003' $$,
  '...and the other members'' activity, even their own like on it');

reset role;
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000001');
delete from public.reading_groups where id = current_setting('t.group')::uuid;
reset role;
select is((select count(*)::int from public.reading_group_posts where id = current_setting('t.post')::uuid), 0,
  'deleting a group deletes its posts');

-- At most 25 groups per owner.
select pg_temp.sign_in('a2000000-0000-4000-8000-000000000004');
select public.create_reading_group('Group ' || n) from generate_series(1, 25) n;
select throws_ok($$ select public.create_reading_group('One too many') $$, '22023', 'You can own up to 25 groups.',
  'an owner can have at most 25 groups');

select * from finish();
rollback;
