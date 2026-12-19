-- Reading challenges: friends only, created and ended through functions,
-- visible to the two readers in them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- a and b are friends; c is a stranger. a has 22 books, each its own work.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('a3000000-0000-4000-8000-000000000001'::uuid, 'a@challenge.test'),
             ('a3000000-0000-4000-8000-000000000002'::uuid, 'b@challenge.test'),
             ('a3000000-0000-4000-8000-000000000003'::uuid, 'c@challenge.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by) values
  ('a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'accepted', 'a3000000-0000-4000-8000-000000000001');
insert into public.works (id, title)
  select ('a3eeeeee-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Work ' || n from generate_series(1, 22) n;
insert into public.editions (id, work_id, title, page_count)
  select ('a3eeeeee-1111-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
         ('a3eeeeee-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Book ' || n, 300
  from generate_series(1, 22) n;
insert into public.user_books (id, user_id, edition_id, status)
  select ('a3000000-1111-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'a3000000-0000-4000-8000-000000000001',
         ('a3eeeeee-1111-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'tbr'
  from generate_series(1, 22) n;
insert into public.user_books (id, user_id, edition_id, status) values
  ('a3000000-2222-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'a3eeeeee-1111-4000-8000-000000000001', 'reading');

select pg_temp.sign_in('a3000000-0000-4000-8000-000000000001');
create function pg_temp.yearly(opponent uuid, yr int, target int) returns uuid language sql as $$
  select public.create_reading_challenge(opponent, 'books_per_year', yr, target, null, current_date);
$$;
create function pg_temp.same_book(opponent uuid, book uuid) returns uuid language sql as $$
  select public.create_reading_challenge(opponent, 'same_book', null, null, book, current_date);
$$;
select set_config('t.yearly',
  pg_temp.yearly('a3000000-0000-4000-8000-000000000002', extract(year from current_date)::int, 20)::text, true);
select isnt(current_setting('t.yearly'), '', 'a reader challenges a friend to a yearly target');
select throws_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000002', extract(year from current_date)::int, 30) $$,
  '22023', 'You already have this challenge open with them.', 'one open yearly challenge per pair and year');
select throws_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000003', extract(year from current_date)::int, 20) $$,
  '42501', 'You can only challenge your friends.', 'no challenging a stranger');
select throws_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000001', extract(year from current_date)::int, 20) $$,
  '42501', 'You can only challenge your friends.', '...or yourself');
select throws_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000002', extract(year from current_date)::int - 1, 20) $$,
  '22023', 'Choose this year or next.', 'no challenges for past years');
select throws_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000002', extract(year from current_date)::int + 1, 0) $$,
  '22023', 'Choose a target from 1 to 500 books.', 'a target must be at least 1');
select throws_ok($$ select public.create_reading_challenge('a3000000-0000-4000-8000-000000000002', 'books_per_year',
    extract(year from current_date)::int + 1, 10, null, current_date - 5) $$,
  '22023', 'Invalid start date.', 'the start date must be today');

select set_config('t.same',
  pg_temp.same_book('a3000000-0000-4000-8000-000000000002', 'a3000000-1111-4000-8000-000000000001')::text, true);
select is((select book_title from public.reading_challenges where id = current_setting('t.same')::uuid), 'Book 1',
  'a same-book challenge keeps the book''s title for the opponent');
select is((select work_id from public.reading_challenges where id = current_setting('t.same')::uuid),
  'a3eeeeee-0000-4000-8000-000000000001'::uuid, '...and follows its work, not the edition');
select throws_ok($$ select pg_temp.same_book('a3000000-0000-4000-8000-000000000002', 'a3000000-2222-4000-8000-000000000001') $$,
  '22023', 'Choose a book from your library.', 'the book must be your own');
select throws_ok($$ insert into public.reading_challenges (creator_id, opponent_id, kind, year, target, start_date)
  values ('a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'books_per_year', 2026, 5, current_date) $$,
  '42501', null, 'challenges can''t be inserted directly');
select throws_ok($$ update public.reading_challenges set target = 1 where id = current_setting('t.yearly')::uuid $$,
  '42501', null, '...or edited');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.reading_challenges where creator_id = 'a3000000-0000-4000-8000-000000000001'), 2,
  'the opponent sees the challenges');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000003');
select is_empty($$ select 1 from public.reading_challenges where creator_id = 'a3000000-0000-4000-8000-000000000001' $$,
  'a stranger sees none');
select is(public.end_reading_challenge(current_setting('t.yearly')::uuid), false, '...and can''t end one');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select is(public.end_reading_challenge(current_setting('t.yearly')::uuid), true, 'the opponent can end it');
reset role;
select is((select ended_by from public.reading_challenges where id = current_setting('t.yearly')::uuid),
  'a3000000-0000-4000-8000-000000000002'::uuid, '...and it records who ended it');
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000002');
select is(public.end_reading_challenge(current_setting('t.yearly')::uuid), false, 'an ended challenge can''t be ended again');

reset role;
select pg_temp.sign_in('a3000000-0000-4000-8000-000000000001');
select lives_ok($$ select pg_temp.yearly('a3000000-0000-4000-8000-000000000002', extract(year from current_date)::int, 25) $$,
  'after one ends, the same challenge can start again');

-- At most 20 open challenges (2 open now).
select pg_temp.same_book('a3000000-0000-4000-8000-000000000002', ('a3000000-1111-4000-8000-' || lpad(n::text, 12, '0'))::uuid)
  from generate_series(2, 19) n;
select throws_ok($$ select pg_temp.same_book('a3000000-0000-4000-8000-000000000002', 'a3000000-1111-4000-8000-000000000020') $$,
  '22023', 'You can have up to 20 open challenges.', 'a reader can have at most 20 open challenges');

select * from finish();
rollback;
