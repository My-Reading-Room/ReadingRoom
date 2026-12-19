-- Feed likes and comments: only on items you can see, in your own name.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- a is friends with b and d; b and d aren't friends; c is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('f1aaaaaa-0000-4000-8000-000000000001'::uuid, 'a@feed.test'),
             ('f1bbbbbb-0000-4000-8000-000000000002'::uuid, 'b@feed.test'),
             ('f1cccccc-0000-4000-8000-000000000003'::uuid, 'c@feed.test'),
             ('f1dddddd-0000-4000-8000-000000000004'::uuid, 'd@feed.test')) u(id, email);
update public.profiles set display_name = 'Dee' where id = 'f1dddddd-0000-4000-8000-000000000004';
insert into public.friendships (user_low, user_high, state, requested_by) values
  ('f1aaaaaa-0000-4000-8000-000000000001', 'f1bbbbbb-0000-4000-8000-000000000002', 'accepted', 'f1aaaaaa-0000-4000-8000-000000000001'),
  ('f1aaaaaa-0000-4000-8000-000000000001', 'f1dddddd-0000-4000-8000-000000000004', 'accepted', 'f1aaaaaa-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('f1eeeeee-0000-4000-8000-000000000001', 'Feed work');
insert into public.editions (id, work_id, title, page_count) values
  ('f1eeeeee-1111-4000-8000-000000000001', 'f1eeeeee-0000-4000-8000-000000000001', 'Feed edition', 300),
  ('f1eeeeee-2222-4000-8000-000000000001', 'f1eeeeee-0000-4000-8000-000000000001', 'Second edition', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on) values
  ('f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-0000-4000-8000-000000000001', 'f1eeeeee-1111-4000-8000-000000000001', 'reading', '2026-11-01'),
  ('f1aaaaaa-1111-4000-8000-000000000002', 'f1aaaaaa-0000-4000-8000-000000000001', 'f1eeeeee-2222-4000-8000-000000000001', 'reading', '2026-11-01');
insert into public.reading_sessions (id, user_id, user_book_id, duration_minutes, log_type, session_date) values
  ('f1aaaaaa-2222-4000-8000-000000000001', 'f1aaaaaa-0000-4000-8000-000000000001', 'f1aaaaaa-1111-4000-8000-000000000001', 30, 'pages', '2026-11-02'),
  ('f1aaaaaa-2222-4000-8000-000000000002', 'f1aaaaaa-0000-4000-8000-000000000001', 'f1aaaaaa-1111-4000-8000-000000000002', 30, 'pages', '2026-11-02');
insert into public.book_reviews (book_id, user_id, body, visibility) values
  ('f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-0000-4000-8000-000000000001', 'Shared.', 'friends'),
  ('f1aaaaaa-1111-4000-8000-000000000002', 'f1aaaaaa-0000-4000-8000-000000000001', 'Private.', 'private');

-- Likes
select pg_temp.sign_in('f1bbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ insert into public.feed_likes (target_kind, book_id, session_id)
  values ('session', 'f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-2222-4000-8000-000000000001') $$,
  'a friend likes a session');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, session_id)
  values ('session', 'f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-2222-4000-8000-000000000001') $$,
  '23505', null, '...once');
select throws_ok($$ insert into public.feed_likes (user_id, target_kind, book_id, read_number)
  values ('f1aaaaaa-0000-4000-8000-000000000001', 'started', 'f1aaaaaa-1111-4000-8000-000000000001', 1) $$,
  '42501', null, 'no liking in someone else''s name');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, session_id)
  values ('session', 'f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-2222-4000-8000-000000000002') $$,
  '42501', null, 'a session must belong to the book it''s liked on');
select lives_ok($$ insert into public.feed_likes (target_kind, book_id, read_number)
  values ('started', 'f1aaaaaa-1111-4000-8000-000000000001', 1) $$,
  'a friend likes a started event');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, read_number)
  values ('finished', 'f1aaaaaa-1111-4000-8000-000000000001', 5) $$,
  '42501', null, 'no liking a reading pass that doesn''t exist');
select lives_ok($$ insert into public.feed_likes (target_kind, book_id, review_id)
  values ('review', 'f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-1111-4000-8000-000000000001') $$,
  'a friend likes a shared review');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, review_id)
  values ('review', 'f1aaaaaa-1111-4000-8000-000000000002', 'f1aaaaaa-1111-4000-8000-000000000002') $$,
  '42501', null, 'no liking a private review');
select throws_ok($$ update public.feed_likes set read_number = 1 where user_id = 'f1bbbbbb-0000-4000-8000-000000000002' $$,
  '42501', null, 'likes can''t be edited');

reset role;
select pg_temp.sign_in('f1cccccc-0000-4000-8000-000000000003');
select throws_ok($$ insert into public.feed_likes (target_kind, book_id, read_number)
  values ('started', 'f1aaaaaa-1111-4000-8000-000000000001', 1) $$,
  '42501', null, 'a stranger can''t like a reader''s activity');
select is_empty($$ select 1 from public.feed_likes where book_id = 'f1aaaaaa-1111-4000-8000-000000000001' $$,
  'a stranger sees no likes');

-- Comments
reset role;
select pg_temp.sign_in('f1dddddd-0000-4000-8000-000000000004');
select lives_ok($$ insert into public.feed_comments (target_kind, book_id, session_id, body)
  values ('session', 'f1aaaaaa-1111-4000-8000-000000000001', 'f1aaaaaa-2222-4000-8000-000000000001', 'Nice pace!') $$,
  'another friend comments on the session');
select throws_ok($$ insert into public.feed_comments (target_kind, book_id, read_number, body)
  values ('started', 'f1aaaaaa-1111-4000-8000-000000000001', 1, '   ') $$,
  '23514', null, 'a comment needs text');
select throws_ok($$ insert into public.feed_comments (target_kind, book_id, read_number, body)
  values ('started', 'f1aaaaaa-1111-4000-8000-000000000001', 1, repeat('x', 1001)) $$,
  '23514', null, 'comments are at most 1,000 characters');

reset role;
select pg_temp.sign_in('f1bbbbbb-0000-4000-8000-000000000002');
select is(
  (select (public.feed_social(array['f1aaaaaa-1111-4000-8000-000000000001'::uuid]) -> 'comments' -> 0 ->> 'name')),
  'Dee', 'a friend sees a comment by the owner''s other friend, with their name');
select is(
  (select pg_catalog.jsonb_array_length(public.feed_social(array['f1aaaaaa-1111-4000-8000-000000000001'::uuid]) -> 'likes')),
  3, '...and the likes');
select is_empty($$ select 1 from public.profiles where id = 'f1dddddd-0000-4000-8000-000000000004' $$,
  '...without being able to read that person''s profile');
delete from public.feed_comments where book_id = 'f1aaaaaa-1111-4000-8000-000000000001';
reset role;
select is((select count(*)::int from public.feed_comments where book_id = 'f1aaaaaa-1111-4000-8000-000000000001'), 1,
  'a reader can''t delete someone else''s comment on someone else''s item');

select pg_temp.sign_in('f1cccccc-0000-4000-8000-000000000003');
select is((select public.feed_social(array['f1aaaaaa-1111-4000-8000-000000000001'::uuid])),
  '{"likes": [], "comments": []}'::jsonb, 'a stranger gets nothing from feed_social');
select throws_ok($$ select public.feed_social(array_fill('f1aaaaaa-1111-4000-8000-000000000001'::uuid, array[1001])) $$,
  '22023', null, 'feed_social takes at most 1,000 books');

reset role;
select pg_temp.sign_in('f1aaaaaa-0000-4000-8000-000000000001');
delete from public.feed_comments where book_id = 'f1aaaaaa-1111-4000-8000-000000000001';
reset role;
select is((select count(*)::int from public.feed_comments where book_id = 'f1aaaaaa-1111-4000-8000-000000000001'), 0,
  'the owner can delete comments on their own items');

-- Ending the friendship hides them; deleting the item deletes them.
delete from public.friendships
  where user_low = 'f1aaaaaa-0000-4000-8000-000000000001' and user_high = 'f1bbbbbb-0000-4000-8000-000000000002';
select pg_temp.sign_in('f1bbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.feed_likes where book_id = 'f1aaaaaa-1111-4000-8000-000000000001' $$,
  'an ended friendship hides the likes, even your own');

reset role;
delete from public.reading_sessions where id = 'f1aaaaaa-2222-4000-8000-000000000001';
select is((select count(*)::int from public.feed_likes where target_kind = 'session' and book_id = 'f1aaaaaa-1111-4000-8000-000000000001'), 0,
  'deleting a session deletes its likes');
delete from public.book_reviews where book_id = 'f1aaaaaa-1111-4000-8000-000000000001';
select is((select count(*)::int from public.feed_likes where target_kind = 'review' and book_id = 'f1aaaaaa-1111-4000-8000-000000000001'), 0,
  'deleting a review deletes its likes');

select * from finish();
rollback;
