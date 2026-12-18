-- Rehearse the catalog split (20261209000000) on production-shaped synthetic data.
-- Usage (local stack only; see docs/CATALOG_SPLIT.md section 7):
--   supabase db reset --version 20261208000000 --no-seed
--   (echo 'begin;'; cat supabase/rehearsal/catalog_split_seed.sql; grep -vE '^(begin|commit);$' supabase/migrations/20261209000000_catalog_split.sql; cat supabase/rehearsal/catalog_split_report.sql) \
--     | docker exec -i supabase_db_ReadingRoom psql -U postgres -v ON_ERROR_STOP=1
--   supabase db reset
-- Synthetic, production-shaped data for rehearsing the catalog split.
-- Patterns from read-only aggregate counts of production (2026-12-08); no real data.
create function pg_temp.isbn13(n bigint) returns text language sql as $$
  with b as (select '978' || lpad(n::text, 9, '0') s)
  select s || ((10 - (select sum(substr(s, i, 1)::int * case when i % 2 = 0 then 3 else 1 end)
                      from generate_series(1, 12) i) % 10) % 10)::text from b
$$;
create function pg_temp.isbn10(i13 text) returns text language sql as $$
  with b as (select substr(i13, 4, 9) s),
  c as (select s, (11 - (select sum((11 - i) * substr(s, i, 1)::int) from generate_series(1, 9) i) % 11) % 11 d from b)
  select s || case d when 10 then 'X' else d::text end from c
$$;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('dddddddd-0000-4000-8000-00000000000' || u)::uuid,
       'authenticated', 'authenticated', 'rehearsal' || u || '@example.test',
       json_build_object('display_name', 'Rehearsal ' || u), now(), now()
from generate_series(1, 4) u;

-- Shared ISBN pool: 1..90 owned by readers 1+2, 91..104 by readers 1+2+3.
create temp table r_books (n serial, user_no int, isbn text, edition_key text, work_key text,
  title text, author text, page_count int, publisher text, binding text, cover_url text,
  series_name text, series_number numeric, series_total int, edition_year int, description text);

insert into r_books (user_no, isbn) select u, pg_temp.isbn13(k) from generate_series(1, 104) k, generate_series(1, 2) u;
insert into r_books (user_no, isbn) select 3, pg_temp.isbn13(k) from generate_series(91, 104) k;
-- Unique ISBNs to reach the per-reader totals, leaving room for the special cases below.
insert into r_books (user_no, isbn) select 1, pg_temp.isbn13(1000 + k) from generate_series(1, 916 - 104 - 120) k;
insert into r_books (user_no, isbn) select 2, pg_temp.isbn13(3000 + k) from generate_series(1, 306 - 104 - 20) k;
insert into r_books (user_no, isbn) select 3, pg_temp.isbn13(5000 + k) from generate_series(1, 253 - 14 - 15) k;
insert into r_books (user_no, isbn) select 4, pg_temp.isbn13(7000 + k) from generate_series(1, 124 - 14) k;
-- 14 ISBN-10s: 5 are another reader's shared ISBN-13 (must merge), 9 are new.
insert into r_books (user_no, isbn) select 4, pg_temp.isbn10(pg_temp.isbn13(k)) from generate_series(1, 5) k;
insert into r_books (user_no, isbn) select 4, pg_temp.isbn10(pg_temp.isbn13(9000 + k)) from generate_series(1, 9) k;
-- One invalid ISBN.
insert into r_books (user_no, isbn) values (3, '42');
-- 154 without ISBN: 16 Open Library edition keys (2 shared across readers), the rest bare.
insert into r_books (user_no, edition_key) select 1, '/books/OL' || (100 + k) || 'M' from generate_series(1, 14) k;
insert into r_books (user_no, edition_key) select 2, '/books/OL' || (100 + k) || 'M' from generate_series(1, 2) k;
insert into r_books (user_no) select 1 from generate_series(1, 105);
insert into r_books (user_no) select 2 from generate_series(1, 18);
insert into r_books (user_no) select 3 from generate_series(1, 14);

update r_books set
  title = 'Title ' || coalesce(isbn, edition_key, 'n' || n),
  author = 'Author ' || (n % 300),
  page_count = 120 + (n % 700),
  publisher = 'Publisher ' || (n % 40),
  binding = (array['Hardcover','Paperback','Kindle Edition','Mass Market Paperback','ebook','Audible Audio','Leather Bound',null])[1 + n % 8],
  cover_url = case when n % 2 = 0 and isbn is not null then 'https://covers.openlibrary.org/b/isbn/' || isbn || '-M.jpg?default=false' end,
  edition_year = 1990 + n % 35;
-- Copies of the same ISBN agree, except one conflicting group (ISBN #7).
update r_books r set title = s.title, author = s.author, page_count = s.page_count, publisher = s.publisher,
  binding = s.binding, cover_url = s.cover_url, edition_year = s.edition_year
from (select distinct on (isbn) * from r_books where isbn is not null order by isbn, n) s
where r.isbn = s.isbn and r.n <> s.n;
update r_books set title = 'Title variant', author = 'Author, Translator', page_count = 999, publisher = 'Other press',
  binding = 'Paperback', cover_url = 'https://encrypted-tbn0.gstatic.com/x', edition_year = 2001
where user_no = 2 and isbn = pg_temp.isbn13(7);
-- Covers outside the allowlist; work keys (3 works span two ISBNs; one copy lacks its key).
update r_books set cover_url = 'https://cdn.shopify.com/c.jpg' where n in (select n from r_books where isbn is not null and user_no = 1 order by n desc limit 1);
update r_books set work_key = '/works/OL' || (n % 240) || 'W' where n % 6 = 0 and isbn is not null;
-- Copies of one ISBN share their work key, as in production (0 groups with two keys).
update r_books r set work_key = s.work_key
from (select distinct on (coalesce(isbn,'')) isbn, work_key from r_books where isbn is not null order by coalesce(isbn,''), n) s
where r.isbn = s.isbn;
update r_books set work_key = '/works/OL9001W' where isbn in (pg_temp.isbn13(2001), pg_temp.isbn13(2002));
update r_books set work_key = '/works/OL9002W' where isbn in (pg_temp.isbn13(3001), pg_temp.isbn13(3002));
update r_books set work_key = '/works/OL9003W' where isbn in (pg_temp.isbn13(5001), pg_temp.isbn13(5002));
update r_books r set work_key = s.work_key from (select isbn, work_key from r_books where user_no = 1 and isbn = pg_temp.isbn13(12)) s where r.isbn = s.isbn;
update r_books set work_key = '/works/OL12W' where isbn = pg_temp.isbn13(12) and user_no = 1;
update r_books set work_key = null where isbn = pg_temp.isbn13(12) and user_no = 2;
-- Series (one #0 prequel, three totals) and some descriptions.
update r_books set series_name = 'Series ' || (n % 30), series_number = n % 9 where n % 6 = 1;
update r_books set series_total = 9, series_name = 'Series 1', series_number = 2 where n in (7, 13, 19);
update r_books set description = 'A description ' || n where n % 39 = 0;

insert into public.user_books (user_id, title, author, isbn, edition_key, work_key, page_count, publisher,
  binding, cover_url, series_name, series_number, series_total, series_total_source, edition_year, description,
  status, genres)
select ('dddddddd-0000-4000-8000-00000000000' || user_no)::uuid, title, author, isbn, edition_key, work_key,
  page_count, publisher, binding, cover_url, series_name, series_number, series_total,
  case when series_total is not null then 'manual' end, edition_year, description,
  (array['tbr','reading','finished','dnf'])[1 + n % 4], array['Fiction']
from r_books;

-- 86 page-logged sessions on reader 1's started books.
insert into public.reading_sessions (user_id, user_book_id, duration_minutes, log_type, pages_read, start_page, end_page, session_date)
select b.user_id, b.id, 30, 'pages', 20, 0, 20, current_date - (row_number() over ())::int
from (select * from public.user_books where user_id = 'dddddddd-0000-4000-8000-000000000001' and page_count > 20 order by id limit 86) b;

select (select count(*) from public.user_books where user_id::text like 'dddddddd%') rehearsal_books,
       (select count(*) from public.reading_sessions where user_id::text like 'dddddddd%') rehearsal_sessions;
