-- Time-only and percentage sessions, and editing (slice 2b; Cy's Batch 08).
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.updated() returns timestamptz language sql as $$
  select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
$$;
create function pg_temp.save(session jsonb, current_page int) returns uuid language sql as $$
  select public.save_reading_session('aaaaaaaa-1111-4000-8000-000000000001', pg_temp.updated(),
    session || '{"duration_minutes":30,"activity_mode":"reading","read_number":1}', current_page, 'reading', '2026-11-01');
$$;
create function pg_temp.edit(id uuid, session jsonb, page int) returns uuid language sql as $$
  select public.edit_reading_session(id, pg_temp.updated(),
    session || '{"duration_minutes":30,"activity_mode":"reading","read_number":1}', page);
$$;
create function pg_temp.book() returns public.user_books language sql as $$
  select * from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001';
$$;
grant execute on function pg_temp.updated(), pg_temp.save(jsonb, int), pg_temp.edit(uuid, jsonb, int), pg_temp.book() to authenticated;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@methods.test'),
             ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@methods.test')) u(id, email);
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000006', 'Methods work');
insert into public.editions (id, work_id, title, page_count) values ('eeeeeeee-1111-4000-8000-000000000006', 'eeeeeeee-0000-4000-8000-000000000006', 'Methods edition', 400);
insert into public.user_books (id, user_id, edition_id, status)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000006', 'tbr');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- Time only
select lives_ok($$ select pg_temp.save('{"session_date":"2026-11-02","log_type":"time_only"}', 999) $$, 'a time-only session saves');
select is((pg_temp.book()).current_page, 0, '...without moving the page, whatever the app sent');
select is((pg_temp.book()).status, 'reading', '...and starts a want-to-read book');
select throws_ok($$ select pg_temp.save('{"session_date":"2026-11-02","log_type":"time_only","pages_read":5}', 0) $$, '23514', null, 'a time-only session carries no pages');

-- ---------------------------------------------------------------------------
-- Percent
select set_config('t.p1', pg_temp.save('{"session_date":"2026-11-03","log_type":"percent","progress_start_percent":0,"progress_end_percent":12.5}', 0)::text, true);
select is((select progress_edition_page_count from public.reading_sessions where id = current_setting('t.p1')::uuid), 400, 'a percent session snapshots the edition''s page count');
select is((select estimated_pages from public.reading_sessions where id = current_setting('t.p1')::uuid), 50, '...and estimates its pages (12.5% of 400)');
select is((pg_temp.book()).current_page, 0, '...without moving the page');
update public.user_books set page_count_override = 800 where id = 'aaaaaaaa-1111-4000-8000-000000000001';
select set_config('t.p2', pg_temp.save('{"session_date":"2026-11-04","log_type":"percent","progress_start_percent":12.5,"progress_end_percent":20}', 0)::text, true);
select is((select estimated_pages from public.reading_sessions where id = current_setting('t.p1')::uuid), 50, 'an earlier estimate keeps its page count');
select is((select estimated_pages from public.reading_sessions where id = current_setting('t.p2')::uuid), 60, 'a new log uses the current one (7.5% of 800)');
select throws_ok($$ select pg_temp.save('{"session_date":"2026-11-05","log_type":"percent","progress_start_percent":15,"progress_end_percent":30}', 0) $$, '22023', 'This range conflicts with another percentage log for this reading pass and edition.', 'overlapping percentage ranges are refused');
select throws_ok($$ select pg_temp.save('{"session_date":"2026-11-05","log_type":"percent","progress_start_percent":30,"progress_end_percent":20}', 0) $$, '23514', null, 'an ending percentage must be higher');
select throws_ok($$ select pg_temp.save('{"session_date":"2026-11-05","log_type":"percent","progress_start_percent":20,"progress_end_percent":25.125}', 0) $$, '23514', null, 'percentages have at most two decimals');

-- ---------------------------------------------------------------------------
-- Editing
select set_config('t.s1', pg_temp.save('{"session_date":"2026-11-06","log_type":"pages","pages_read":40,"start_page":0,"end_page":40}', 40)::text, true);
select set_config('t.s2', pg_temp.save('{"session_date":"2026-11-07","log_type":"pages","pages_read":30,"start_page":40,"end_page":70}', 70)::text, true);
select lives_ok($$ select pg_temp.edit(current_setting('t.s2')::uuid, '{"session_date":"2026-11-07","log_type":"pages","pages_read":35,"start_page":40,"end_page":75,"notes":"Corrected"}', 75) $$, 'the owner edits the latest session''s ending page');
select is((pg_temp.book()).current_page, 75, '...the book follows the corrected page');
select is((pg_temp.book()).progress_session_id, current_setting('t.s2')::uuid, '...and keeps the session as its source');
select is((select note from public.reading_session_private_notes where session_id = current_setting('t.s2')::uuid), 'Corrected', '...with a private note');
select throws_ok($$ select pg_temp.edit(current_setting('t.s1')::uuid, '{"session_date":"2026-11-06","log_type":"pages","pages_read":50,"start_page":0,"end_page":50}', 50) $$, '22023', 'Edited ending page overlaps the next logged session.', 'an edit can''t overlap the next session');
select throws_ok($$ select pg_temp.edit(current_setting('t.s2')::uuid, '{"session_date":"2026-11-07","log_type":"pages","pages_read":35,"start_page":40,"end_page":75}', 80) $$, '22023', 'Session ending page and checkpoint must match.', 'the page must match the edited session');
select throws_ok($$ select public.edit_reading_session(current_setting('t.s2')::uuid, pg_temp.updated(), '{"session_date":"2026-11-07","log_type":"pages","pages_read":35,"start_page":40,"end_page":75,"duration_minutes":30,"activity_mode":"reading","read_number":2}', 75) $$, '22023', 'A checkpointed session cannot move reading passes; use Read history.', 'a checkpoint can''t change reading pass here');
select lives_ok($$ select pg_temp.edit(current_setting('t.s2')::uuid, '{"session_date":"2026-11-07","log_type":"time_only"}', null) $$, 'the source session becomes time-only');
select is((pg_temp.book()).current_page, 40, '...so the page rewinds to the one it replaced');
select is((pg_temp.book()).progress_session_id, current_setting('t.s1')::uuid, '...and the earlier session is the source again');
select throws_ok($$ select public.edit_reading_session(current_setting('t.s1')::uuid, now() - interval '1 day', '{"session_date":"2026-11-06","log_type":"time_only","duration_minutes":30,"activity_mode":"reading","read_number":1}', null) $$, '40001', null, 'an edit planned against an old book version is refused');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.edit_reading_session(current_setting('t.s1')::uuid, now(), '{"session_date":"2026-11-06","log_type":"time_only","duration_minutes":1,"activity_mode":"reading","read_number":1}', null), null, 'another reader cannot edit the session');

select * from finish();
rollback;
