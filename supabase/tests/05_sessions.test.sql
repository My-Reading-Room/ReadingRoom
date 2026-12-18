-- Session integrity and private notes (slice 2a; Cy's Batch 08 and reader-tools notes).
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- See 01_cross_user.test.sql; always called after `reset role`.
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- Log a page session as the signed-in reader, against the book's current updated_at.
create function pg_temp.log_pages(day text, start_page int, end_page int, current_page int, pass int default 1, note text default null)
returns uuid language sql as $$
  select public.save_reading_session(
    'aaaaaaaa-1111-4000-8000-000000000001',
    (select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'),
    jsonb_strip_nulls(jsonb_build_object('session_date', day, 'duration_minutes', 30, 'log_type', 'pages',
      'activity_mode', 'reading', 'pages_read', end_page - start_page, 'start_page', start_page,
      'end_page', end_page, 'read_number', pass, 'notes', note)),
    current_page, 'reading', '2026-11-01');
$$;
create function pg_temp.page() returns int language sql as $$
  select current_page from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
$$;
create function pg_temp.source() returns uuid language sql as $$
  select progress_session_id from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
$$;

grant execute on function pg_temp.log_pages(text, int, int, int, int, text), pg_temp.page(), pg_temp.source() to authenticated;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, jsonb_build_object('display_name', name), now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@session.test', 'Reader A'),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@session.test', 'Friend B')) u(id, email, name);
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000005', 'Session work');
insert into public.editions (id, work_id, title, page_count) values ('eeeeeeee-1111-4000-8000-000000000005', 'eeeeeeee-0000-4000-8000-000000000005', 'Session edition', 300);
insert into public.user_books (id, user_id, edition_id, status, started_on)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000005', 'reading', '2026-11-01');
insert into public.book_private_notes (book_id, user_id, note)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'My private thoughts');
insert into public.friendships (user_low, user_high, requested_by, state)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted');

-- ---------------------------------------------------------------------------
-- Checkpoints: each page session records what it replaced.
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('t.s1', pg_temp.log_pages('2026-11-02', 0, 50, 50)::text, true);
select is(pg_temp.page(), 50, 'a page session moves the current page');
select is(pg_temp.source(), current_setting('t.s1')::uuid, '...and becomes its source');
select set_config('t.s2', pg_temp.log_pages('2026-11-03', 50, 80, 80, 1, 'Loved chapter 3')::text, true);
select is((select previous_page from public.reading_progress_checkpoints where session_id = current_setting('t.s2')::uuid), 50, 'the next checkpoint remembers the page it replaced');
select is((select previous_session_id from public.reading_progress_checkpoints where session_id = current_setting('t.s2')::uuid), current_setting('t.s1')::uuid, '...and its source');
select set_config('t.s0', pg_temp.log_pages('2026-11-01', 0, 10, 80)::text, true);
select is(pg_temp.source(), current_setting('t.s2')::uuid, 'a backdated session leaves the current page and source alone');
select is_empty($$ select 1 from public.reading_progress_checkpoints where session_id = current_setting('t.s0')::uuid $$, '...and has no checkpoint');

select is(public.delete_reading_session(current_setting('t.s2')::uuid), 'aaaaaaaa-1111-4000-8000-000000000001'::uuid, 'the owner deletes the latest session');
select is(pg_temp.page(), 50, 'deleting the source session rewinds to the page it replaced');
select is(pg_temp.source(), current_setting('t.s1')::uuid, '...and restores the earlier source');

-- Deleting an earlier session relinks the later checkpoint.
select set_config('t.s3', pg_temp.log_pages('2026-11-04', 50, 90, 90)::text, true);
select lives_ok($$ select public.delete_reading_session(current_setting('t.s1')::uuid) $$, 'an earlier session can be deleted');
select is((select previous_page from public.reading_progress_checkpoints where session_id = current_setting('t.s3')::uuid), 0, 'the later checkpoint now replaces the earlier session''s starting page');
select is(pg_temp.page(), 90, '...and the current page is untouched');

-- A page set by hand is never overwritten by a later delete.
update public.user_books set current_page = 120 where id = 'aaaaaaaa-1111-4000-8000-000000000001';
select is(pg_temp.source(), null, 'setting the page by hand detaches its source');
select lives_ok($$ select public.delete_reading_session(current_setting('t.s3')::uuid) $$, 'the old source session can still be deleted');
select is(pg_temp.page(), 120, '...without rewinding the hand-set page');

-- ---------------------------------------------------------------------------
-- Guards
select throws_ok($$ select public.save_reading_session('aaaaaaaa-1111-4000-8000-000000000001', now() - interval '1 day',
  '{"session_date":"2026-11-05","duration_minutes":10,"log_type":"pages","pages_read":5,"start_page":120,"end_page":125,"activity_mode":"reading","read_number":1}', 125, 'reading', '2026-11-01') $$,
  '40001', null, 'a save planned against an old book version is refused');
select throws_ok($$ select public.save_reading_session('aaaaaaaa-1111-4000-8000-000000000001',
  (select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'),
  '{"session_date":"2026-11-05","duration_minutes":10,"log_type":"audio_position","activity_mode":"audiobook","audio_start_minute":0,"audio_end_minute":10,"read_number":1}', 130, 'reading', '2026-11-01') $$,
  '22023', 'Sessions without a verified ending page cannot set current progress.', 'an audio session cannot move the page');
select throws_ok($$ select pg_temp.log_pages('2026-11-05', 120, 140, 150) $$, '22023', 'The saved page must match this session ending page.', 'the page must be the session''s ending page');
select throws_ok($$ insert into public.reading_progress_checkpoints (session_id, user_book_id, previous_page) values (current_setting('t.s0')::uuid, 'aaaaaaaa-1111-4000-8000-000000000001', 0) $$, '42501', null, 'checkpoints are written only by the session functions');

-- ---------------------------------------------------------------------------
-- Read history: passes and session moves are saved together.
select is(public.save_read_history_atomic('aaaaaaaa-1111-4000-8000-000000000001',
  (select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'),
  '{"status":"reading","read_history":[{"number":1,"status":"finished","started_on":"2026-11-01","finished_on":"2026-11-04"},{"number":2,"status":"reading","started_on":"2026-11-05"}]}',
  jsonb_build_array(jsonb_build_object('session_id', current_setting('t.s0'), 'from', 1, 'to', 2))), 1, 'a reread and a session move are saved together');
select is((select read_number from public.reading_sessions where id = current_setting('t.s0')::uuid), 2, 'the session moved to the reread');
select throws_ok($$ select public.save_read_history_atomic('aaaaaaaa-1111-4000-8000-000000000001',
  (select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'),
  '{"current_page":0}', '[]') $$, '22023', 'Invalid reading history update.', 'read history can''t change anything else about the book');

-- ---------------------------------------------------------------------------
-- Notes are the owner's alone.
select set_config('t.s4', pg_temp.log_pages('2026-11-06', 0, 5, 120, 2, 'Reread notes')::text, true);
select is((select note from public.reading_session_private_notes where session_id = current_setting('t.s4')::uuid), 'Reread notes', 'the owner reads their session note');
select is((select notes from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'My private thoughts', 'the owner sees their book note');
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select isnt_empty($$ select 1 from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001' $$, 'a friend sees the book');
select is((select notes from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), '', '...but not its private note');
select is_empty($$ select 1 from public.book_private_notes $$, 'a friend cannot read book notes directly');
select isnt_empty($$ select 1 from public.reading_sessions where id = current_setting('t.s4')::uuid $$, 'a friend sees the session');
select is_empty($$ select 1 from public.reading_session_private_notes $$, '...but not its note');

select * from finish();
rollback;
