-- Length and range limits on the original tables' columns (#9). Every table
-- added since #19 already has them; these are the columns that predate it, so
-- a direct API call could store values of any size. Each limit matches the
-- shared catalog's column (works/editions) or the app's own validation
-- (src/lib/book-edits.ts, src/lib/book-add.ts, library/import/actions.ts).
--
-- On 2027-01-01 no row on Dev or Prod broke any of these limits.

begin;

-- A book's genres: at most 20, each 1–60 characters (the app's limits).
create function public.valid_genres(p_genres text[]) returns boolean
language sql immutable set search_path = '' as $$
  select pg_catalog.cardinality(p_genres) <= 20
    and not exists (
      select 1 from pg_catalog.unnest(p_genres) g
      where g is null or pg_catalog.char_length(g) not between 1 and 60
    )
$$;

alter table public.user_books
  add constraint user_books_title_override_length
    check (char_length(title_override) between 1 and 500),
  add constraint user_books_author_override_length
    check (char_length(author_override) <= 300),
  add constraint user_books_description_override_length
    check (char_length(description_override) <= 20000),
  add constraint user_books_publisher_override_length
    check (char_length(publisher_override) <= 300),
  add constraint user_books_binding_override_length
    check (char_length(binding_override) <= 80),
  add constraint user_books_series_name_override_length
    check (char_length(series_name_override) <= 200),
  add constraint user_books_series_number_override_range
    check (series_number_override >= 0),
  add constraint user_books_series_source_url_override_https
    check (char_length(series_source_url_override) <= 2048 and series_source_url_override ~ '^https://'),
  -- Any https host is allowed here; only allow-listed hosts are ever rendered (src/lib/cover-hosts.ts).
  add constraint user_books_cover_url_override_https
    check (char_length(cover_url_override) <= 2048 and cover_url_override ~ '^https://'),
  add constraint user_books_asin_override_format
    check (asin_override ~ '^[A-Z0-9]{10}$'),
  add constraint user_books_year_overrides_range check (
    published_year_override between 1 and 2100
    and edition_year_override between 1 and 2100
    and original_published_year_override between 1 and 2100
  ),
  add constraint user_books_genres_valid check (public.valid_genres(genres));

alter table public.profiles
  add constraint profiles_display_name_length check (char_length(btrim(display_name)) between 1 and 80);

alter table public.reading_sessions
  add constraint reading_sessions_estimated_pages_range check (estimated_pages >= 0);

-- New readers: a display name sent with a direct sign-up call is clipped to
-- the limit instead of failing the sign-up, and an account with no email
-- local part still gets 'Reader'.
create or replace function public.on_new_reader()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, btrim(left(coalesce(
    nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(btrim(split_part(new.email, '@', 1)), ''),
    'Reader'
  ), 80)))
  on conflict (id) do nothing;
  return new;
end;
$$;

commit;
