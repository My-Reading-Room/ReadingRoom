-- Shared catalog (#19, docs/CATALOG_SPLIT.md): who can see and write works and
-- editions, per-reader overrides, session editions and the service-role writer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- See 01_cross_user.test.sql; always called after `reset role`.
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- A owns a book; B is A's accepted friend; C has only a pending request; D is a stranger.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       json_build_object('display_name', u.name), now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'a@catalog.test', 'Owner A'),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'b@catalog.test', 'Full viewer B'),
  ('cccccccc-0000-4000-8000-000000000003'::uuid, 'c@catalog.test', 'Summary viewer C'),
  ('dddddddd-0000-4000-8000-000000000004'::uuid, 'd@catalog.test', 'Stranger D')) u(id, email, name);
insert into public.friendships (user_low, user_high, requested_by, state) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003', 'pending');

insert into public.works (id, title, series_name) values ('eeeeeeee-0000-4000-8000-000000000001', 'Private Work', 'A Series');
insert into public.editions (id, work_id, title, author, isbn13, page_count)
values ('eeeeeeee-1111-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000001', 'Private Edition', 'Writer', '9780306406157', 400);
insert into public.external_ids (source, external_id, edition_id) values ('openlibrary_edition', '/books/OL1M', 'eeeeeeee-1111-4000-8000-000000000001');
insert into public.user_books (id, user_id, edition_id, status)
values ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-1111-4000-8000-000000000001', 'reading');

-- ---------------------------------------------------------------------------
-- Visibility: catalog rows follow the books you can already see.
-- ---------------------------------------------------------------------------
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select title from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'Private Edition', 'the owner sees catalog values through library_books');
select is((select edition_key from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), '/books/OL1M', 'the view exposes the edition key');
select is((select series_name from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'A Series', 'the view exposes work-level series');
reset role;

select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select isnt_empty($$ select 1 from public.editions where id = 'eeeeeeee-1111-4000-8000-000000000001' $$, 'an accepted friend sees the edition of the friend''s book');
select isnt_empty($$ select 1 from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001' $$, 'an accepted friend sees the friend''s book in library_books');
reset role;

select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select is_empty($$ select 1 from public.editions $$, 'a pending requester sees no editions');
select is_empty($$ select 1 from public.works $$, 'a pending requester sees no works');
select is_empty($$ select 1 from public.library_books $$, 'a pending requester sees no books');
reset role;

select pg_temp.sign_in('dddddddd-0000-4000-8000-000000000004');
select is_empty($$ select 1 from public.editions $$, 'a stranger cannot list editions');
select is_empty($$ select 1 from public.works $$, 'a stranger cannot list works');
select is_empty($$ select 1 from public.external_ids $$, 'a stranger cannot list external ids');
select is_empty($$ select 1 from public.editions where isbn13 = '9780306406157' $$, 'a stranger cannot probe the catalog by ISBN');

-- ---------------------------------------------------------------------------
-- Writes: readers cannot change the shared catalog or call its writer.
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.works (title) values ('planted') $$, '42501', null, 'a reader cannot insert a work');
select throws_ok($$ insert into public.editions (work_id, title) values ('eeeeeeee-0000-4000-8000-000000000001', 'planted') $$, '42501', null, 'a reader cannot insert an edition');
select throws_ok($$ update public.editions set title = 'defaced' $$, '42501', null, 'a reader cannot update editions');
select throws_ok($$ delete from public.works $$, '42501', null, 'a reader cannot delete works');
select throws_ok($$ insert into public.external_ids (source, external_id, edition_id) values ('openlibrary_edition', '/books/OL9M', 'eeeeeeee-1111-4000-8000-000000000001') $$, '42501', null, 'a reader cannot attach an identifier');
select throws_ok($$ select public.catalog_resolve_edition('{"isbn":"9780306406157"}', '{"title":"planted"}') $$, '42501', null, 'a reader cannot call the catalog writer');

-- ---------------------------------------------------------------------------
-- Overrides are per reader; sessions record the book's edition.
-- ---------------------------------------------------------------------------
reset role;
insert into public.user_books (id, user_id, edition_id, status)
values ('dddddddd-1111-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000004', 'eeeeeeee-1111-4000-8000-000000000001', 'reading');
select pg_temp.sign_in('dddddddd-0000-4000-8000-000000000004');
update public.user_books set title_override = 'My Title', page_count_override = 410 where id = 'dddddddd-1111-4000-8000-000000000004';
select is((select title from public.library_books where id = 'dddddddd-1111-4000-8000-000000000004'), 'My Title', 'an override wins in the reader''s view');
select is((select page_count from public.library_books where id = 'dddddddd-1111-4000-8000-000000000004'), 410, 'a page count override wins');
select throws_ok($$ insert into public.user_books (user_id, edition_id) values ('dddddddd-0000-4000-8000-000000000004', 'eeeeeeee-1111-4000-8000-000000000001') $$, '23505', null, 'a reader holds one copy per edition');
select set_config('t.session', public.save_reading_session('dddddddd-1111-4000-8000-000000000004',
  (select updated_at from public.user_books where id = 'dddddddd-1111-4000-8000-000000000004'),
  '{"session_date":"2026-12-01","duration_minutes":20,"log_type":"pages","pages_read":405,"start_page":0,"end_page":405,"activity_mode":"reading","read_number":1}',
  405, 'reading', '2026-12-01')::text, true);
select is((select edition_id from public.reading_sessions where id = current_setting('t.session')::uuid), 'eeeeeeee-1111-4000-8000-000000000001'::uuid, 'a session records the book''s edition');
-- Even a direct write (database owner) can't move a session to another edition.
reset role;
update public.reading_sessions set edition_id = gen_random_uuid() where id = current_setting('t.session')::uuid;
select is((select edition_id from public.reading_sessions where id = current_setting('t.session')::uuid), 'eeeeeeee-1111-4000-8000-000000000001'::uuid, 'a session keeps its recorded edition');

select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select title from public.library_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'), 'Private Edition', 'another reader''s override does not leak');
select throws_ok(
  $$ select public.save_reading_session('aaaaaaaa-1111-4000-8000-000000000001',
       (select updated_at from public.user_books where id = 'aaaaaaaa-1111-4000-8000-000000000001'),
       '{"session_date":"2026-12-01","duration_minutes":20,"log_type":"pages","pages_read":405,"start_page":0,"end_page":405,"activity_mode":"reading","read_number":1}',
       405, 'reading', '2026-12-01') $$,
  '22023', 'The current page is outside this edition.', 'the session check uses the catalog page count when there is no override'
);
reset role;

-- ---------------------------------------------------------------------------
-- The writer (as the server's service role).
-- ---------------------------------------------------------------------------
set local role service_role;
select is(
  public.catalog_resolve_edition('{"isbn":"978-0-306-40615-7"}', '{"title":"Other title","publisher":"Ace"}'),
  'eeeeeeee-1111-4000-8000-000000000001'::uuid, 'an ISBN in any form finds the existing edition'
);
select is((select title from public.editions where id = 'eeeeeeee-1111-4000-8000-000000000001'), 'Private Edition', 'the writer never overwrites a shared value');
select is((select publisher from public.editions where id = 'eeeeeeee-1111-4000-8000-000000000001'), 'Ace', 'the writer fills a blank');
select is(
  public.catalog_resolve_edition('{"openlibrary_edition":"/books/OL1M","isbn":"9780143039433"}', '{}'),
  'eeeeeeee-1111-4000-8000-000000000001'::uuid, 'an external edition id is matched before the ISBN'
);
select isnt(
  public.catalog_resolve_edition('{}', '{"title":"Manual book"}'),
  public.catalog_resolve_edition('{}', '{"title":"Manual book"}'),
  'books without identifiers are never merged'
);
select is(
  (select title from public.editions where id = public.catalog_resolve_edition('{"isbn":"9780374169916"}', '{}')),
  null, 'an identifier without provider data creates an edition with no text'
);
select is(
  (select cover_url from public.editions where id = public.catalog_resolve_edition('{"isbn":"9780143039433"}', '{"title":"T","cover_url":"https://evil.example/x.jpg"}')),
  null, 'a cover outside the allowlist never reaches the catalog'
);
select throws_ok($$ select public.catalog_resolve_edition('{"openlibrary_edition":"javascript:alert(1)"}', '{}') $$, 'P0001', 'Invalid Open Library edition key.', 'malformed identifiers are refused');

select * from finish();
rollback;
