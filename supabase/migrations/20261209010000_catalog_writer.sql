-- The only write path into the shared catalog (#19, docs/CATALOG_SPLIT.md section 3).
-- Executable by service_role alone: the app calls it from one server-only module
-- with data it fetched from a provider itself. Signed-in readers cannot call it,
-- so nobody can plant catalog text that other readers would be matched to.
--
-- p_ids:  { isbn, openlibrary_edition, openlibrary_work, googlebooks } (all optional)
-- p_meta: { title, author, publisher, binding, published_year, edition_year, page_count,
--           height_mm, thickness_mm, cover_url, asin, original_published_year, description,
--           series_name, series_number, series_total, series_total_source, series_source_url }
--
-- p_meta MUST come from a provider response the server fetched, unless p_ids is empty.
-- With an identifier but no provider data, pass p_meta = '{}': the edition then holds
-- only the identifier, and the reader's own values go in their *_override columns.
--
-- With an identifier: returns the matching edition (filling only its blank fields)
-- or creates one. Without any identifier: always creates a new, unmatchable edition.

begin;

create function public.catalog_resolve_edition(p_ids jsonb, p_meta jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_isbn text := public.normalize_isbn13(p_ids->>'isbn');
  v_ol_edition text := nullif(btrim(p_ids->>'openlibrary_edition'), '');
  v_ol_work text := nullif(btrim(p_ids->>'openlibrary_work'), '');
  v_google text := nullif(btrim(p_ids->>'googlebooks'), '');
  v_title text := nullif(btrim(p_meta->>'title'), '');
  v_cover text := case when public.allowed_cover_url(p_meta->>'cover_url') then p_meta->>'cover_url' end;
  v_edition uuid;
  v_work uuid;
begin
  if v_ol_edition is not null and v_ol_edition !~ '^/books/OL[0-9]+M$' then
    raise exception 'Invalid Open Library edition key.';
  end if;
  if v_ol_work is not null and v_ol_work !~ '^/works/OL[0-9]+W$' then
    raise exception 'Invalid Open Library work key.';
  end if;
  if v_google is not null and v_google !~ '^[A-Za-z0-9_-]{1,40}$' then
    raise exception 'Invalid Google Books id.';
  end if;

  -- Serialize resolvers for the same ISBN so two readers adding it at once share one row.
  if v_isbn is not null then
    perform pg_advisory_xact_lock(hashtextextended('catalog:' || v_isbn, 0));
  end if;

  -- 1. External edition id, 2. ISBN-13. Never fuzzy (section 6).
  select x.edition_id into v_edition from public.external_ids x
  where (x.source, x.external_id) in (('openlibrary_edition', v_ol_edition), ('googlebooks', v_google))
  limit 1;
  if v_edition is null and v_isbn is not null then
    select e.id into v_edition from public.editions e where e.isbn13 = v_isbn;
  end if;

  if v_edition is not null then
    -- Fill blanks only; never overwrite a shared value.
    update public.editions e set
      title = coalesce(e.title, v_title),
      author = case when e.author = '' then coalesce(nullif(btrim(p_meta->>'author'), ''), '') else e.author end,
      isbn13 = coalesce(e.isbn13, v_isbn),
      asin = coalesce(e.asin, upper(nullif(p_meta->>'asin', ''))),
      binding = coalesce(e.binding, nullif(p_meta->>'binding', '')),
      format = coalesce(e.format, public.book_format(p_meta->>'binding')),
      publisher = coalesce(e.publisher, nullif(p_meta->>'publisher', '')),
      published_year = coalesce(e.published_year, (p_meta->>'published_year')::integer),
      edition_year = coalesce(e.edition_year, (p_meta->>'edition_year')::integer),
      page_count = coalesce(e.page_count, (p_meta->>'page_count')::integer),
      height_mm = coalesce(e.height_mm, (p_meta->>'height_mm')::numeric),
      thickness_mm = coalesce(e.thickness_mm, (p_meta->>'thickness_mm')::numeric),
      cover_url = coalesce(e.cover_url, v_cover)
    where e.id = v_edition
    returning e.work_id into v_work;
  else
    if v_title is null and v_isbn is null and v_ol_edition is null and v_google is null then
      raise exception 'A new catalog edition needs a title or an identifier.';
    end if;
    select x.work_id into v_work from public.external_ids x
    where x.source = 'openlibrary_work' and x.external_id = v_ol_work;
    if v_work is null then
      insert into public.works (title) values (v_title) returning id into v_work;
    end if;
    insert into public.editions (work_id, title, author, isbn13, asin, format, binding, publisher,
      published_year, edition_year, page_count, height_mm, thickness_mm, cover_url)
    values (v_work, v_title, coalesce(nullif(btrim(p_meta->>'author'), ''), ''), v_isbn,
      upper(nullif(p_meta->>'asin', '')), public.book_format(p_meta->>'binding'),
      nullif(p_meta->>'binding', ''), nullif(p_meta->>'publisher', ''),
      (p_meta->>'published_year')::integer, (p_meta->>'edition_year')::integer,
      (p_meta->>'page_count')::integer, (p_meta->>'height_mm')::numeric,
      (p_meta->>'thickness_mm')::numeric, v_cover)
    returning id into v_edition;
  end if;

  update public.works w set
    title = coalesce(w.title, v_title),
    original_published_year = coalesce(w.original_published_year, (p_meta->>'original_published_year')::integer),
    description = coalesce(w.description, nullif(p_meta->>'description', '')),
    series_name = coalesce(w.series_name, nullif(p_meta->>'series_name', '')),
    series_number = coalesce(w.series_number, (p_meta->>'series_number')::numeric),
    series_total = coalesce(w.series_total, (p_meta->>'series_total')::integer),
    series_total_source = coalesce(w.series_total_source, nullif(p_meta->>'series_total_source', '')),
    series_source_url = coalesce(w.series_source_url, nullif(p_meta->>'series_source_url', ''))
  where w.id = v_work;

  -- Record identifiers not already claimed by another row.
  insert into public.external_ids (source, external_id, edition_id)
  select s, v, v_edition from (values ('openlibrary_edition', v_ol_edition), ('googlebooks', v_google)) ids(s, v)
  where v is not null
  on conflict (source, external_id) do nothing;
  if v_ol_work is not null then
    insert into public.external_ids (source, external_id, work_id) values ('openlibrary_work', v_ol_work, v_work)
    on conflict (source, external_id) do nothing;
  end if;

  return v_edition;
end;
$$;

revoke all on function public.catalog_resolve_edition(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.catalog_resolve_edition(jsonb, jsonb) to service_role;
comment on function public.catalog_resolve_edition(jsonb, jsonb) is
  'Find or create a catalog edition from provider data. service_role only; see docs/CATALOG_SPLIT.md section 3.';

commit;
