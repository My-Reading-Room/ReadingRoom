-- feed_sessions(): the sessions one feed page can need, only from readers you may see.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- a is friends with b; d is in a's group but isn't a's friend; c is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('17aaaaaa-0000-4000-8000-000000000001'::uuid, 'a@pages.test'),
             ('17bbbbbb-0000-4000-8000-000000000002'::uuid, 'b@pages.test'),
             ('17cccccc-0000-4000-8000-000000000003'::uuid, 'c@pages.test'),
             ('17dddddd-0000-4000-8000-000000000004'::uuid, 'd@pages.test')) u(id, email);
insert into public.friendships (user_low, user_high, requested_by, state) values
  ('17aaaaaa-0000-4000-8000-000000000001', '17bbbbbb-0000-4000-8000-000000000002', '17aaaaaa-0000-4000-8000-000000000001', 'accepted');
insert into public.reading_groups (id, owner_id, name) values
  ('17eeeeee-9999-4000-8000-000000000001', '17aaaaaa-0000-4000-8000-000000000001', 'Pages group');
insert into public.reading_group_members (group_id, user_id) values
  ('17eeeeee-9999-4000-8000-000000000001', '17aaaaaa-0000-4000-8000-000000000001'),
  ('17eeeeee-9999-4000-8000-000000000001', '17dddddd-0000-4000-8000-000000000004');
insert into public.works (id, title) values ('17eeeeee-0000-4000-8000-000000000001', 'Pages work');
insert into public.editions (id, work_id, title) values
  ('17eeeeee-1111-4000-8000-000000000001', '17eeeeee-0000-4000-8000-000000000001', 'Pages edition');
insert into public.user_books (id, user_id, edition_id, status, started_on)
select ('17' || l || l || l || l || l || l || '-1111-4000-8000-000000000001')::uuid, u, '17eeeeee-1111-4000-8000-000000000001', 'reading', '2026-01-01'
from (values ('a', '17aaaaaa-0000-4000-8000-000000000001'::uuid), ('b', '17bbbbbb-0000-4000-8000-000000000002'::uuid),
             ('c', '17cccccc-0000-4000-8000-000000000003'::uuid), ('d', '17dddddd-0000-4000-8000-000000000004'::uuid)) x(l, u);
-- a reads on Jan 1-5; b twice on Jan 3 and once on Jan 6; c on Jan 4; d on Jan 2.
insert into public.reading_sessions (user_id, user_book_id, session_date, duration_minutes, log_type)
select u, ('17' || l || l || l || l || l || l || '-1111-4000-8000-000000000001')::uuid, d::date, 20, 'time_only'
from (values ('a', '17aaaaaa-0000-4000-8000-000000000001'::uuid, '2026-01-01'), ('a', '17aaaaaa-0000-4000-8000-000000000001', '2026-01-02'),
             ('a', '17aaaaaa-0000-4000-8000-000000000001', '2026-01-03'), ('a', '17aaaaaa-0000-4000-8000-000000000001', '2026-01-04'),
             ('a', '17aaaaaa-0000-4000-8000-000000000001', '2026-01-05'),
             ('b', '17bbbbbb-0000-4000-8000-000000000002', '2026-01-03'), ('b', '17bbbbbb-0000-4000-8000-000000000002', '2026-01-03'),
             ('b', '17bbbbbb-0000-4000-8000-000000000002', '2026-01-06'),
             ('c', '17cccccc-0000-4000-8000-000000000003', '2026-01-04'),
             ('d', '17dddddd-0000-4000-8000-000000000004', '2026-01-02')) x(l, u, d);

select pg_temp.sign_in('17aaaaaa-0000-4000-8000-000000000001');
-- Before Jan 6 the newest are a5, a4, a3, b3, b3: the 3rd (limit + 1) is on Jan 3, so all of Jan 3 comes too.
select results_eq(
  $$ select session_date::text || ':' || pg_catalog.left(user_id::text, 8) from public.feed_sessions('2026-01-06', 2) order by 1 desc, 1 $$,
  $$ values ('2026-01-06:17bbbbbb'), ('2026-01-05:17aaaaaa'), ('2026-01-04:17aaaaaa'), ('2026-01-03:17bbbbbb'), ('2026-01-03:17bbbbbb'), ('2026-01-03:17aaaaaa') $$,
  'the cursor''s day, plus limit + 1 older sessions rounded out to whole days');
select is_empty($$ select 1 from public.feed_sessions('2026-01-06', 30) where user_id = '17cccccc-0000-4000-8000-000000000003' $$,
  'a stranger''s sessions never come back');
select is_empty($$ select 1 from public.feed_sessions('2026-01-06', 30) where user_id = '17dddddd-0000-4000-8000-000000000004' $$,
  'a group member who isn''t a friend isn''t in the friends feed');
select is((select count(*)::int from public.feed_sessions('2026-01-02', 30)), 2,
  'fewer than limit + 1 older sessions: everything up to the day');
select is((select count(*)::int from public.feed_sessions('2026-01-06', 0)), 3,
  'a limit below 1 counts as 1 (Jan 6, plus the 2 newest older: Jan 5 and 4)');
select is((select count(*)::int from public.feed_sessions('2026-01-06', 30, '17eeeeee-9999-4000-8000-000000000001')), 6,
  'the group feed has its members'' sessions (a''s 5 and d''s 1), not friends outside it');

reset role;
select pg_temp.sign_in('17cccccc-0000-4000-8000-000000000003');
select is((select pg_catalog.array_agg(distinct user_id) from public.feed_sessions('2026-01-06', 30)),
  array['17cccccc-0000-4000-8000-000000000003'::uuid], 'without friends you see only yourself');
select is_empty($$ select 1 from public.feed_sessions('2026-01-06', 30, '17eeeeee-9999-4000-8000-000000000001') $$,
  'a non-member gets nothing from a group');
select is(public.reading_group_feed_books('17eeeeee-9999-4000-8000-000000000001'), null,
  '...and no group books');

reset role;
select pg_temp.sign_in('17dddddd-0000-4000-8000-000000000004');
select is(pg_catalog.jsonb_array_length(public.reading_group_feed_books('17eeeeee-9999-4000-8000-000000000001')), 2,
  'a member gets the members'' started books');

reset role;
select is(has_function_privilege('anon', 'public.feed_sessions(date, integer, uuid)', 'execute'), false,
  'signed-out visitors can''t call it');

select * from finish();
rollback;
