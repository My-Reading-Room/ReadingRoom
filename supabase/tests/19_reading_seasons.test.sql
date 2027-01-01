-- Reading seasons: owners start them, members join, everyone in the group sees
-- the scores' sources, outsiders see nothing, and finished months lock.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.month(n int) returns date language sql as $$
  select (date_trunc('month', current_date::timestamp) + make_interval(months => n))::date;
$$;
create function pg_temp.entries(p_season uuid) returns text[] language sql as $$
  select coalesce(array_agg(pg_catalog.left(e ->> 'user_id', 4) || ':' || (e ->> 'kind') || ':' || coalesce(e ->> 'pages', '-') || ':'
    || (e ->> 'is_pick') order by e ->> 'user_id', e ->> 'kind' desc, (e ->> 'pages')::int), '{}')
  from jsonb_array_elements(public.reading_season_data(p_season) -> 'entries') e;
$$;

-- a owns the group; b and d are members; c is outside it.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('19aa0000-0000-4000-8000-000000000001'::uuid, 'a@season.test'),
             ('19bb0000-0000-4000-8000-000000000002'::uuid, 'b@season.test'),
             ('19cc0000-0000-4000-8000-000000000003'::uuid, 'c@season.test'),
             ('19dd0000-0000-4000-8000-000000000004'::uuid, 'd@season.test')) u(id, email);
insert into public.reading_groups (id, owner_id, name) values
  ('19ee0000-9999-4000-8000-000000000001', '19aa0000-0000-4000-8000-000000000001', 'Season group');
insert into public.reading_group_members (group_id, user_id)
select '19ee0000-9999-4000-8000-000000000001', u::uuid from unnest(array['19aa0000-0000-4000-8000-000000000001',
  '19bb0000-0000-4000-8000-000000000002', '19dd0000-0000-4000-8000-000000000004']) u;
insert into public.works (id, title) values ('19ee0000-0000-4000-8000-000000000001', 'Season work');
insert into public.editions (id, work_id, title, page_count) values
  ('19ee0000-1111-4000-8000-000000000001', '19ee0000-0000-4000-8000-000000000001', 'Season book', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on, finished_on, created_at)
select ('19' || l || l || '0000-1111-4000-8000-000000000001')::uuid, u::uuid, '19ee0000-1111-4000-8000-000000000001',
  'finished', pg_temp.month(0), pg_temp.month(0), pg_temp.month(-6)
from (values ('a', '19aa0000-0000-4000-8000-000000000001'), ('b', '19bb0000-0000-4000-8000-000000000002'),
             ('c', '19cc0000-0000-4000-8000-000000000003'), ('d', '19dd0000-0000-4000-8000-000000000004')) x(l, u);
insert into public.reading_sessions (user_id, user_book_id, session_date, duration_minutes, log_type, pages_read)
select user_id, id, pg_temp.month(0), 30, 'pages', 20 from public.user_books where id::text like '19%-1111-4000-8000-000000000001';

-- Starting
select pg_temp.sign_in('19bb0000-0000-4000-8000-000000000002');
select throws_ok($$ select public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(0), 1) $$,
  '42501', 'Only the group''s owner can start a season.', 'a member can''t start a season');
reset role;
select pg_temp.sign_in('19aa0000-0000-4000-8000-000000000001');
select throws_ok($$ select public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(0), 4) $$,
  '22023', 'Choose 1, 2, 3 or 6 months.', 'only the offered lengths');
select throws_ok($$ select public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(-2), 3) $$,
  '22023', 'A season starts this month or next month.', 'not in the past');
select throws_ok($$ select public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(0) + 4, 1) $$,
  '22023', 'A season starts this month or next month.', 'not mid-month');
select set_config('t.s', public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(0), 2)::text, true);
select throws_ok($$ select public.start_reading_season('19ee0000-9999-4000-8000-000000000001', pg_temp.month(1), 1) $$,
  '22023', 'This group already has a season in those months.', 'seasons don''t overlap');
select is(pg_temp.entries(current_setting('t.s')::uuid), array['19aa:session:20:false', '19aa:finish:300:false'],
  'only the owner has joined so far, so only their reading is there');

-- Picks
select lives_ok($$ select public.set_season_pick(current_setting('t.s')::uuid, pg_temp.month(0), '19aa0000-1111-4000-8000-000000000001') $$,
  'the owner chooses this month''s pick');
select throws_ok($$ select public.set_season_pick(current_setting('t.s')::uuid, pg_temp.month(0), '19aa0000-1111-4000-8000-000000000001') $$,
  '22023', 'This month has begun, so its pick can''t change.', 'a pick is fixed once its month has begun');
select throws_ok($$ select public.set_season_pick(current_setting('t.s')::uuid, pg_temp.month(1), '19bb0000-1111-4000-8000-000000000001') $$,
  '22023', 'Choose a book from your library.', 'not from someone else''s library');
select throws_ok($$ select public.set_season_pick(current_setting('t.s')::uuid, pg_temp.month(2), '19aa0000-1111-4000-8000-000000000001') $$,
  '22023', 'Choose this month or a later one in the season.', 'not outside the season');

-- Joining
reset role;
select pg_temp.sign_in('19bb0000-0000-4000-8000-000000000002');
select lives_ok($$ select public.set_season_player(current_setting('t.s')::uuid, true) $$, 'a member joins');
select is(pg_temp.entries(current_setting('t.s')::uuid),
  array['19aa:session:20:false', '19aa:finish:300:true', '19bb:session:20:false', '19bb:finish:300:true'],
  'players see each other''s entries, friends or not; a member who hasn''t joined (d) isn''t there');
select throws_ok($$ select public.set_season_pick(current_setting('t.s')::uuid, pg_temp.month(1), '19bb0000-1111-4000-8000-000000000001') $$,
  '42501', 'Only the group''s owner can choose the pick.', 'a member can''t choose the pick');
select throws_ok($$ select public.end_reading_season(current_setting('t.s')::uuid, current_date) $$,
  '42501', 'Only the group''s owner can end a season.', 'a member can''t end the season');
select throws_ok($$ insert into public.reading_season_players (season_id, user_id)
  values (current_setting('t.s')::uuid, '19dd0000-0000-4000-8000-000000000004') $$, '42501', null, 'nobody can sign up someone else');
select throws_ok($$ select 1 from public.reading_season_entries $$, '42501', null, 'locked entries can''t be read directly');
select throws_ok($$ select * from public.reading_season_live(current_setting('t.s')::uuid, pg_temp.month(0), now()) $$,
  '42501', null, '...and the unchecked function can''t be called');

-- Outsiders
reset role;
select pg_temp.sign_in('19cc0000-0000-4000-8000-000000000003');
select is(public.reading_season_data(current_setting('t.s')::uuid), null, 'an outsider gets nothing');
select is_empty($$ select 1 from public.reading_seasons $$, '...sees no seasons');
select is_empty($$ select 1 from public.reading_season_players $$, '...or players');
select throws_ok($$ select public.set_season_player(current_setting('t.s')::uuid, true) $$,
  '42501', 'You aren''t in this group.', '...and can''t join');

-- Leaving the group takes a player out of the scores.
reset role;
delete from public.reading_group_members where user_id = '19bb0000-0000-4000-8000-000000000002';
select pg_temp.sign_in('19aa0000-0000-4000-8000-000000000001');
select is(pg_temp.entries(current_setting('t.s')::uuid), array['19aa:session:20:false', '19aa:finish:300:true'],
  'someone removed from the group drops out');

-- Ending early keeps the season, up to that day.
select lives_ok($$ select public.end_reading_season(current_setting('t.s')::uuid, current_date) $$, 'the owner ends it');
select is((select ended_on from public.reading_seasons where id = current_setting('t.s')::uuid), current_date, '...today');
select throws_ok($$ select public.set_season_player(current_setting('t.s')::uuid, false) $$,
  '22023', 'This season is over.', 'an ended season''s players are fixed');

-- A month from long ago locks on first read; later changes don't show.
reset role;
insert into public.reading_seasons (id, group_id, start_month, months) values
  ('19ee0000-7777-4000-8000-000000000001', '19ee0000-9999-4000-8000-000000000001', pg_temp.month(-3), 1);
insert into public.reading_season_players (season_id, user_id) values
  ('19ee0000-7777-4000-8000-000000000001', '19aa0000-0000-4000-8000-000000000001');
insert into public.reading_sessions (user_id, user_book_id, session_date, duration_minutes, log_type, pages_read, created_at) values
  ('19aa0000-0000-4000-8000-000000000001', '19aa0000-1111-4000-8000-000000000001', pg_temp.month(-3), 30, 'pages', 11, pg_temp.month(-3)),
  ('19aa0000-0000-4000-8000-000000000001', '19aa0000-1111-4000-8000-000000000001', pg_temp.month(-3), 30, 'pages', 99, now());
select pg_temp.sign_in('19aa0000-0000-4000-8000-000000000001');
select is(pg_temp.entries('19ee0000-7777-4000-8000-000000000001'), array['19aa:session:11:false'],
  'a session added after the month locked doesn''t count');
reset role;
update public.reading_sessions set pages_read = 500 where pages_read = 11;
select pg_temp.sign_in('19aa0000-0000-4000-8000-000000000001');
select is(pg_temp.entries('19ee0000-7777-4000-8000-000000000001'), array['19aa:session:11:false'],
  'editing a session in a locked month changes nothing');
reset role;
select is((select count(*)::int from public.reading_season_locks), 1, 'only the old month is locked');
select is(has_function_privilege('anon', 'public.reading_season_data(uuid)', 'execute'), false,
  'signed-out visitors can''t call it');

select * from finish();
rollback;
