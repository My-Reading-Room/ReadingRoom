-- library_book_modes: one row per book, visible only where its sessions are.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- a is friends with b; c is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('15aaaaaa-0000-4000-8000-000000000001'::uuid, 'a@modes.test'),
             ('15bbbbbb-0000-4000-8000-000000000002'::uuid, 'b@modes.test'),
             ('15cccccc-0000-4000-8000-000000000003'::uuid, 'c@modes.test')) u(id, email);
insert into public.friendships (user_low, user_high, state, requested_by) values
  ('15aaaaaa-0000-4000-8000-000000000001', '15bbbbbb-0000-4000-8000-000000000002', 'accepted', '15aaaaaa-0000-4000-8000-000000000001');
insert into public.works (id, title) values ('15eeeeee-0000-4000-8000-000000000001', 'Modes work');
insert into public.editions (id, work_id, title) values
  ('15eeeeee-1111-4000-8000-000000000001', '15eeeeee-0000-4000-8000-000000000001', 'Modes edition'),
  ('15eeeeee-2222-4000-8000-000000000001', '15eeeeee-0000-4000-8000-000000000001', 'Second edition');
insert into public.user_books (id, user_id, edition_id, status) values
  ('15aaaaaa-1111-4000-8000-000000000001', '15aaaaaa-0000-4000-8000-000000000001', '15eeeeee-1111-4000-8000-000000000001', 'reading'),
  ('15aaaaaa-1111-4000-8000-000000000002', '15aaaaaa-0000-4000-8000-000000000001', '15eeeeee-2222-4000-8000-000000000001', 'tbr');
insert into public.reading_sessions (user_id, user_book_id, duration_minutes, log_type, activity_mode) values
  ('15aaaaaa-0000-4000-8000-000000000001', '15aaaaaa-1111-4000-8000-000000000001', 30, 'time_only', 'reading'),
  ('15aaaaaa-0000-4000-8000-000000000001', '15aaaaaa-1111-4000-8000-000000000001', 20, 'time_only', 'audiobook'),
  ('15aaaaaa-0000-4000-8000-000000000001', '15aaaaaa-1111-4000-8000-000000000001', 10, 'time_only', 'reading');

select pg_temp.sign_in('15aaaaaa-0000-4000-8000-000000000001');
select is((select modes from public.library_book_modes where user_book_id = '15aaaaaa-1111-4000-8000-000000000001'),
  array['audiobook', 'reading'], 'one row per book, each mode once');
select is_empty($$ select 1 from public.library_book_modes where user_book_id = '15aaaaaa-1111-4000-8000-000000000002' $$,
  'a book with no sessions has no row');

reset role;
select pg_temp.sign_in('15bbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.library_book_modes where user_id = '15aaaaaa-0000-4000-8000-000000000001'), 1,
  'an accepted friend sees the modes');

reset role;
select pg_temp.sign_in('15cccccc-0000-4000-8000-000000000003');
select is_empty($$ select 1 from public.library_book_modes where user_id = '15aaaaaa-0000-4000-8000-000000000001' $$,
  'a stranger sees nothing');

reset role;
select is(has_table_privilege('anon', 'public.library_book_modes', 'select'), false, 'signed-out visitors cannot read it');
select is(has_table_privilege('authenticated', 'public.library_book_modes', 'insert'), false, 'nobody writes to it');
select is((select reloptions from pg_class where oid = 'public.library_book_modes'::regclass),
  array['security_invoker=true'], 'it runs with the reader''s own RLS');

select * from finish();
rollback;
