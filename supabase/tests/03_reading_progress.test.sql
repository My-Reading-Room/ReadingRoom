begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@progress.test', '{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@progress.test', '{}');

insert into public.user_books (id, user_id, title, status, current_page, page_count, started_on)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
        'Progress fixture', 'reading', 120, 400, '2026-11-01');

insert into public.chapter_boundaries (user_id, user_book_id, chapter_number, start_page, end_page)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-1111-4000-8000-000000000001',
        1, 170, 180);

insert into public.reading_sessions (
  id, user_id, user_book_id, log_type, session_date, duration_minutes, pages_read
) values (
  'aaaaaaaa-2222-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
  'aaaaaaaa-1111-4000-8000-000000000001', 'pages', '2026-11-02', 25, 15
);

-- Even Full readers may only view the regular book/session data.
insert into public.friendships (user_low,user_high,requested_by,state)
values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','accepted');

create function pg_temp.log_session(p_record jsonb, p_page integer) returns uuid
language sql as $$
  select public.save_reading_session(
    id, updated_at, jsonb_build_object(
      'session_date', '2026-11-15', 'duration_minutes', 30, 'activity_mode', 'reading',
      'log_type', 'pages', 'read_number', 1
    ) || p_record, p_page, status, started_on
  )
  from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
$$;
grant execute on function pg_temp.log_session(jsonb, integer) to authenticated;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
set local role authenticated;

select set_config('t.latest', pg_temp.log_session('{"start_page":120,"end_page":145,"pages_read":25}', 145)::text, true);
select is((select current_page from public.user_books), 145, 'saving a page log updates current progress');
select is((select progress_session_id from public.user_books), current_setting('t.latest')::uuid, 'the last page change has an explicit source');
select is(public.delete_reading_session(current_setting('t.latest')::uuid),
  'aaaaaaaa-1111-4000-8000-000000000001'::uuid, 'deletion returns the affected book');
select is((select current_page from public.user_books), 120, 'deletion restores the recorded page before the log');

select set_config('t.middle', pg_temp.log_session('{"start_page":120,"end_page":145,"pages_read":25}', 145)::text, true);
select set_config('t.latest', pg_temp.log_session('{"session_date":"2026-11-16","start_page":145,"end_page":170,"pages_read":25}', 170)::text, true);
select is(public.delete_reading_session(current_setting('t.middle')::uuid),
  'aaaaaaaa-1111-4000-8000-000000000001'::uuid, 'middle log can be deleted');
select is((select current_page from public.user_books), 170, 'deleting a middle log retains the later checkpoint');
select set_config('t.backdated', pg_temp.log_session(
  '{"session_date":"2026-11-13","start_page":80,"end_page":110,"pages_read":30}', 170)::text, true);
select public.delete_reading_session(current_setting('t.backdated')::uuid);
select is((select current_page from public.user_books), 170, 'removing a backdated log leaves the later checkpoint');
select is((select start_page from public.reading_sessions where id = current_setting('t.latest')::uuid),
  145, 'the later session keeps its recorded starting page');
select public.delete_reading_session(current_setting('t.latest')::uuid);
select is((select current_page from public.user_books), 120, 'the next deletion skips the removed checkpoint');

select set_config('t.pages', pg_temp.log_session('{"start_page":120,"end_page":165,"pages_read":45}', 165)::text, true);
select set_config('t.chapters', pg_temp.log_session(
  '{"session_date":"2026-11-16","log_type":"chapters","chapter_from":1,"chapter_to":1,"pages_read":11}', 180)::text, true);
select set_config('t.audio', pg_temp.log_session(
  '{"session_date":"2026-11-17","activity_mode":"audiobook","log_type":"audio_position","audio_start_minute":0,"audio_end_minute":30}', 180)::text, true);
select public.delete_reading_session(current_setting('t.audio')::uuid);
select is((select current_page from public.user_books), 180, 'removing an audio log leaves print progress unchanged');
select public.delete_reading_session(current_setting('t.chapters')::uuid);
select is((select current_page from public.user_books), 165, 'removing the chapter checkpoint restores the previous page log');

update public.user_books set current_page = 190;
select is((select progress_session_id from public.user_books), null::uuid, 'a manual page update clears the checkpoint source');
select public.delete_reading_session(current_setting('t.pages')::uuid);
select public.delete_reading_session('aaaaaaaa-2222-4000-8000-000000000001');
select is((select current_page from public.user_books), 190, 'manual progress survives both tracked and legacy log deletions');

select set_config('t.old_pass', pg_temp.log_session('{"start_page":190,"end_page":210,"pages_read":20}', 210)::text, true);
update public.user_books set read_history = '[{"number":1},{"number":2}]';
select public.delete_reading_session(current_setting('t.old_pass')::uuid);
select is((select current_page from public.user_books), 210, 'old-pass deletions leave the active pass unchanged');

select throws_ok($$
  select public.save_reading_session('aaaaaaaa-1111-4000-8000-000000000001',
    '2000-01-01', '{}', 200, 'reading', '2026-11-01')
$$, '40001', 'The book or its sessions changed. Refresh and try again.', 'a stale save plan is rejected');

select set_config('t.latest', pg_temp.log_session(
  '{"read_number":2,"start_page":210,"end_page":235,"pages_read":25}', 235)::text, true);
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}', true);
set local role authenticated;
select is(public.delete_reading_session(current_setting('t.latest')::uuid), null::uuid,
  'a Full reader cannot delete an owner session through the RPC');
select is((select count(*) from public.reading_progress_checkpoints), 0::bigint,
  'a Full reader cannot see an owner checkpoint');
select is(pg_temp.log_session('{"start_page":235,"end_page":240,"pages_read":5}', 240),
  null::uuid, 'a Full reader cannot save a log on the owner book through the RPC');

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
set local role authenticated;
select lives_ok($$ delete from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001' $$,
  'an owner can still delete a book that has checkpoints');
select is((select count(*) from public.reading_sessions), 0::bigint,
  'book deletion still cascades to reading sessions');
select * from finish();
rollback;
