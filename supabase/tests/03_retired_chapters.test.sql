-- Chapter maps are retired (docs/CATALOG_SPLIT.md, section 8a); ISBN normalization stays.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

select hasnt_table('public', 'chapter_boundaries', 'chapter_boundaries is gone');
select hasnt_table('public', 'shared_chapter_maps', 'shared_chapter_maps is gone');
select hasnt_column('public', 'reading_sessions', 'chapter_from', 'sessions have no chapter_from');
select hasnt_column('public', 'reading_sessions', 'chapter_to', 'sessions have no chapter_to');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname ~ 'chapter'),
  null,
  'no chapter functions remain'
);

select is(public.normalize_isbn13('978-0-14-303943-3'), '9780143039433', 'a hyphenated ISBN-13 is normalized');
select is(public.normalize_isbn13('0374169918'), '9780374169916', 'an ISBN-10 becomes ISBN-13');
select is(public.normalize_isbn13('="0374169918"'), '9780374169916', 'a Goodreads Excel-escaped ISBN-10 becomes ISBN-13');
select is(public.normalize_isbn13('9780143039434'), null, 'a bad ISBN-13 check digit is rejected');
select is(public.normalize_isbn13('42'), null, 'a too-short value is rejected');

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'cccccccc-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'c@test.local', '{"display_name":"Reader C"}', now(), now());
-- A shared catalog edition for the test books (#19).
insert into public.works (id, title) values ('eeeeeeee-0000-4000-8000-000000000003', 'Test work');
insert into public.editions (id, work_id, title, page_count) values ('eeeeeeee-1111-4000-8000-000000000003', 'eeeeeeee-0000-4000-8000-000000000003', 'Test edition', 300);
insert into public.user_books (id, user_id, edition_id)
values ('cccccccc-1111-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003', 'eeeeeeee-1111-4000-8000-000000000003');

select throws_ok(
  $$ insert into public.reading_sessions (user_id, user_book_id, duration_minutes, log_type, pages_read, session_date)
     values ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-1111-4000-8000-000000000003', 20, 'chapters', 10, current_date) $$,
  '23514', null, 'a chapter-logged session is refused'
);
select lives_ok(
  $$ insert into public.reading_sessions (user_id, user_book_id, duration_minutes, log_type, pages_read, start_page, end_page, session_date)
     values ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-1111-4000-8000-000000000003', 20, 'pages', 10, 0, 10, current_date) $$,
  'a page-logged session still saves'
);

select * from finish();
rollback;
