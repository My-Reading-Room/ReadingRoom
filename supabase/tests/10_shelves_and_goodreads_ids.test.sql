-- Reader shelves are owner-only; Goodreads ids are per reader.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- a and b are friends; a has two books, b has one.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@shelf.test'),
             ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@shelf.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted',
          'aaaaaaaa-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000010', 'Shelf work');
insert into public.editions (id, work_id, title) values
  ('eeeeeeee-1111-4000-8000-000000000010', 'eeeeeeee-0000-4000-8000-000000000010', 'Edition one'),
  ('eeeeeeee-2222-4000-8000-000000000010', 'eeeeeeee-0000-4000-8000-000000000010', 'Edition two');
insert into public.user_books (id, user_id, edition_id, status) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000010', 'tbr'),
  ('aaaaaaaa-1111-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-2222-4000-8000-000000000010', 'tbr'),
  ('bbbbbbbb-1111-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'eeeeeeee-1111-4000-8000-000000000010', 'tbr');
insert into public.reader_shelves (id, user_id, name) values
  ('aaaaaaaa-5555-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Christmas list'),
  ('aaaaaaaa-5555-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'To buy'),
  ('bbbbbbbb-5555-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'B shelf');

-- Goodreads ids
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ update public.user_books set goodreads_book_id = '12345' where id = 'aaaaaaaa-1111-4000-8000-000000000001' $$,
  'a reader records a Goodreads id');
select is((select goodreads_book_id from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), '12345',
  'it shows in library_books');
select throws_ok($$ update public.user_books set goodreads_book_id = '12345' where id = 'aaaaaaaa-1111-4000-8000-000000000002' $$,
  '23505', null, 'one reader can''t have the same Goodreads id on two books');
select throws_ok($$ update public.user_books set goodreads_book_id = 'abc' where id = 'aaaaaaaa-1111-4000-8000-000000000002' $$,
  '23514', null, 'Goodreads ids are digits');
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ update public.user_books set goodreads_book_id = '12345' where id = 'bbbbbbbb-1111-4000-8000-000000000001' $$,
  'another reader can use the same Goodreads id');

-- Shelves
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ insert into public.reader_shelves (name) values ('  christmas LIST ') $$,
  '23505', null, 'shelf names are unique per reader, ignoring case and spaces');
select throws_ok($$ insert into public.reader_shelves (name, visibility) values ('Public', 'public') $$,
  '23514', null, 'shelves are private until sharing is built');
select lives_ok($$ insert into public.reader_shelf_books (shelf_id, book_id) values
  ('aaaaaaaa-5555-4000-8000-000000000001', 'aaaaaaaa-1111-4000-8000-000000000001'),
  ('aaaaaaaa-5555-4000-8000-000000000001', 'aaaaaaaa-1111-4000-8000-000000000002'),
  ('aaaaaaaa-5555-4000-8000-000000000002', 'aaaaaaaa-1111-4000-8000-000000000001') $$,
  'a book can be on several shelves');
select throws_ok($$ insert into public.reader_shelf_books (shelf_id, book_id) values
  ('aaaaaaaa-5555-4000-8000-000000000001', 'bbbbbbbb-1111-4000-8000-000000000001') $$,
  '42501', null, 'no shelving a friend''s book');
select throws_ok($$ insert into public.reader_shelf_books (shelf_id, book_id) values
  ('bbbbbbbb-5555-4000-8000-000000000001', 'aaaaaaaa-1111-4000-8000-000000000001') $$,
  '42501', null, 'no using someone else''s shelf');
select throws_ok($$ update public.reader_shelves set user_id = 'bbbbbbbb-0000-4000-8000-000000000002'
  where id = 'aaaaaaaa-5555-4000-8000-000000000001' $$, '22023', 'A shelf stays with its owner.', 'a shelf can''t be handed to someone else');

-- Moving: off "Christmas list", onto "To buy"; book 1 is already there.
select is(public.move_shelf_books(array['aaaaaaaa-1111-4000-8000-000000000001',
  'aaaaaaaa-1111-4000-8000-000000000002']::uuid[], 'aaaaaaaa-5555-4000-8000-000000000001',
  'aaaaaaaa-5555-4000-8000-000000000002'), 1, 'moving reports the books newly added');
select is((select count(*) from public.reader_shelf_books where shelf_id = 'aaaaaaaa-5555-4000-8000-000000000001'),
  0::bigint, '...the source shelf is empty');
select is((select count(*) from public.reader_shelf_books where shelf_id = 'aaaaaaaa-5555-4000-8000-000000000002'),
  2::bigint, '...and both books are on the target, once each');
select throws_ok($$ select public.move_shelf_books(array['aaaaaaaa-1111-4000-8000-000000000001']::uuid[],
  'aaaaaaaa-5555-4000-8000-000000000002', 'bbbbbbbb-5555-4000-8000-000000000001') $$,
  '42501', 'Both shelves must be yours.', 'no moving onto someone else''s shelf');

-- What a friend sees
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.reader_shelves where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'a friend can''t see your shelves');
select is_empty($$ select 1 from public.reader_shelf_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  '...or what''s on them');
delete from public.reader_shelf_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
reset role;
select is((select count(*) from public.reader_shelf_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  2::bigint, '...or take books off them');

-- Deleting a shelf takes its memberships, not the books.
delete from public.reader_shelves where id = 'aaaaaaaa-5555-4000-8000-000000000002';
select is((select count(*) from public.user_books where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  2::bigint, 'deleting a shelf keeps its books');

select * from finish();
rollback;
