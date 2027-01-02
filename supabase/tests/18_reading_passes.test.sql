-- reading_passes: kept in step with user_books by trigger, matching readingPasses().
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- One book's passes as "number:status:started:finished" in position order.
create function pg_temp.passes(p_book uuid) returns text[] language sql as $$
  select coalesce(pg_catalog.array_agg(number || ':' || status || ':' || coalesce(started_on::text, '-') || ':'
    || coalesce(finished_on::text, '-') order by position), '{}')
  from public.reading_passes where user_book_id = p_book
$$;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '18aaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'a@passes.test', '{}', now(), now());
insert into public.works (id, title) values ('18eeeeee-0000-4000-8000-000000000001', 'Passes work');
insert into public.editions (id, work_id, title)
select ('18eeeeee-' || n || n || n || n || '-4000-8000-000000000001')::uuid, '18eeeeee-0000-4000-8000-000000000001', 'Edition ' || n
from generate_series(1, 7) n;
-- b(n) is book n; each is on its own edition.
create function pg_temp.b(n int) returns uuid language sql immutable as $$
  select ('18bbbbbb-' || n || n || n || n || '-4000-8000-000000000001')::uuid
$$;
insert into public.user_books (id, user_id, edition_id, status, started_on, finished_on, read_history)
select pg_temp.b(n), '18aaaaaa-0000-4000-8000-000000000001', ('18eeeeee-' || n || n || n || n || '-4000-8000-000000000001')::uuid,
  s, st::date, fi::date, h::jsonb
from (values
  (1, 'tbr', null, null, '[]'),
  (2, 'tbr', '2026-03-01', null, '[]'),
  (3, 'finished', '2026-01-01', '2026-01-20', '[]'),
  (4, 'reading', null, null, '[]'),
  (5, 'finished', null, null, '[{"number":1,"status":"finished","started_on":"2025-01-01","finished_on":"2025-02-01"},{"number":2,"status":"reading","started_on":"2026-05-01"}]'),
  (6, 'reading', null, null, '[{"number":"2","status":"finished"},{"number":0},{"number":1.5},"junk",{"number":3,"started_on":"2026-02-30","finished_on":"soon"},{"number":4,"status":""}]'),
  (7, 'dnf', '2026-04-01', '2026-04-09', '[]')
) v(n, s, st, fi, h);

select is(pg_temp.passes(pg_temp.b(1)), '{}'::text[], 'a TBR book with no dates has no passes');
select is(pg_temp.passes(pg_temp.b(2)), array['1:reading:2026-03-01:-'], 'a TBR book with a start date has one reading pass');
select is(pg_temp.passes(pg_temp.b(3)), array['1:finished:2026-01-01:2026-01-20'], 'a legacy finished book has one finished pass');
select is(pg_temp.passes(pg_temp.b(4)), array['1:reading:-:-'], 'a legacy reading book with no dates still has a pass');
select is(pg_temp.passes(pg_temp.b(5)), array['1:finished:2025-01-01:2025-02-01', '2:reading:2026-05-01:-'],
  'read_history entries become rows in order');
select is(pg_temp.passes(pg_temp.b(6)), array['3:reading:-:-', '4:reading:-:-'],
  'entries without a whole number >= 1 are skipped; impossible dates and empty status don''t fail the save');
select is(pg_temp.passes(pg_temp.b(7)), array['1:dnf:2026-04-01:-'],
  'a legacy DNF book keeps its start date but no finish date (only finished passes have one)');

-- Every kind of save keeps the rows current.
update public.user_books set read_history = read_history || '[{"number":3,"status":"reading","started_on":"2026-06-01"}]'::jsonb
where id = pg_temp.b(5);
select is(pg_temp.passes(pg_temp.b(5)), array['1:finished:2025-01-01:2025-02-01', '2:reading:2026-05-01:-', '3:reading:2026-06-01:-'],
  'a reread appended to read_history adds a row');
update public.user_books set status = 'finished', finished_on = '2026-01-25' where id = pg_temp.b(2);
select is(pg_temp.passes(pg_temp.b(2)), array['1:finished:2026-03-01:2026-01-25'], 'finishing a legacy book updates its pass');
update public.user_books set status = 'tbr', started_on = null, finished_on = null where id = pg_temp.b(2);
select is(pg_temp.passes(pg_temp.b(2)), '{}'::text[], 'clearing a book''s dates and status removes its pass');
delete from public.user_books where id = pg_temp.b(3);
select is_empty($$ select 1 from public.reading_passes where user_book_id = pg_temp.b(3) $$, 'deleting a book deletes its passes');

-- When things happened: the saved finish time, and when a date about today was noted.
select is((select pg_catalog.count(*)::int from public.reading_passes where started_noted_at is not null or finished_noted_at is not null), 0,
  'dates filled in long after the day aren''t noted');
update public.user_books set read_history = pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
  'number', 1, 'status', 'finished', 'started_on', '2026-01-01', 'finished_on', ((now() at time zone 'UTC')::date)::text,
  'finished_local_time', '21:40', 'finished_time_zone', 'UTC')) where id = pg_temp.b(1);
select is((select finished_local_time from public.reading_passes where user_book_id = pg_temp.b(1)), '21:40'::time,
  'a finish time saved in read_history is kept');
select is((select started_noted_at is null and finished_noted_at = now() from public.reading_passes where user_book_id = pg_temp.b(1)), true,
  'marking a book finished today notes when; its old start date isn''t noted');
update public.reading_passes set finished_noted_at = '2026-01-01 10:00+00' where user_book_id = pg_temp.b(1);
update public.user_books set read_history = jsonb_set(read_history, '{0,started_on}', '"2026-01-03"') where id = pg_temp.b(1);
select is((select finished_noted_at from public.reading_passes where user_book_id = pg_temp.b(1)), '2026-01-01 10:00+00'::timestamptz,
  'a later edit that leaves the finish date alone keeps the time it was noted');

-- Only the database reads it.
select pg_temp.sign_in('18aaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ select 1 from public.reading_passes $$, '42501', null, 'readers can''t query passes directly, even their own');
select throws_ok($$ insert into public.reading_passes (user_book_id, user_id, position, number, status)
  values (pg_temp.b(1), '18aaaaaa-0000-4000-8000-000000000001', 1, 1, 'finished') $$, '42501', null, '...or write them');
reset role;
select is(has_function_privilege('authenticated', 'public.rebuild_reading_passes(uuid)', 'execute'), false,
  'readers can''t call the rebuild function');

select * from finish();
rollback;
