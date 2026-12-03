begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@features.test', '{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@features.test', '{}');
insert into public.user_books (id, user_id, title, status, current_page, page_count, started_on)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
  'Feature fixture', 'reading', 120, 400, '2026-11-01');
insert into public.friendships (user_low,user_high,requested_by,state)
values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','accepted');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
set local role authenticated;
select set_config('t.feature_book', 'aaaaaaaa-1111-4000-8000-000000000001', true);
select set_config('t.time_id', public.save_reading_session(
  id, updated_at, '{"session_date":"2026-11-15","duration_minutes":40,"activity_mode":"read_listen",
  "log_type":"time_only","read_number":1,"start_local_time":"00:00"}', 999, 'finished', started_on
)::text, true) from public.user_books where id = current_setting('t.feature_book')::uuid;
select ok((select pages_read is null and start_page is null and end_page is null and estimated_pages is null
  and start_local_time = '00:00'::time from public.reading_sessions where id = current_setting('t.time_id')::uuid),
  'Time Only preserves midnight with no page or estimate fields');
select is((select current_page from public.user_books), 120, 'Time Only cannot move the exact page');
select is((select status from public.user_books), 'reading', 'Time Only cannot finish a book');
select is(public.edit_reading_session(current_setting('t.time_id')::uuid, updated_at,
  '{"session_date":"2026-11-15","duration_minutes":42,"activity_mode":"reading","log_type":"time_only","read_number":1}', null),
  id, 'Time Only can be edited') from public.user_books;
select is(public.delete_reading_session(current_setting('t.time_id')::uuid), current_setting('t.feature_book')::uuid,
  'Time Only can be deleted');
select throws_ok($q$
  select public.save_reading_session(id,updated_at,
    '{"session_date":"2026-11-16","duration_minutes":20,"activity_mode":"reading",
      "log_type":"time_only","read_number":1,"pages_read":5}',
    current_page,status,started_on) from public.user_books
    where id = current_setting('t.feature_book')::uuid
$q$, '23514', null, 'Time Only rejects an exact page quantity through the RPC');

select set_config('t.percent_id', public.save_reading_session(
  id, updated_at, '{"session_date":"2026-11-17","duration_minutes":20,"activity_mode":"audiobook",
  "log_type":"percent","read_number":1,"progress_start_percent":25,"progress_end_percent":32}', current_page, status, started_on
)::text, true) from public.user_books;
select ok((select pages_read is null and estimated_pages = 28 and progress_edition_page_count = 400
  from public.reading_sessions where id = current_setting('t.percent_id')::uuid),
  '25% to 32% of 400 pages is stored as 28 estimated pages');

select throws_ok($q$
  select public.save_reading_session(id,updated_at,
    '{"session_date":"2026-11-16","duration_minutes":20,"activity_mode":"reading",
      "log_type":"percent","read_number":1,"progress_start_percent":20,"progress_end_percent":30}',
    current_page,status,started_on) from public.user_books
    where id = current_setting('t.feature_book')::uuid
$q$, '22023', 'This range conflicts with another percentage log for this reading pass and edition.',
  'An overlapping backdated range is rejected in the RPC');
select throws_ok($q$
  select public.edit_reading_session(current_setting('t.percent_id')::uuid,updated_at,
    '{"session_date":"2026-11-17","duration_minutes":20,"activity_mode":"audiobook",
      "log_type":"percent","read_number":1,"progress_start_percent":25,"progress_end_percent":101}',
    null) from public.user_books where id = current_setting('t.feature_book')::uuid
$q$, '23514', null, 'Percentages over 100 are rejected by the edit RPC');

select public.save_reading_session(id,updated_at,
  '{"session_date":"2026-11-16","duration_minutes":10,"activity_mode":"reading","log_type":"percent",
    "read_number":2,"progress_start_percent":0,"progress_end_percent":30}',
  current_page,status,started_on) from public.user_books where id = current_setting('t.feature_book')::uuid;
select is((select estimated_pages from public.reading_sessions where read_number = 2), 120,
  'A different reading pass has its own percentage history');

update public.user_books set page_count = 600, edition_key = 'new-edition';
select ok((select s.estimated_pages = 28 and s.progress_edition_revision <> b.progress_edition_revision
  from public.reading_sessions s join public.user_books b on b.id = s.user_book_id
  where s.id = current_setting('t.percent_id')::uuid), 'An edition change preserves the old estimate');
select public.edit_reading_session(current_setting('t.percent_id')::uuid, updated_at,
  '{"session_date":"2026-11-17","duration_minutes":21,"activity_mode":"audiobook",
  "log_type":"percent","read_number":1,"progress_start_percent":25,"progress_end_percent":32}', null)
from public.user_books;
select is((select estimated_pages from public.reading_sessions where id = current_setting('t.percent_id')::uuid), 28,
  'Editing time preserves the old edition snapshot');
select public.edit_reading_session(current_setting('t.percent_id')::uuid, updated_at,
  '{"session_date":"2026-11-17","duration_minutes":21,"activity_mode":"audiobook",
  "log_type":"percent","read_number":1,"progress_start_percent":25,"progress_end_percent":35}', null)
from public.user_books;
select is((select estimated_pages from public.reading_sessions where id = current_setting('t.percent_id')::uuid), 40,
  'Correcting a range still uses the original edition count');

update public.user_books set page_count = null;
select public.save_reading_session(id,updated_at,
  '{"session_date":"2026-11-18","duration_minutes":10,"activity_mode":"reading","log_type":"percent",
    "read_number":1,"progress_start_percent":0,"progress_end_percent":100}',
  current_page,status,started_on) from public.user_books where id = current_setting('t.feature_book')::uuid;
select ok((select estimated_pages is null and pages_read is null
  from public.reading_sessions where session_date = '2026-11-18'), 'An unknown page count yields no estimate');
select is((select status from public.user_books), 'reading', 'A 100 percent log leaves book completion manual');
select is(public.delete_reading_session(current_setting('t.percent_id')::uuid),
  current_setting('t.feature_book')::uuid, 'An earlier edition percentage log can be deleted');
select is((select current_page from public.user_books), 120, 'Deleting a percentage log preserves the exact page');

insert into public.series_preferences (user_id,series_key,series_name,status,hidden) values
  (auth.uid(),'old name','Old Name','not_continuing',true),
  (auth.uid(),'new name','New Name','planned',false);
select ok(public.move_series_preference('old name','new name','New Name'), 'Owner can move a saved series choice');
select ok((select hidden and status = 'not_continuing' from public.series_preferences where series_key = 'new name'),
  'The chosen prior status and hidden setting survive the move');

reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}', true);
set local role authenticated;
select is((select count(*) from public.series_preferences), 0::bigint, 'A Full share omits personal series status');
select ok(not public.move_series_preference('new name','another name','Another Name'),
  'A Full viewer cannot move another reader’s series preferences');

select * from finish();
rollback;
