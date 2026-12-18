-- Reviews: owner-written, private by default, shared only with friends.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.updated(book uuid) returns timestamptz language sql as $$
  select updated_at from public.user_books where id = book;
$$;
grant execute on function pg_temp.updated(uuid) to authenticated;

-- a and b are friends; c is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@review.test'),
             ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@review.test'),
             ('cccccccc-0000-4000-8000-000000000003'::uuid, 'c@review.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted',
          'aaaaaaaa-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000008', 'Review work');
insert into public.editions (id, work_id, title, page_count) values
  ('eeeeeeee-1111-4000-8000-000000000008', 'eeeeeeee-0000-4000-8000-000000000008', 'Review edition', 300),
  ('eeeeeeee-2222-4000-8000-000000000008', 'eeeeeeee-0000-4000-8000-000000000008', 'Second edition', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on, current_page) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000008', 'reading', '2026-11-01', 280),
  ('aaaaaaaa-1111-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-2222-4000-8000-000000000008', 'reading', '2026-11-01', 280),
  ('cccccccc-1111-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 'eeeeeeee-1111-4000-8000-000000000008', 'reading', '2026-11-01', 0);

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.book_reviews (book_id, user_id, body) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Loved it.') $$,
  'a reader reviews their own book');
select is((select visibility from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'private', 'reviews start private');
select is((select shared_at from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), null, '...and unshared');
select throws_ok($$ insert into public.book_reviews (book_id, user_id, body) values
  ('cccccccc-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Not mine.') $$,
  '42501', null, 'no reviewing someone else''s book');
select throws_ok($$ insert into public.book_reviews (book_id, user_id, body) values
  ('aaaaaaaa-1111-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', 'As someone else.') $$,
  '42501', null, 'no writing a review in someone else''s name');
select throws_ok($$ insert into public.book_reviews (book_id, user_id, body) values
  ('aaaaaaaa-1111-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', '   ') $$,
  '23514', null, 'a review needs text');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.book_reviews where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a friend can''t see a private review');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
update public.book_reviews set visibility = 'friends' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
select isnt((select shared_at from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), null, 'sharing stamps when it was shared');
select set_config('t.shared', (select shared_at::text from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), true);
update public.book_reviews set body = 'Loved it, again.' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
select is((select shared_at::text from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), current_setting('t.shared'), 'editing doesn''t re-share it to the top of the feed');
select throws_ok($$ update public.book_reviews set book_id = 'aaaaaaaa-1111-4000-8000-000000000002' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001' $$,
  '22023', 'A review stays with its book.', 'a review can''t move to another book');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is((select body from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'Loved it, again.', 'a friend reads a shared review');
update public.book_reviews set body = 'Hijacked' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
delete from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
reset role;
select is((select body from public.book_reviews where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'Loved it, again.', '...but can''t edit or delete it');

select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select is_empty($$ select 1 from public.book_reviews where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a stranger sees no reviews, shared or not');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
update public.book_reviews set visibility = 'private' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.book_reviews where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'making it private hides it again');

-- Finishing with a review: all or nothing.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
create function pg_temp.finish(review text, visibility text) returns uuid language sql as $$
  select public.finish_reading_session('aaaaaaaa-1111-4000-8000-000000000002',
    pg_temp.updated('aaaaaaaa-1111-4000-8000-000000000002'),
    '{"session_date":"2026-11-20","duration_minutes":30,"log_type":"pages","activity_mode":"reading","pages_read":20,"start_page":280,"end_page":300,"read_number":1}',
    300, 'reading', '2026-11-01', '2026-11-20', null, null, 4, review, visibility, true);
$$;
reset role;
grant execute on function pg_temp.finish(text, text) to authenticated;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ select pg_temp.finish('Great.', 'public') $$, '22023', null, 'a finish review can''t be public');
select is((select status from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000002'), 'reading',
  '...and a bad review leaves the book unfinished');
select lives_ok($$ select pg_temp.finish('Great ending.', 'friends') $$, 'finishing with a review');
select is((select (b.status, r.body, r.visibility, r.spoiler)::text from public.user_books b
           join public.book_reviews r on r.book_id = b.id where b.id = 'aaaaaaaa-1111-4000-8000-000000000002'),
  '(finished,"Great ending.",friends,t)', '...saves the finish and the review together');
select is((select rating from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000002'), 4::numeric,
  '...with the book''s one rating');

select * from finish();
rollback;
