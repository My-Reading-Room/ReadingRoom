-- Length and range limits on the original tables (#9), tried as the reader
-- would through a direct API call.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- One book change by the signed-in reader, to their own test book.
create function pg_temp.set_book(p_set text) returns void language plpgsql as $$
begin
  execute format('update public.user_books set %s where id = %L', p_set, '19aaaaaa-1111-4000-8000-000000000001');
end;
$$;
grant execute on function pg_temp.set_book(text) to authenticated;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '19aaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'a@limits19.test', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '19bbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'b@limits19.test', json_build_object('display_name', repeat('n', 200)), now(), now()),
  ('00000000-0000-0000-0000-000000000000', '19cccccc-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   null, '{}', now(), now());
insert into public.works (id, title) values ('19eeeeee-0000-4000-8000-000000000001', 'Limits work');
insert into public.editions (id, work_id, title) values
  ('19eeeeee-1111-4000-8000-000000000001', '19eeeeee-0000-4000-8000-000000000001', 'Limits edition');
insert into public.user_books (id, user_id, edition_id, status) values
  ('19aaaaaa-1111-4000-8000-000000000001', '19aaaaaa-0000-4000-8000-000000000001', '19eeeeee-1111-4000-8000-000000000001', 'tbr');

-- Sign-up never fails on the name: a long one is clipped, no email falls back to 'Reader'.
select is((select char_length(display_name) from public.profiles where id = '19bbbbbb-0000-4000-8000-000000000002'), 80,
  'a 200-character sign-up name is clipped to 80');
select is((select display_name from public.profiles where id = '19cccccc-0000-4000-8000-000000000003'), 'Reader',
  'an account without an email is named Reader');

select pg_temp.sign_in('19aaaaaa-0000-4000-8000-000000000001');

select lives_ok($$ select pg_temp.set_book(
  $s$title_override = repeat('t', 500), author_override = repeat('a', 300), publisher_override = repeat('p', 300),
     binding_override = repeat('b', 80), series_name_override = repeat('s', 200), series_number_override = 0,
     cover_url_override = 'https://example.com/cover.jpg', series_source_url_override = 'https://example.com/series',
     asin_override = 'B000000000', published_year_override = 2100, edition_year_override = 1,
     original_published_year_override = 1, genres = array_fill('g'::text, array[20])$s$) $$,
  'values at every limit save');

select throws_ok($$ select pg_temp.set_book($s$title_override = repeat('t', 501)$s$) $$, '23514', null, 'title over 500 refused');
select throws_ok($$ select pg_temp.set_book($s$title_override = ''$s$) $$, '23514', null, 'empty title refused');
select throws_ok($$ select pg_temp.set_book($s$author_override = repeat('a', 301)$s$) $$, '23514', null, 'author over 300 refused');
select throws_ok($$ select pg_temp.set_book($s$description_override = repeat('d', 20001)$s$) $$, '23514', null, 'description over 20,000 refused');
select throws_ok($$ select pg_temp.set_book($s$binding_override = repeat('b', 81)$s$) $$, '23514', null, 'binding over 80 refused');
select throws_ok($$ select pg_temp.set_book($s$series_name_override = repeat('s', 201)$s$) $$, '23514', null, 'series name over 200 refused');
select throws_ok($$ select pg_temp.set_book($s$cover_url_override = 'http://tracker.example/pixel.gif'$s$) $$, '23514', null, 'non-https cover refused');
select throws_ok($$ select pg_temp.set_book($s$cover_url_override = 'https://x.example/' || repeat('c', 2048)$s$) $$, '23514', null, 'cover URL over 2,048 refused');
select throws_ok($$ select pg_temp.set_book($s$asin_override = 'not-an-asin'$s$) $$, '23514', null, 'malformed ASIN refused');
select throws_ok($$ select pg_temp.set_book($s$edition_year_override = 0$s$) $$, '23514', null, 'year 0 refused');
select throws_ok($$ select pg_temp.set_book($s$genres = array_fill('g'::text, array[21])$s$) $$, '23514', null, '21 genres refused');
select throws_ok($$ select pg_temp.set_book($s$genres = array[repeat('g', 61)]$s$) $$, '23514', null, 'genre over 60 refused');

select throws_ok($$ update public.profiles set display_name = repeat('n', 81) where id = '19aaaaaa-0000-4000-8000-000000000001' $$,
  '23514', null, 'display name over 80 refused');
select throws_ok($$ update public.profiles set display_name = '   ' where id = '19aaaaaa-0000-4000-8000-000000000001' $$,
  '23514', null, 'blank display name refused');
select lives_ok($$ update public.profiles set display_name = repeat('n', 80) where id = '19aaaaaa-0000-4000-8000-000000000001' $$,
  'an 80-character display name saves');

select * from finish();
rollback;
