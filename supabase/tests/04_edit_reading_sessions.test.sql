begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@edit.test', '{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@edit.test', '{}');
insert into public.user_books (id, user_id, title, status, current_page, page_count, started_on)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
  'Session edit fixture', 'reading', 120, 400, '2026-11-01');
insert into public.friendships (user_low,user_high,requested_by,state)
values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','accepted');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
set local role authenticated;
select set_config('t.edit_book', 'aaaaaaaa-1111-4000-8000-000000000001', true);
select set_config('t.original', public.save_reading_session(
  id, updated_at, '{"session_date":"2026-11-15","duration_minutes":30,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":120,"end_page":145,"pages_read":25}', 145, status, started_on
)::text, true) from public.user_books where id = current_setting('t.edit_book')::uuid;
select set_config('t.edit_payload', '{"session_date":"2026-11-16","duration_minutes":45,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":120,"end_page":160,"pages_read":40,"notes":"Private session note"}', true);

select is(public.edit_reading_session(current_setting('t.original')::uuid, updated_at,
  current_setting('t.edit_payload')::jsonb, 160), id, 'editing returns the affected book')
from public.user_books where id = current_setting('t.edit_book')::uuid;
select is((select count(*) from public.reading_sessions), 1::bigint, 'editing retains a single session');
select is((select session_date from public.reading_sessions where id = current_setting('t.original')::uuid),
  '2026-11-16'::date, 'the original session ID now holds the revised date');
select is((select duration_minutes from public.reading_sessions where id = current_setting('t.original')::uuid),
  45, 'the revised session contributes only its new duration');
select is((select current_page from public.user_books), 160, 'editing the current checkpoint updates the book page');
select is((select progress_session_id from public.user_books), current_setting('t.original')::uuid,
  'editing preserves the progress source');
select is((select note from public.reading_session_private_notes), 'Private session note', 'the owner can read the new notes');

reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}', true);
set local role authenticated;
select is((select count(*) from public.reading_session_private_notes), 0::bigint,
  'even Full profile viewers cannot read private session notes');
select is(public.edit_reading_session(current_setting('t.original')::uuid, updated_at,
  current_setting('t.edit_payload')::jsonb, 160), null::uuid, 'a Full viewer cannot edit the owner session')
from public.user_books where id = current_setting('t.edit_book')::uuid;

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
set local role authenticated;
select public.delete_reading_session(current_setting('t.original')::uuid);
select is((select current_page from public.user_books), 120, 'deleting the edited checkpoint still restores the original page');
select set_config('t.audio_convert', public.save_reading_session(
  id, updated_at, '{"session_date":"2026-11-17","duration_minutes":30,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":120,"end_page":150,"pages_read":30}', 150, status, started_on
)::text, true) from public.user_books where id = current_setting('t.edit_book')::uuid;
select is(public.edit_reading_session(current_setting('t.audio_convert')::uuid, updated_at,
  '{"session_date":"2026-11-17","duration_minutes":30,"activity_mode":"audiobook","log_type":"audio_position",
  "read_number":1,"audio_start_minute":0,"audio_end_minute":30}', null), id,
  'a tracked page log can be corrected to an audio position on the same pass')
from public.user_books where id = current_setting('t.edit_book')::uuid;
select is((select current_page from public.user_books), 120, 'converting the checkpoint restores the earlier page');
select is((select progress_session_id from public.user_books), null::uuid,
  'the corrected audio log is no longer the source of page progress');
select * from finish();
rollback;
