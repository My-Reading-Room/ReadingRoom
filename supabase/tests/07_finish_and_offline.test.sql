-- Finishing with the last session, and exactly-once offline sync (slice 2c).
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.updated(book uuid) returns timestamptz language sql as $$
  select updated_at from public.user_books where id = book;
$$;
-- 30 minutes from 21:45 ends at 22:15 the same day.
create function pg_temp.finish(book uuid, day text, finish_day date, local_time text, zone text, rating numeric)
returns uuid language sql as $$
  select public.finish_reading_session(book, pg_temp.updated(book),
    jsonb_build_object('session_date', day, 'duration_minutes', 30, 'start_local_time', '21:45',
      'log_type', 'pages', 'activity_mode', 'reading', 'pages_read', 20, 'start_page', 280,
      'end_page', 300, 'read_number', 1),
    300, 'reading', '2026-11-01', finish_day, local_time, zone, rating, null, null, null);
$$;
grant execute on function pg_temp.updated(uuid), pg_temp.finish(uuid, text, date, text, text, numeric) to authenticated;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@finish.test'),
             ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@finish.test')) u(id, email);
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000007', 'Finish work');
insert into public.editions (id, work_id, title, page_count) values
  ('eeeeeeee-1111-4000-8000-000000000007', 'eeeeeeee-0000-4000-8000-000000000007', 'Finish edition', 300),
  ('eeeeeeee-2222-4000-8000-000000000007', 'eeeeeeee-0000-4000-8000-000000000007', 'Second edition', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on, current_page) values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000007', 'reading', '2026-11-01', 280),
  ('aaaaaaaa-1111-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-2222-4000-8000-000000000007', 'reading', '2026-11-01', 280);

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- Finishing
select throws_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-20', '2026-11-20', '23:00', 'America/Los_Angeles', null) $$,
  '22023', 'Completion time must equal session start plus logged minutes.', 'a finish time must follow from the session''s start and minutes');
select is((select count(*) from public.reading_sessions), 0::bigint, '...and nothing was saved');
select throws_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-20', '2026-11-20', '22:15', 'Not/AZone', null) $$,
  '22023', 'Completion time requires a valid local time zone.', 'a finish time needs a real time zone');
select throws_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-20', '2026-11-20', null, null, 4.1) $$,
  '22023', 'Rating must use quarter-star increments.', 'ratings are quarter stars');
select throws_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-20', '2026-10-01', null, null, null) $$,
  '22023', 'Completion date must be on or after the reading session and start date.', 'a finish can''t precede its session');

select lives_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-20', '2026-11-20', '22:15', 'America/Los_Angeles', 4.25) $$,
  'the last session and the finish save together');
select is((select status from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'finished', 'the book is finished');
select is((select finished_on from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), '2026-11-20'::date, '...on the session''s day');
select is((select rating from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 4.25::numeric, '...with the rating');
select is((select read_history -> -1 ->> 'finished_local_time' from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), '22:15', 'the pass records the calculated finish time');
select is((select read_history -> -1 ->> 'finished_time_source' from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'calculated', '...as calculated, not typed');
select is((select current_page from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 300, 'the session''s page was saved');
select throws_ok($$ select pg_temp.finish('aaaaaaaa-1111-4000-8000-000000000001', '2026-11-21', '2026-11-21', null, null, null) $$,
  '22023', 'This book is already finished or DNF. Start a reread first.', 'a finished book can''t be finished again');

-- ---------------------------------------------------------------------------
-- Offline sync
select set_config('t.op', gen_random_uuid()::text, true);
create function pg_temp.sync(book uuid) returns uuid language sql as $$
  select public.sync_reading_session(current_setting('t.op')::uuid, book, pg_temp.updated(book),
    '{"session_date":"2026-11-22","duration_minutes":15,"log_type":"time_only","activity_mode":"reading","read_number":1}',
    280, 'reading', '2026-11-01');
$$;
reset role;
grant execute on function pg_temp.sync(uuid) to authenticated;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.first', pg_temp.sync('aaaaaaaa-1111-4000-8000-000000000002')::text, true);
select isnt(current_setting('t.first'), '', 'a queued session syncs');
select is(pg_temp.sync('aaaaaaaa-1111-4000-8000-000000000002')::text, current_setting('t.first'), 'syncing the same operation again returns the same session');
select is((select count(*) from public.reading_sessions where user_book_id = 'aaaaaaaa-1111-4000-8000-000000000002'), 1::bigint, '...and saves it only once');
select throws_ok($$ select pg_temp.sync('aaaaaaaa-1111-4000-8000-000000000001') $$, '22023', 'This queued operation refers to a different book.', 'an operation can''t be replayed on another book');
select throws_ok($$ insert into public.offline_session_receipts values ('aaaaaaaa-0000-4000-8000-000000000001', gen_random_uuid(), 'aaaaaaaa-1111-4000-8000-000000000002', current_setting('t.first')::uuid) $$,
  '42501', null, 'receipts are written only by the sync function');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select 1 from public.offline_session_receipts $$, 'another reader sees no receipts');
select is(pg_temp.sync('aaaaaaaa-1111-4000-8000-000000000002'), null, 'another reader can''t sync onto the book');

select * from finish();
rollback;
