-- Goodreads book ids per reader, and the reader's own shelves (Cy's PR #51
-- library slice, reworked per the Dec 10 decisions).
--
-- goodreads_book_id lives on the reader's copy, never the shared catalog:
-- it's what that reader's Goodreads export says, and it's unique per reader.
--
-- Shelves: as many as a reader likes, and a book can be on several (like
-- tags). Owner-only for now; `visibility` only allows 'private' until sharing
-- (e.g. a public christmas-list shelf) is built, which will read through a
-- narrow function and a revocable link, not by widening these policies.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

alter table public.user_books
  add column goodreads_book_id text check (goodreads_book_id ~ '^[0-9]{1,20}$');
create unique index user_books_goodreads_book_id on public.user_books (user_id, goodreads_book_id)
  where goodreads_book_id is not null;

-- Same view, one column added at the end.
create or replace view public.library_books with (security_invoker = true) as
 SELECT b.id,
    b.user_id,
    b.edition_id,
    e.work_id,
    COALESCE(b.title_override, e.title, w.title, ''::text) AS title,
    COALESCE(b.author_override, e.author) AS author,
    e.isbn13 AS isbn,
    COALESCE(b.asin_override, e.asin) AS asin,
    e.format,
    ( SELECT x.external_id
           FROM public.external_ids x
          WHERE x.work_id = e.work_id AND x.source = 'openlibrary_work'::text
          ORDER BY x.external_id
         LIMIT 1) AS work_key,
    ( SELECT
                CASE x.source
                    WHEN 'googlebooks'::text THEN 'google:'::text || x.external_id
                    ELSE x.external_id
                END AS external_id
           FROM public.external_ids x
          WHERE x.edition_id = e.id AND (x.source = ANY (ARRAY['openlibrary_edition'::text, 'googlebooks'::text]))
          ORDER BY x.source DESC, x.external_id
         LIMIT 1) AS edition_key,
    COALESCE(b.description_override, w.description) AS description,
    COALESCE(b.published_year_override, e.published_year) AS published_year,
    COALESCE(b.publisher_override, e.publisher) AS publisher,
    COALESCE(b.page_count_override, e.page_count) AS page_count,
    COALESCE(b.height_mm_override, e.height_mm) AS height_mm,
    COALESCE(b.thickness_mm_override, e.thickness_mm) AS thickness_mm,
    COALESCE(b.cover_url_override, e.cover_url) AS cover_url,
    COALESCE(b.binding_override, e.binding) AS binding,
    COALESCE(b.edition_year_override, e.edition_year) AS edition_year,
    COALESCE(b.original_published_year_override, w.original_published_year) AS original_published_year,
    COALESCE(b.series_name_override, w.series_name) AS series_name,
    COALESCE(b.series_number_override, w.series_number) AS series_number,
    COALESCE(b.series_total_override, w.series_total) AS series_total,
    COALESCE(b.series_total_source_override, w.series_total_source) AS series_total_source,
    COALESCE(b.series_source_url_override, w.series_source_url) AS series_source_url,
    b.genres,
    b.status,
    b.favorite,
    b.rating,
    b.started_on,
    b.finished_on,
    b.current_page,
    b.shelf_order,
    COALESCE(n.note, ''::text) AS notes,
    b.created_at,
    b.updated_at,
    b.tbr_added_on,
    b.read_history,
    b.goodreads_added_on,
    b.goodreads_book_id
   FROM public.user_books b
     JOIN public.editions e ON e.id = b.edition_id
     JOIN public.works w ON w.id = e.work_id
     LEFT JOIN public.book_private_notes n ON n.book_id = b.id;

create table public.reader_shelves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 80),
  description text check (pg_catalog.char_length(description) <= 500),
  visibility text not null default 'private' check (visibility in ('private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index reader_shelves_name on public.reader_shelves (user_id, pg_catalog.lower(pg_catalog.btrim(name)));

create table public.reader_shelf_books (
  shelf_id uuid not null references public.reader_shelves(id) on delete cascade,
  book_id uuid not null references public.user_books(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (shelf_id, book_id)
);
create index reader_shelf_books_book on public.reader_shelf_books (book_id);
create index reader_shelf_books_user on public.reader_shelf_books (user_id);

alter table public.reader_shelves enable row level security;
alter table public.reader_shelf_books enable row level security;
revoke all on public.reader_shelves, public.reader_shelf_books from public, anon, authenticated;
grant select, insert, update, delete on public.reader_shelves to authenticated;
grant select, insert, delete on public.reader_shelf_books to authenticated;
grant all on public.reader_shelves, public.reader_shelf_books to service_role;

create policy "Own shelves" on public.reader_shelves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Read own shelf books" on public.reader_shelf_books for select to authenticated
  using (user_id = (select auth.uid()));
-- Both the shelf and the book must be the reader's own.
create policy "Shelve own books" on public.reader_shelf_books for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.reader_shelves s where s.id = shelf_id and s.user_id = (select auth.uid()))
  and exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid()))
);
create policy "Unshelve own books" on public.reader_shelf_books for delete to authenticated
  using (user_id = (select auth.uid()));

create function public.reader_shelves_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'A shelf stays with its owner.' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.reader_shelves_touch() from public, anon, authenticated;
create trigger reader_shelves_touch before update on public.reader_shelves
  for each row execute function public.reader_shelves_touch();

-- Move books from one shelf to another in one step (removing from the first,
-- adding to the second). Runs as the reader, so RLS applies throughout.
create function public.move_shelf_books(p_book_ids uuid[], p_from uuid, p_to uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_moved integer;
begin
  if v_reader is null or p_from is null or p_to is null or p_from = p_to
     or coalesce(pg_catalog.cardinality(p_book_ids), 0) not between 1 and 2000 then
    raise exception 'Choose books and two different shelves.' using errcode = '22023';
  end if;
  if (select count(*) from public.reader_shelves where id in (p_from, p_to) and user_id = v_reader) <> 2 then
    raise exception 'Both shelves must be yours.' using errcode = '42501';
  end if;
  -- Only books that are on the source shelf move.
  with moved as (
    delete from public.reader_shelf_books
      where shelf_id = p_from and user_id = v_reader and book_id = any (p_book_ids)
      returning book_id
  )
  insert into public.reader_shelf_books (shelf_id, book_id, user_id)
    select p_to, book_id, v_reader from moved
    on conflict (shelf_id, book_id) do nothing;
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;
revoke all on function public.move_shelf_books(uuid[], uuid, uuid) from public, anon;
grant execute on function public.move_shelf_books(uuid[], uuid, uuid) to authenticated, service_role;

commit;
