-- feed_events(): one feed page's sessions, starts and finishes, only from readers you may see.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
  ('17eeeeee-1111-4000-8000-000000000001', '17eeeeee-0000-4000-8000-000000000001', 'Pages edition'),
  ('17eeeeee-2222-4000-8000-000000000001', '17eeeeee-0000-4000-8000-000000000001', 'Finished edition');
-- Everyone is reading one book started Jan 1; b also finished another (started Jan 2, finished Jan 7).
insert into public.user_books (id, user_id, edition_id, status, started_on)
select ('17' || l || l || l || l || l || l || '-1111-4000-8000-000000000001')::uuid, u, '17eeeeee-1111-4000-8000-000000000001', 'reading', '2026-01-01'
from (values ('a', '17aaaaaa-0000-4000-8000-000000000001'::uuid), ('b', '17bbbbbb-0000-4000-8000-000000000002'::uuid),
             ('c', '17cccccc-0000-4000-8000-000000000003'::uuid), ('d', '17dddddd-0000-4000-8000-000000000004'::uuid)) x(l, u);
insert into public.user_books (id, user_id, edition_id, status, started_on, finished_on, rating) values
  ('17bbbbbb-2222-4000-8000-000000000001', '17bbbbbb-0000-4000-8000-000000000002', '17eeeeee-2222-4000-8000-000000000001', 'finished', '2026-01-02', '2026-01-07', 4);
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
-- Sessions before Jan 6: a5, a4, a3, b3, b3, ... The 3rd (limit + 1) is on Jan 3, so all of Jan 3 comes too.
select results_eq(
  $$ select event_date::text || ':' || pg_catalog.left(user_id::text, 8) from public.feed_events('2026-01-06', 2, 'session') order by 1 desc $$,
  $$ values ('2026-01-06:17bbbbbb'), ('2026-01-05:17aaaaaa'), ('2026-01-04:17aaaaaa'), ('2026-01-03:17bbbbbb'), ('2026-01-03:17bbbbbb'), ('2026-01-03:17aaaaaa') $$,
  'sessions: the cursor''s day, plus limit + 1 older rounded out to whole days');
select is((select count(*)::int from public.feed_events('2026-01-06', 30)), 11,
  'everything up to the day: 8 sessions and 3 starts (a''s, and b''s two books)');
select is((select pg_catalog.array_agg(kind || ':' || event_date || ':' || title || ':' || rating) from public.feed_events('2026-01-10', 30, 'finished')),
  array['finished:2026-01-07:Finished edition:4.00'], 'finishes come with the book''s title and current rating');
select is((select count(*)::int from public.feed_events('2026-01-06', 0, 'session')), 3,
  'a limit below 1 counts as 1 (Jan 6, plus the 2 newest older: Jan 5 and 4)');
select is_empty($$ select 1 from public.feed_events('2026-01-10', 30) where user_id = '17cccccc-0000-4000-8000-000000000003' $$,
  'a stranger''s activity never comes back');
select is_empty($$ select 1 from public.feed_events('2026-01-10', 30) where user_id = '17dddddd-0000-4000-8000-000000000004' $$,
  'a group member who isn''t a friend isn''t in the friends feed');
select is((select count(*)::int from public.feed_events('2026-01-06', 30, null, '17eeeeee-9999-4000-8000-000000000001')), 8,
  'the group feed has its members'' activity (a''s 5 sessions and start, d''s session and start), not friends outside it');
select is_empty($$ select 1 from public.feed_events('2026-01-10', 30, 'everything') $$, 'an unknown kind returns nothing');

reset role;
select pg_temp.sign_in('17cccccc-0000-4000-8000-000000000003');
select is((select pg_catalog.array_agg(distinct user_id) from public.feed_events('2026-01-10', 30)),
  array['17cccccc-0000-4000-8000-000000000003'::uuid], 'without friends you see only yourself');
select is_empty($$ select 1 from public.feed_events('2026-01-10', 30, null, '17eeeeee-9999-4000-8000-000000000001') $$,
  'a non-member gets nothing from a group');

-- b reads the finished book twice on its first day and, past midnight, on its last.
reset role;
insert into public.reading_sessions (user_id, user_book_id, session_date, start_local_time, duration_minutes, log_type)
select '17bbbbbb-0000-4000-8000-000000000002', '17bbbbbb-2222-4000-8000-000000000001', d::date, t::time, m, 'time_only'
from (values ('2026-01-02', '20:00', 30), ('2026-01-02', '08:15', 20), ('2026-01-07', '21:00', 45)) x(d, t, m);
select pg_temp.sign_in('17aaaaaa-0000-4000-8000-000000000001');
select is((select local_time from public.feed_events('2026-01-02', 30, 'started') where title = 'Finished edition'),
  '08:15'::time, 'a start is when that day''s first timed session began');
select is((select local_time from public.feed_events('2026-01-07', 30, 'finished')),
  '21:45'::time, 'a finish is when that day''s last timed session ended');
reset role;
update public.reading_sessions set duration_minutes = 300
where user_book_id = '17bbbbbb-2222-4000-8000-000000000001' and session_date = '2026-01-07';
select pg_temp.sign_in('17aaaaaa-0000-4000-8000-000000000001');
select is((select local_time from public.feed_events('2026-01-07', 30, 'finished')),
  '23:59'::time, '...and stays on its day when the session ran past midnight');

-- b puts three books on the want-to-read list: one today, one from Goodreads, one dated long ago.
reset role;
insert into public.editions (id, work_id, title)
select ('17eeeeee-' || n || n || n || n || '-4000-8000-000000000001')::uuid, '17eeeeee-0000-4000-8000-000000000001', 'Shelf edition ' || n
from generate_series(3, 5) n;
insert into public.user_books (user_id, edition_id, status, tbr_added_on, goodreads_added_on)
select u::uuid, ('17eeeeee-' || n || n || n || n || '-4000-8000-000000000001')::uuid, 'tbr', d, g
from (values ('17bbbbbb-0000-4000-8000-000000000002', 3, (now() at time zone 'UTC')::date, null::date),
             ('17bbbbbb-0000-4000-8000-000000000002', 4, (now() at time zone 'UTC')::date, (now() at time zone 'UTC')::date),
             ('17bbbbbb-0000-4000-8000-000000000002', 5, '2026-01-05', null),
             ('17cccccc-0000-4000-8000-000000000003', 3, (now() at time zone 'UTC')::date, null),
             ('17dddddd-0000-4000-8000-000000000004', 3, (now() at time zone 'UTC')::date, null)) x(u, n, d, g);
select pg_temp.sign_in('17aaaaaa-0000-4000-8000-000000000001');
select results_eq($$ select user_id, title, noted_at = now() from public.feed_events(current_date + 1, 30, 'added') $$,
  $$ values ('17bbbbbb-0000-4000-8000-000000000002'::uuid, 'Shelf edition 3', true) $$,
  'a friend''s shelved book shows with when it was added; imports, old dates and strangers don''t');
select is((select count(*)::int from public.feed_events(current_date + 1, 100) where kind = 'added'), 1,
  'the whole feed has it too');
select is_empty($$ select 1 from public.feed_events(current_date + 1, 30, null, '17eeeeee-9999-4000-8000-000000000001') where kind = 'added' $$,
  'the group feed doesn''t have shelved books: members may not be friends');
select is_empty($$ select 1 from public.feed_events(current_date + 1, 30, 'added', '17eeeeee-9999-4000-8000-000000000001') $$,
  '...even when asked for');

reset role;
select is(has_function_privilege('anon', 'public.feed_events(date, integer, text, uuid)', 'execute'), false,
  'signed-out visitors can''t call it');
select hasnt_function('public', 'feed_sessions', 'feed_sessions() is gone (feed_events replaces it)');
select hasnt_function('public', 'reading_group_feed_books', '...and so is reading_group_feed_books()');

select * from finish();
rollback;
