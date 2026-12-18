-- Reading-session integrity and private notes (slice 2a of Cy's PR #51:
-- Batch 08 checkpoints and session functions, reader-tools note privacy).
--
-- 1. Notes are owner-only. Friends can read a friend's user_books and
--    reading_sessions rows, so notes kept there were readable by friends
--    through the API even though the app never showed them. They move to
--    tables only the owner can read. (Production, 2026-12-09: 56 books with
--    notes, no session notes.)
-- 2. Progress checkpoints record which session set a book's current page and
--    what it replaced, so deleting a session puts the page back correctly.
-- 3. Sessions change only through functions that lock the book first and keep
--    checkpoints consistent; direct inserts, updates and deletes are revoked.
--
-- No reading data is rewritten or guessed. Session editing and the time-only
-- and percentage methods follow in slice 2b.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

lock table public.user_books, public.reading_sessions in share row exclusive mode;

-- ---------------------------------------------------------------------------
-- 1. Owner-only notes
-- ---------------------------------------------------------------------------

create table public.book_private_notes (
  book_id uuid primary key references public.user_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  note text not null check (char_length(note) between 1 and 20000)
);
alter table public.book_private_notes enable row level security;
revoke all on public.book_private_notes from public, anon, authenticated;
grant select, insert, update, delete on public.book_private_notes to authenticated;
grant all on public.book_private_notes to service_role;
create policy "Owner manages book notes" on public.book_private_notes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid())
  ));

insert into public.book_private_notes (book_id, user_id, note)
select id, user_id, notes from public.user_books where coalesce(btrim(notes), '') <> '';

create table public.reading_session_private_notes (
  session_id uuid primary key references public.reading_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  note text not null check (char_length(note) between 1 and 2000)
);
alter table public.reading_session_private_notes enable row level security;
revoke all on public.reading_session_private_notes from public, anon, authenticated;
-- Written only by the session functions below.
grant select on public.reading_session_private_notes to authenticated;
grant all on public.reading_session_private_notes to service_role;
create policy "Owner reads session notes" on public.reading_session_private_notes
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.reading_session_private_notes (session_id, user_id, note)
select id, user_id, left(notes, 2000) from public.reading_sessions where coalesce(btrim(notes), '') <> '';

-- The view reads the owner's note; anyone else's join finds nothing (RLS).
create or replace view public.library_books with (security_invoker = true) as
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
  b.shelf_order, coalesce(n.note, '') as notes, b.created_at, b.updated_at, b.tbr_added_on,
  b.read_history, b.goodreads_added_on
from public.user_books b
join public.editions e on e.id = b.edition_id
join public.works w on w.id = e.work_id
left join public.book_private_notes n on n.book_id = b.id;

alter table public.user_books drop column notes;
alter table public.reading_sessions drop column notes;

-- ---------------------------------------------------------------------------
-- 2. Progress checkpoints
-- ---------------------------------------------------------------------------

alter table public.user_books
  add column progress_session_id uuid references public.reading_sessions(id) on delete set null;
comment on column public.user_books.progress_session_id is
  'The session whose checkpoint set current_page; NULL when the page was set by hand or predates checkpoints.';
create index user_books_progress_session on public.user_books (progress_session_id);

create table public.reading_progress_checkpoints (
  session_id uuid primary key references public.reading_sessions(id) on delete cascade,
  user_book_id uuid not null references public.user_books(id) on delete cascade,
  previous_page integer not null check (previous_page >= 0),
  previous_session_id uuid references public.reading_sessions(id) on delete set null
    check (previous_session_id is distinct from session_id)
);
comment on table public.reading_progress_checkpoints is
  'Which page (and source session) a session''s progress replaced. Written only by the session functions.';
create index reading_progress_checkpoints_book on public.reading_progress_checkpoints (user_book_id);
create index reading_progress_checkpoints_previous on public.reading_progress_checkpoints (previous_session_id);
alter table public.reading_progress_checkpoints enable row level security;
revoke all on public.reading_progress_checkpoints from public, anon, authenticated;
grant select on public.reading_progress_checkpoints to authenticated;
grant all on public.reading_progress_checkpoints to service_role;
create policy "Owner reads checkpoints" on public.reading_progress_checkpoints for select to authenticated
  using (exists (select 1 from public.user_books b where b.id = user_book_id and b.user_id = (select auth.uid())));

-- A page set by hand (book edit, reread, edition change) has no session source.
create function public.clear_reading_progress_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.progress_session_id is not null then
      raise exception 'New books have no reading progress checkpoint.';
    end if;
    return new;
  end if;
  if new.progress_session_id is not distinct from old.progress_session_id and (
    new.current_page is distinct from old.current_page
    or new.status is distinct from old.status
    or new.edition_id is distinct from old.edition_id
    or coalesce(new.read_history -> -1 -> 'number', '1'::jsonb)
       is distinct from coalesce(old.read_history -> -1 -> 'number', '1'::jsonb)
  ) then
    new.progress_session_id := null;
  end if;
  if new.progress_session_id is not null
    and new.progress_session_id is distinct from old.progress_session_id
    and not exists (
      select 1 from public.reading_progress_checkpoints c
      where c.session_id = new.progress_session_id and c.user_book_id = new.id
    ) then
    raise exception 'Progress must come from a checkpoint for this book.';
  end if;
  return new;
end;
$$;
revoke all on function public.clear_reading_progress_source() from public, anon, authenticated;
create trigger user_books_clear_reading_progress_source before insert or update on public.user_books
  for each row execute function public.clear_reading_progress_source();

-- ---------------------------------------------------------------------------
-- 3. Session functions (the only way to change sessions)
-- ---------------------------------------------------------------------------

-- Save a validated log and its book progress together. The book row is locked
-- first (the same order as every function here) and must be unchanged since
-- the app planned the log, so two tabs can't interleave.
create function public.save_reading_session(
  p_book_id uuid,
  p_expected_updated_at timestamptz,
  p_session jsonb,
  p_current_page integer,
  p_status text,
  p_started_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_pages integer;
  v_log public.reading_sessions%rowtype;
  v_note text := nullif(btrim(p_session ->> 'notes'), '');
  v_session_id uuid;
  v_progress_session_id uuid;
begin
  if v_reader is null or pg_catalog.jsonb_typeof(p_session) <> 'object' then
    raise exception 'Invalid reading session.' using errcode = '22023';
  end if;
  select b.* into v_book from public.user_books b
    where b.id = p_book_id and b.user_id = v_reader for update;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;
  select coalesce(v_book.page_count_override, e.page_count) into v_pages
    from public.editions e where e.id = v_book.edition_id;

  v_log := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session - 'notes');
  -- New measured progress must be this session's ending page; a backdated
  -- log may leave the current page as it is.
  if p_current_page is distinct from v_book.current_page then
    if v_log.log_type <> 'pages' or v_log.end_page is null then
      raise exception 'Sessions without a verified ending page cannot set current progress.' using errcode = '22023';
    end if;
    if p_current_page is distinct from v_log.end_page then
      raise exception 'The saved page must match this session ending page.' using errcode = '22023';
    end if;
    if p_current_page < 0 or (v_pages is not null and p_current_page > v_pages) then
      raise exception 'The current page is outside this edition.' using errcode = '22023';
    end if;
  end if;
  if char_length(v_note) > 2000 then
    raise exception 'Session notes are limited to 2,000 characters.' using errcode = '22023';
  end if;

  insert into public.reading_sessions (
    user_id, user_book_id, edition_id, session_date, duration_minutes, start_local_time,
    activity_mode, log_type, pages_read, start_page, end_page, audio_start_minute,
    audio_end_minute, read_number
  ) values (
    v_reader, v_book.id, v_book.edition_id, v_log.session_date, v_log.duration_minutes,
    v_log.start_local_time, v_log.activity_mode, v_log.log_type, v_log.pages_read,
    v_log.start_page, v_log.end_page, v_log.audio_start_minute, v_log.audio_end_minute,
    coalesce(v_log.read_number, 1)
  ) returning id into v_session_id;
  if v_note is not null then
    insert into public.reading_session_private_notes (session_id, user_id, note)
      values (v_session_id, v_reader, v_note);
  end if;

  v_progress_session_id := v_book.progress_session_id;
  if p_current_page is distinct from v_book.current_page then
    insert into public.reading_progress_checkpoints (session_id, user_book_id, previous_page, previous_session_id)
      values (v_session_id, v_book.id, v_book.current_page, v_book.progress_session_id);
    v_progress_session_id := v_session_id;
  end if;
  update public.user_books
    set current_page = p_current_page, status = p_status, started_on = p_started_on,
        progress_session_id = v_progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_session_id;
end;
$$;

-- Delete a session and repair checkpoints. The live page rewinds only when the
-- deleted session is its source in the same reading pass; a page set by hand
-- is never overwritten.
create function public.delete_reading_session(p_session_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_old public.reading_sessions%rowtype;
  v_checkpoint public.reading_progress_checkpoints%rowtype;
  v_prev_source uuid;
  v_safe_previous boolean;
begin
  if v_reader is null or p_session_id is null then return null; end if;
  select b.* into v_book from public.user_books b
    join public.reading_sessions s on s.user_book_id = b.id
    where s.id = p_session_id and s.user_id = v_reader and b.user_id = v_reader
    for update of b;
  if not found then return null; end if;
  select * into v_old from public.reading_sessions
    where id = p_session_id and user_book_id = v_book.id and user_id = v_reader for update;
  if not found then return null; end if;
  select * into v_checkpoint from public.reading_progress_checkpoints
    where session_id = v_old.id and user_book_id = v_book.id;

  if v_checkpoint.session_id is not null then
    v_prev_source := v_checkpoint.previous_session_id;
    v_safe_previous := v_prev_source is null or exists (
      select 1 from public.reading_progress_checkpoints c
      join public.reading_sessions s on s.id = c.session_id
      where c.session_id = v_prev_source and c.user_book_id = v_book.id
        and s.read_number = v_old.read_number
    );
    if not v_safe_previous then v_prev_source := null; end if;
    update public.reading_progress_checkpoints
      set previous_page = v_checkpoint.previous_page, previous_session_id = v_prev_source
      where user_book_id = v_book.id and previous_session_id = v_old.id;
    if v_book.progress_session_id = v_old.id then
      if v_old.read_number <> coalesce((v_book.read_history -> -1 ->> 'number')::integer, 1)
         or not v_safe_previous then
        -- Ambiguous provenance: keep the reader's page, as if set by hand.
        v_book.progress_session_id := null;
      else
        v_book.current_page := v_checkpoint.previous_page;
        v_book.progress_session_id := v_prev_source;
      end if;
    end if;
  end if;

  -- Update the book first, so ON DELETE SET NULL can't clear a source set here.
  -- This also changes updated_at, so plans made against the old sessions fail.
  update public.user_books
    set current_page = v_book.current_page, progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  delete from public.reading_sessions where id = v_old.id and user_id = v_reader;
  return v_book.id;
end;
$$;

-- Save edited read-throughs and move sessions between them in one step.
-- Moving sessions detaches the page source: an old checkpoint must not
-- rewind a later reread.
create function public.save_read_history_atomic(
  p_book_id uuid,
  p_expected_updated_at timestamptz,
  p_updates jsonb,
  p_moves jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_changed public.user_books%rowtype;
  v_pass_count integer;
  v_item jsonb;
  v_entry jsonb;
  v_index integer := 0;
  v_count integer := 0;
begin
  if v_reader is null or pg_catalog.jsonb_typeof(p_updates) <> 'object'
     or pg_catalog.jsonb_typeof(p_moves) <> 'array'
     or pg_catalog.jsonb_array_length(p_moves) > 2000
     or (p_updates - 'status' - 'started_on' - 'finished_on' - 'read_history') <> '{}'::jsonb then
    raise exception 'Invalid reading history update.' using errcode = '22023';
  end if;
  select * into v_book from public.user_books where id = p_book_id and user_id = v_reader for update;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;

  v_changed := pg_catalog.jsonb_populate_record(v_book, p_updates);
  if p_updates ? 'read_history' then
    if pg_catalog.jsonb_typeof(v_changed.read_history) <> 'array'
       or pg_catalog.jsonb_array_length(v_changed.read_history) not between 1 and 500 then
      raise exception 'Reading history must contain 1-500 passes.' using errcode = '22023';
    end if;
    for v_entry in select * from pg_catalog.jsonb_array_elements(v_changed.read_history) loop
      v_index := v_index + 1;
      if (v_entry ->> 'number') is distinct from v_index::text
         or (v_entry ->> 'status') not in ('reading', 'finished', 'dnf') then
        raise exception 'Invalid reading-pass numbering or status.' using errcode = '22023';
      end if;
    end loop;
    if (v_changed.read_history -> -1 ->> 'status') is distinct from v_changed.status then
      raise exception 'Book status must match the latest reading pass.' using errcode = '22023';
    end if;
  end if;
  v_pass_count := greatest(1, coalesce(pg_catalog.jsonb_array_length(v_changed.read_history), 0));

  if p_updates <> '{}'::jsonb or pg_catalog.jsonb_array_length(p_moves) > 0 then
    update public.user_books set
      read_history = v_changed.read_history, status = v_changed.status,
      started_on = v_changed.started_on, finished_on = v_changed.finished_on,
      progress_session_id = case when pg_catalog.jsonb_array_length(p_moves) > 0
        then null else v_book.progress_session_id end
    where id = v_book.id and user_id = v_reader;
  end if;

  for v_item in select * from pg_catalog.jsonb_array_elements(p_moves) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
       or (v_item - 'session_id' - 'from' - 'to') <> '{}'::jsonb
       or pg_catalog.jsonb_typeof(v_item -> 'session_id') <> 'string'
       or pg_catalog.jsonb_typeof(v_item -> 'from') <> 'number'
       or pg_catalog.jsonb_typeof(v_item -> 'to') <> 'number'
       or (v_item ->> 'to')::integer not between 1 and v_pass_count
       or (v_item ->> 'from')::integer < 1 then
      raise exception 'Invalid reading-session reassignment.' using errcode = '22023';
    end if;
    update public.reading_sessions set read_number = (v_item ->> 'to')::integer
      where id = (v_item ->> 'session_id')::uuid and user_book_id = v_book.id
        and user_id = v_reader and read_number = (v_item ->> 'from')::integer;
    if not found then
      raise exception 'A session assignment changed. Refresh and retry.' using errcode = '40001';
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function
  public.save_reading_session(uuid, timestamptz, jsonb, integer, text, date),
  public.delete_reading_session(uuid),
  public.save_read_history_atomic(uuid, timestamptz, jsonb, jsonb)
  from public, anon;
grant execute on function
  public.save_reading_session(uuid, timestamptz, jsonb, integer, text, date),
  public.delete_reading_session(uuid),
  public.save_read_history_atomic(uuid, timestamptz, jsonb, jsonb)
  to authenticated, service_role;

-- No other way in: the functions above are the only writers of sessions.
drop policy "Add own sessions" on public.reading_sessions;
drop policy "Edit own sessions" on public.reading_sessions;
drop policy "Delete own sessions" on public.reading_sessions;
revoke insert, update, delete on public.reading_sessions from authenticated;

commit;
