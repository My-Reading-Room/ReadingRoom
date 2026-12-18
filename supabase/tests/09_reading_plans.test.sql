-- Reading plans are private to the book's owner, even from friends.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@plan.test'),
             ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@plan.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted',
          'aaaaaaaa-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000009', 'Plan work');
insert into public.editions (id, work_id, title, page_count) values
  ('eeeeeeee-1111-4000-8000-000000000009', 'eeeeeeee-0000-4000-8000-000000000009', 'Plan edition', 300);
insert into public.user_books (id, user_id, edition_id, status) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000009', 'reading'),
  ('bbbbbbbb-1111-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'eeeeeeee-1111-4000-8000-000000000009', 'reading');

select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ insert into public.reading_plans (book_id, user_id, minutes_per_day, finish_by) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 30, '2027-01-31') $$,
  'a reader plans their own book');
select throws_ok($$ insert into public.reading_plans (book_id, user_id, minutes_per_day) values
  ('bbbbbbbb-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 30) $$,
  '42501', null, 'not a friend''s book');
select throws_ok($$ insert into public.reading_plans (book_id, user_id, minutes_per_day) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 0) $$,
  '23514', null, 'minutes per day must be positive');
select throws_ok($$ update public.reading_plans set book_id = 'bbbbbbbb-1111-4000-8000-000000000001' where book_id = 'aaaaaaaa-1111-4000-8000-000000000001' $$,
  '42501', null, 'a plan can''t be moved onto someone else''s book');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.reading_plans where book_id = 'aaaaaaaa-1111-4000-8000-000000000001' $$, 'a friend can''t see the plan');
update public.reading_plans set minutes_per_day = 1 where book_id = 'aaaaaaaa-1111-4000-8000-000000000001';
reset role;
select is((select minutes_per_day from public.reading_plans where book_id = 'aaaaaaaa-1111-4000-8000-000000000001'), 30, '...or change it');

select * from finish();
rollback;
