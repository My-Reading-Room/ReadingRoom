-- Catalog split (#19, docs/CATALOG_SPLIT.md): shared works and editions,
-- external ids, user_books.edition_id, per-reader overrides and the
-- library_books compatibility view. One transaction (explicit below): any failed check
-- aborts the whole migration and leaves user_books untouched.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

lock table public.user_books, public.reading_sessions in share row exclusive mode;

-- Snapshot of every value the view must reproduce (section 6, step 8).
create temp table catalog_before on commit drop as
-- Only real ISBNs (978/979). A store EAN such as a Barnes & Noble ebook id
-- ("294…") passes the check digit but isn't an ISBN; that book gets a private
-- edition instead (found by the prod-copy rehearsal on 2026-12-18: one book).
select id, user_id, title, author,
       case when public.normalize_isbn13(isbn) ~ '^97[89]' then public.normalize_isbn13(isbn) end as isbn,
       nullif(asin, '') as asin,
       nullif(work_key, '') as work_key, nullif(edition_key, '') as edition_key, description,
       published_year, publisher, page_count, height_mm, thickness_mm, cover_url, binding,
       edition_year, original_published_year, series_name, series_number, series_total,
       series_total_source, series_source_url
from public.user_books;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create function public.book_format(p_binding text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_binding is null or btrim(p_binding) = '' then null
    when p_binding ~* 'audio' then 'audio'
    when p_binding ~* '(kindle|e-?book|digital)' then 'ebook'
    when p_binding ~* 'mass market' then 'mass_market'
    when p_binding ~* 'paperback' then 'paperback'
    when p_binding ~* '(hardcover|library binding|leather)' then 'hardcover'
    else 'other'
  end
$$;
comment on function public.book_format(text) is
  'Normalized edition format from a Goodreads or provider binding string.';

-- Covers on shared rows must load under the CSP (src/lib/cover-hosts.ts).
create function public.allowed_cover_url(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select p_url ~ '^https://(covers\.openlibrary\.org|books\.google\.com|books\.googleusercontent\.com)/'
$$;

create table public.works (
  id uuid primary key default gen_random_uuid(),
  title text check (char_length(title) between 1 and 500),
  original_published_year integer check (original_published_year between 1 and 2100),
  description text check (char_length(description) <= 20000),
  series_name text check (char_length(series_name) <= 200),
  series_number numeric check (series_number >= 0),
  series_total integer check (series_total between 1 and 500),
  series_total_source text check (series_total_source in ('manual', 'listofbooks')),
  series_source_url text check (char_length(series_source_url) <= 2048)
);
comment on table public.works is
  'Shared catalog: the story, independent of printing. No per-reader columns or timestamps (#19).';

create table public.editions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id),
  title text check (char_length(title) between 1 and 500),
  author text not null default '' check (char_length(author) <= 300),
  isbn13 text check (isbn13 ~ '^97[89][0-9]{10}$'),
  asin text check (asin ~ '^[A-Z0-9]{10}$'),
  format text check (format in ('hardcover', 'paperback', 'mass_market', 'ebook', 'audio', 'other')),
  binding text check (char_length(binding) <= 80),
  publisher text check (char_length(publisher) <= 300),
  published_year integer check (published_year between 1 and 2100),
  edition_year integer check (edition_year between 1 and 2100),
  page_count integer check (page_count > 0),
  height_mm numeric check (height_mm > 0),
  thickness_mm numeric check (thickness_mm > 0),
  cover_url text check (public.allowed_cover_url(cover_url))
);
create unique index editions_isbn13_key on public.editions (isbn13) where isbn13 is not null;
create index editions_work_idx on public.editions (work_id);
comment on table public.editions is
  'Shared catalog: one printing. Rows with identifiers hold only provider text (possibly none: a NULL title means readers'' overrides supply it); see docs/CATALOG_SPLIT.md section 3.';

create table public.external_ids (
  -- Provider-verified ids only. Goodreads Book Ids come from reader-supplied CSVs, so
  -- they stay per reader: shared, they could link someone else's export to the wrong book.
  source text not null check (source in ('openlibrary_work', 'openlibrary_edition', 'googlebooks')),
  external_id text not null check (char_length(external_id) between 1 and 80),
  work_id uuid references public.works(id) on delete cascade,
  edition_id uuid references public.editions(id) on delete cascade,
  primary key (source, external_id),
  check ((source = 'openlibrary_work') = (work_id is not null and edition_id is null)),
  check ((source <> 'openlibrary_work') = (edition_id is not null and work_id is null))
);
create index external_ids_work_idx on public.external_ids (work_id) where work_id is not null;
create index external_ids_edition_idx on public.external_ids (edition_id) where edition_id is not null;

-- ---------------------------------------------------------------------------
-- Backfill (section 6). Trusted, one-time: existing readers' data seeds the catalog.
-- ---------------------------------------------------------------------------

-- Step 2-3: one edition per ISBN-13, else per Open Library edition key, else per book.
create temp table catalog_book_group on commit drop as
select b.id as book_id, b.created_at,
       coalesce('isbn:' || before.isbn, 'ek:' || before.edition_key, 'book:' || b.id::text) as gkey
from public.user_books b join catalog_before before using (id);

-- Step 4: editions sharing an Open Library work key share a work.
create temp table catalog_group_work on commit drop as
select g.gkey,
       coalesce('olw:' || mode() within group (order by before.work_key), 'g:' || g.gkey) as wkey
from catalog_book_group g join catalog_before before on before.id = g.book_id
group by g.gkey;

create temp table catalog_work_ids on commit drop as
select wkey, gen_random_uuid() as work_id from (select distinct wkey from catalog_group_work) w;

create temp table catalog_edition_ids on commit drop as
select gw.gkey, gen_random_uuid() as edition_id, w.work_id
from catalog_group_work gw join catalog_work_ids w using (wkey);

-- Most common non-null value per field (mode() skips nulls; ties go to sort order).
insert into public.works (id, title, original_published_year, description, series_name,
  series_number, series_total, series_total_source, series_source_url)
select w.work_id,
       mode() within group (order by b.title),
       mode() within group (order by b.original_published_year),
       mode() within group (order by b.description),
       mode() within group (order by b.series_name),
       mode() within group (order by b.series_number),
       mode() within group (order by b.series_total),
       mode() within group (order by b.series_total_source),
       mode() within group (order by b.series_source_url)
from catalog_work_ids w
join catalog_group_work gw using (wkey)
join catalog_book_group g using (gkey)
join catalog_before b on b.id = g.book_id
group by w.work_id;

insert into public.editions (id, work_id, title, author, isbn13, asin, format, binding, publisher,
  published_year, edition_year, page_count, height_mm, thickness_mm, cover_url)
select e.edition_id, e.work_id,
       mode() within group (order by b.title),
       coalesce(mode() within group (order by b.author), ''),
       mode() within group (order by b.isbn),
       mode() within group (order by upper(b.asin)),
       public.book_format(mode() within group (order by b.binding)),
       mode() within group (order by b.binding),
       mode() within group (order by b.publisher),
       mode() within group (order by b.published_year),
       mode() within group (order by b.edition_year),
       mode() within group (order by b.page_count),
       mode() within group (order by b.height_mm),
       mode() within group (order by b.thickness_mm),
       mode() within group (order by b.cover_url) filter (where public.allowed_cover_url(b.cover_url))
from catalog_edition_ids e
join catalog_book_group g using (gkey)
join catalog_before b on b.id = g.book_id
group by e.edition_id, e.work_id;

-- Step 5: identifiers, skipping any that would point at two rows.
insert into public.external_ids (source, external_id, work_id)
select 'openlibrary_work', b.work_key, min(e.work_id::text)::uuid
from catalog_before b
join catalog_book_group g on g.book_id = b.id
join catalog_edition_ids e using (gkey)
where b.work_key is not null
group by b.work_key
having count(distinct e.work_id) = 1;

insert into public.external_ids (source, external_id, edition_id)
select case when b.edition_key like 'google:%' then 'googlebooks' else 'openlibrary_edition' end,
       case when b.edition_key like 'google:%' then substr(b.edition_key, 8) else b.edition_key end,
       min(e.edition_id::text)::uuid
from catalog_before b
join catalog_book_group g on g.book_id = b.id
join catalog_edition_ids e using (gkey)
where b.edition_key is not null
group by b.edition_key
having count(distinct e.edition_id) = 1;

-- Step 6: link copies and sessions.
alter table public.user_books add column edition_id uuid references public.editions(id);
update public.user_books b set edition_id = e.edition_id
from catalog_book_group g join catalog_edition_ids e using (gkey)
where g.book_id = b.id;
alter table public.user_books alter column edition_id set not null;
alter table public.user_books add constraint user_books_user_edition_key unique (user_id, edition_id);
create index user_books_edition_idx on public.user_books (edition_id);

alter table public.reading_sessions add column edition_id uuid references public.editions(id);
update public.reading_sessions s set edition_id = b.edition_id
from public.user_books b where b.id = s.user_book_id;
alter table public.reading_sessions alter column edition_id set not null;
create index reading_sessions_edition_idx on public.reading_sessions (edition_id);
comment on column public.reading_sessions.edition_id is
  'The printing this session''s page numbers refer to: the book''s edition when the session was logged.';

-- Step 7: descriptive columns become per-reader overrides (null = use the catalog).
alter table public.user_books alter column title drop not null;
alter table public.user_books alter column author drop not null, alter column author drop default;
alter table public.user_books rename column title to title_override;
alter table public.user_books rename column author to author_override;
alter table public.user_books rename column description to description_override;
alter table public.user_books rename column published_year to published_year_override;
alter table public.user_books rename column publisher to publisher_override;
alter table public.user_books rename column page_count to page_count_override;
alter table public.user_books rename column height_mm to height_mm_override;
alter table public.user_books rename column thickness_mm to thickness_mm_override;
alter table public.user_books rename column cover_url to cover_url_override;
alter table public.user_books rename column binding to binding_override;
alter table public.user_books rename column edition_year to edition_year_override;
alter table public.user_books rename column original_published_year to original_published_year_override;
alter table public.user_books rename column series_name to series_name_override;
alter table public.user_books rename column series_number to series_number_override;
alter table public.user_books rename column series_total to series_total_override;
alter table public.user_books rename column series_total_source to series_total_source_override;
alter table public.user_books rename column series_source_url to series_source_url_override;
alter table public.user_books rename column asin to asin_override;

update public.user_books b set
  title_override = nullif(b.title_override, e.title),
  author_override = nullif(b.author_override, e.author),
  description_override = case when b.description_override is distinct from w.description then b.description_override end,
  published_year_override = case when b.published_year_override is distinct from e.published_year then b.published_year_override end,
  publisher_override = case when b.publisher_override is distinct from e.publisher then b.publisher_override end,
  page_count_override = case when b.page_count_override is distinct from e.page_count then b.page_count_override end,
  height_mm_override = case when b.height_mm_override is distinct from e.height_mm then b.height_mm_override end,
  thickness_mm_override = case when b.thickness_mm_override is distinct from e.thickness_mm then b.thickness_mm_override end,
  cover_url_override = case when b.cover_url_override is distinct from e.cover_url then b.cover_url_override end,
  binding_override = case when b.binding_override is distinct from e.binding then b.binding_override end,
  edition_year_override = case when b.edition_year_override is distinct from e.edition_year then b.edition_year_override end,
  original_published_year_override = case when b.original_published_year_override is distinct from w.original_published_year then b.original_published_year_override end,
  series_name_override = case when b.series_name_override is distinct from w.series_name then b.series_name_override end,
  series_number_override = case when b.series_number_override is distinct from w.series_number then b.series_number_override end,
  series_total_override = case when b.series_total_override is distinct from w.series_total then b.series_total_override end,
  series_total_source_override = case when b.series_total_source_override is distinct from w.series_total_source then b.series_total_source_override end,
  series_source_url_override = case when b.series_source_url_override is distinct from w.series_source_url then b.series_source_url_override end,
  asin_override = case when nullif(b.asin_override, '') is distinct from e.asin then nullif(b.asin_override, '') end
from public.editions e join public.works w on w.id = e.work_id
where e.id = b.edition_id;

-- Identifiers now live on the edition and in external_ids.
alter table public.user_books drop column isbn, drop column work_key, drop column edition_key;

comment on column public.user_books.title_override is
  'Per-reader override of the catalog value; NULL means use the edition/work value. Same for every *_override column.';

-- ---------------------------------------------------------------------------
-- Compatibility view (section 5): today's column names, override over catalog.
-- ---------------------------------------------------------------------------

create view public.library_books with (security_invoker = true) as
select
  b.id, b.user_id, b.edition_id, e.work_id,
  coalesce(b.title_override, e.title, w.title, '') as title,
  coalesce(b.author_override, e.author) as author,
  e.isbn13 as isbn,
  coalesce(b.asin_override, e.asin) as asin,
  e.format,
  (select x.external_id from public.external_ids x
     where x.work_id = e.work_id and x.source = 'openlibrary_work' order by x.external_id limit 1) as work_key,
  (select case x.source when 'googlebooks' then 'google:' || x.external_id else x.external_id end
     from public.external_ids x
     where x.edition_id = e.id and x.source in ('openlibrary_edition', 'googlebooks')
     order by x.source desc, x.external_id limit 1) as edition_key,
  coalesce(b.description_override, w.description) as description,
  coalesce(b.published_year_override, e.published_year) as published_year,
  coalesce(b.publisher_override, e.publisher) as publisher,
  coalesce(b.page_count_override, e.page_count) as page_count,
  coalesce(b.height_mm_override, e.height_mm) as height_mm,
  coalesce(b.thickness_mm_override, e.thickness_mm) as thickness_mm,
  coalesce(b.cover_url_override, e.cover_url) as cover_url,
  coalesce(b.binding_override, e.binding) as binding,
  coalesce(b.edition_year_override, e.edition_year) as edition_year,
  coalesce(b.original_published_year_override, w.original_published_year) as original_published_year,
  coalesce(b.series_name_override, w.series_name) as series_name,
  coalesce(b.series_number_override, w.series_number) as series_number,
  coalesce(b.series_total_override, w.series_total) as series_total,
  coalesce(b.series_total_source_override, w.series_total_source) as series_total_source,
  coalesce(b.series_source_url_override, w.series_source_url) as series_source_url,
  b.genres, b.status, b.favorite, b.rating, b.started_on, b.finished_on, b.current_page,
  b.shelf_order, b.notes, b.created_at, b.updated_at, b.tbr_added_on, b.read_history,
  b.goodreads_added_on
from public.user_books b
join public.editions e on e.id = b.edition_id
join public.works w on w.id = e.work_id;
comment on view public.library_books is
  'A reader''s books with catalog values; per-reader overrides win. Row visibility follows user_books RLS.';

-- ---------------------------------------------------------------------------
-- Access (section 3): catalog rows are visible only through books you can see.
-- ---------------------------------------------------------------------------

alter table public.works enable row level security;
alter table public.editions enable row level security;
alter table public.external_ids enable row level security;

create policy "Read editions of visible books" on public.editions for select to authenticated
  using (exists (select 1 from public.user_books b where b.edition_id = editions.id));
create policy "Read works of visible editions" on public.works for select to authenticated
  using (exists (select 1 from public.editions e where e.work_id = works.id));
create policy "Read ids of visible catalog rows" on public.external_ids for select to authenticated
  using (
    exists (select 1 from public.editions e where e.id = external_ids.edition_id)
    or exists (select 1 from public.works w where w.id = external_ids.work_id)
  );

revoke all on public.works, public.editions, public.external_ids from anon, authenticated;
grant select on public.works, public.editions, public.external_ids to authenticated;
grant all on public.works, public.editions, public.external_ids to service_role;
revoke all on public.library_books from anon, authenticated;
grant select on public.library_books to authenticated;
grant select on public.library_books to service_role;

-- Sessions record the book's edition when logged; readers cannot set it.
create or replace function public.validate_reading_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_owner uuid; v_book_pages integer; v_edition uuid;
begin
  select b.user_id, coalesce(b.page_count_override, e.page_count), b.edition_id
    into v_owner, v_book_pages, v_edition
    from public.user_books b join public.editions e on e.id = b.edition_id
    where b.id = new.user_book_id;
  if v_owner is null or new.user_id <> v_owner then
    raise exception 'The reading session must belong to the book owner.';
  end if;
  if tg_op = 'INSERT' or new.user_book_id is distinct from old.user_book_id then
    new.edition_id := v_edition;
  else
    new.edition_id := old.edition_id;
  end if;
  if new.log_type = 'audio_position' then
    new.pages_read := null;
  elsif new.log_type = 'pages' and new.end_page is not null then
    if v_book_pages is not null and new.end_page > v_book_pages then
      raise exception 'Ending page exceeds the selected book edition page count.';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Step 8: every value a book had must come through the view unchanged, or nothing
-- is committed. A blank may now show the shared value from another copy of the same
-- edition or work; every identifier a book had must still be attached to it.
-- ---------------------------------------------------------------------------

do $$
declare v_mismatch bigint; v_books bigint;
begin
  if exists (select 1 from public.user_books where edition_id is null) then
    raise exception 'Catalog split: a book has no edition.';
  end if;
  select count(*) into v_books from public.library_books;
  if v_books <> (select count(*) from catalog_before) then
    raise exception 'Catalog split: % books before, % after.', (select count(*) from catalog_before), v_books;
  end if;
  select count(*) into v_mismatch
  from catalog_before o join public.library_books n using (id)
  where o.user_id is distinct from n.user_id
     or (o.title is not null and o.title is distinct from n.title)
     or (o.author is not null and o.author is distinct from n.author)
     or (o.isbn is not null and o.isbn is distinct from n.isbn)
     or (o.asin is not null and o.asin is distinct from n.asin)
     or (o.description is not null and o.description is distinct from n.description)
     or (o.published_year is not null and o.published_year is distinct from n.published_year)
     or (o.publisher is not null and o.publisher is distinct from n.publisher)
     or (o.page_count is not null and o.page_count is distinct from n.page_count)
     or (o.height_mm is not null and o.height_mm is distinct from n.height_mm)
     or (o.thickness_mm is not null and o.thickness_mm is distinct from n.thickness_mm)
     or (o.cover_url is not null and o.cover_url is distinct from n.cover_url)
     or (o.binding is not null and o.binding is distinct from n.binding)
     or (o.edition_year is not null and o.edition_year is distinct from n.edition_year)
     or (o.original_published_year is not null and o.original_published_year is distinct from n.original_published_year)
     or (o.series_name is not null and o.series_name is distinct from n.series_name)
     or (o.series_number is not null and o.series_number is distinct from n.series_number)
     or (o.series_total is not null and o.series_total is distinct from n.series_total)
     or (o.series_total_source is not null and o.series_total_source is distinct from n.series_total_source)
     or (o.series_source_url is not null and o.series_source_url is distinct from n.series_source_url)
     or (o.work_key is not null and not exists (
          select 1 from public.external_ids x
          where x.source = 'openlibrary_work' and x.external_id = o.work_key and x.work_id = n.work_id))
     or (o.edition_key is not null and not exists (
          select 1 from public.external_ids x
          where x.edition_id = n.edition_id
            and ((x.source = 'googlebooks' and 'google:' || x.external_id = o.edition_key)
              or (x.source = 'openlibrary_edition' and x.external_id = o.edition_key))));
  if v_mismatch > 0 then
    raise exception 'Catalog split: % books would change; nothing was migrated.', v_mismatch;
  end if;
  if exists (select 1 from public.reading_sessions s join public.user_books b on b.id = s.user_book_id
             where s.edition_id <> b.edition_id) then
    raise exception 'Catalog split: a session points at the wrong edition.';
  end if;
  raise notice 'Catalog split: % books, % editions, % works, % external ids.',
    v_books, (select count(*) from public.editions), (select count(*) from public.works),
    (select count(*) from public.external_ids);
end;
$$;

commit;
