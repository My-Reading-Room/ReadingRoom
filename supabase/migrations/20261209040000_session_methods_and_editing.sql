-- Time-only and percentage sessions, and editing a logged session
-- (slice 2b of Cy's PR #51: Batch 08 edit function, session progress methods).
--
-- time_only: minutes with no page data. percent: a starting and ending
-- percentage of this edition; pages are estimated from the edition's page
-- count at the time of the log and kept apart from measured pages. Neither
-- method moves a book's current page.
--
-- Cy's version tied percentage ranges to an "edition revision" stamp; here the
-- session's edition_id (from the catalog split) plays that role.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

alter table public.reading_sessions
  add column progress_start_percent numeric,
  add column progress_end_percent numeric,
  add column progress_edition_page_count integer,
  add column estimated_pages integer generated always as
    (round((progress_end_percent - progress_start_percent) * progress_edition_page_count / 100)::integer) stored;
comment on column public.reading_sessions.progress_edition_page_count is
  'For a percent session: the edition''s page count when it was logged, so later page-count changes don''t rewrite its estimate.';
comment on column public.reading_sessions.estimated_pages is
  'Estimated pages for a percent session. Counted toward progress, never toward measured reading speed.';

alter table public.reading_sessions drop constraint valid_reading_session_fields;
alter table public.reading_sessions add constraint valid_reading_session_fields check (
  activity_mode in ('reading', 'audiobook', 'read_listen')
  and case log_type
    when 'pages' then pages_read > 0 and audio_start_minute is null and audio_end_minute is null
    when 'audio_position' then activity_mode in ('audiobook', 'read_listen')
      and pages_read is null and audio_start_minute >= 0 and audio_end_minute > audio_start_minute
    when 'time_only' then pages_read is null and start_page is null and end_page is null
      and audio_start_minute is null and audio_end_minute is null
    when 'percent' then pages_read is null and start_page is null and end_page is null
      and audio_start_minute is null and audio_end_minute is null
    else false
  end
);
alter table public.reading_sessions add constraint valid_percent_progress check (
  case when log_type = 'percent' then
    progress_start_percent >= 0 and progress_end_percent <= 100
    and progress_end_percent > progress_start_percent
    and progress_start_percent = trunc(progress_start_percent, 2)
    and progress_end_percent = trunc(progress_end_percent, 2)
    and (progress_edition_page_count is null or progress_edition_page_count > 0)
  else progress_start_percent is null and progress_end_percent is null
    and progress_edition_page_count is null
  end
);
create index reading_sessions_percent_history on public.reading_sessions
  (user_book_id, read_number, edition_id, session_date, created_at, id) where log_type = 'percent';

-- Snapshot the edition's page count and keep percentage ranges in order:
-- within one book, reading pass and edition, later logs can't start before
-- earlier ones end. Runs after reading_session_validated (name order), so
-- edition_id is already the book's edition.
create function public.set_percent_progress_snapshot() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.log_type <> 'percent' then
    new.progress_edition_page_count := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.log_type = 'percent' and old.edition_id = new.edition_id then
    new.progress_edition_page_count := old.progress_edition_page_count;
  else
    select nullif(coalesce(b.page_count_override, e.page_count), 0) into new.progress_edition_page_count
      from public.user_books b join public.editions e on e.id = b.edition_id
      where b.id = new.user_book_id;
  end if;
  if exists (
    select 1 from public.reading_sessions s
    where s.user_book_id = new.user_book_id and s.read_number = new.read_number
      and s.edition_id = new.edition_id and s.log_type = 'percent' and s.id <> new.id
      and (
        ((s.session_date, s.created_at, s.id) < (new.session_date, new.created_at, new.id)
          and s.progress_end_percent > new.progress_start_percent)
        or ((s.session_date, s.created_at, s.id) > (new.session_date, new.created_at, new.id)
          and s.progress_start_percent < new.progress_end_percent)
      )
  ) then
    raise exception 'This range conflicts with another percentage log for this reading pass and edition.'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.set_percent_progress_snapshot() from public, anon, authenticated;
create trigger reading_sessions_percent_snapshot before insert or update on public.reading_sessions
  for each row execute function public.set_percent_progress_snapshot();

-- Saving: as before, plus percentages, and time-only/percent never move the page.
create or replace function public.save_reading_session(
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
  if v_log.log_type in ('time_only', 'percent') then
    -- No observed page: progress stays where it is; a TBR book starts.
    p_current_page := v_book.current_page;
    p_status := case when v_book.status = 'tbr' then 'reading' else v_book.status end;
    p_started_on := case when v_book.status = 'tbr' then coalesce(v_book.started_on, v_log.session_date)
                         else v_book.started_on end;
  end if;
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
    audio_end_minute, read_number, progress_start_percent, progress_end_percent
  ) values (
    v_reader, v_book.id, v_book.edition_id, v_log.session_date, v_log.duration_minutes,
    v_log.start_local_time, v_log.activity_mode, v_log.log_type, v_log.pages_read,
    v_log.start_page, v_log.end_page, v_log.audio_start_minute, v_log.audio_end_minute,
    coalesce(v_log.read_number, 1), v_log.progress_start_percent, v_log.progress_end_percent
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

-- Edit a logged session in place (same id and creation time). If it is a
-- page checkpoint, the change carries forward to later checkpoints, or the
-- page rewinds when it no longer records an ending page.
create function public.edit_reading_session(
  p_session_id uuid,
  p_expected_updated_at timestamptz,
  p_session jsonb,
  p_checkpoint_page integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_old public.reading_sessions%rowtype;
  v_edit public.reading_sessions%rowtype;
  v_checkpoint public.reading_progress_checkpoints%rowtype;
  v_note text := nullif(btrim(p_session ->> 'notes'), '');
  v_page integer := p_checkpoint_page;
  v_prev_source uuid;
begin
  if v_reader is null or pg_catalog.jsonb_typeof(p_session) <> 'object' then
    raise exception 'Invalid session update.' using errcode = '22023';
  end if;
  select b.* into v_book from public.user_books b
    join public.reading_sessions s on s.user_book_id = b.id
    where s.id = p_session_id and s.user_id = v_reader and b.user_id = v_reader
    for update of b;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;
  select s.* into v_old from public.reading_sessions s
    where s.id = p_session_id and s.user_id = v_reader and s.user_book_id = v_book.id for update;
  if not found then return null; end if;

  v_edit := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session - 'notes');
  if char_length(v_note) > 2000 then
    raise exception 'Session notes are limited to 2,000 characters.' using errcode = '22023';
  end if;
  if v_edit.log_type <> 'pages' or v_edit.end_page is null then
    v_page := null;
  elsif v_page is distinct from v_edit.end_page then
    raise exception 'Session ending page and checkpoint must match.' using errcode = '22023';
  end if;

  select c.* into v_checkpoint from public.reading_progress_checkpoints c
    where c.session_id = v_old.id and c.user_book_id = v_book.id;
  if v_checkpoint.session_id is not null then
    if v_edit.read_number <> v_old.read_number then
      raise exception 'A checkpointed session cannot move reading passes; use Read history.' using errcode = '22023';
    end if;
    if v_edit.session_date <> v_old.session_date and (
      exists (select 1 from public.reading_sessions s
        where s.id = v_checkpoint.previous_session_id
          and (s.session_date, s.created_at, s.id) > (v_edit.session_date, v_old.created_at, v_old.id))
      or exists (select 1 from public.reading_progress_checkpoints c
        join public.reading_sessions s on s.id = c.session_id
        where c.previous_session_id = v_old.id and c.user_book_id = v_book.id
          and (s.session_date, s.created_at, s.id) < (v_edit.session_date, v_old.created_at, v_old.id))
    ) then
      raise exception 'This date crosses another page checkpoint.' using errcode = '22023';
    end if;
    if v_page is not null and v_page < v_checkpoint.previous_page then
      raise exception 'Edited ending page precedes the previous saved checkpoint.' using errcode = '22023';
    end if;
    if v_page is not null and exists (
      select 1 from public.reading_progress_checkpoints c
      join public.reading_sessions s on s.id = c.session_id
      where c.user_book_id = v_book.id and c.previous_session_id = v_old.id
        and s.start_page is not null and s.start_page < v_page
    ) then
      raise exception 'Edited ending page overlaps the next logged session.' using errcode = '22023';
    end if;
  end if;

  update public.reading_sessions set
    session_date = v_edit.session_date,
    duration_minutes = v_edit.duration_minutes,
    start_local_time = v_edit.start_local_time,
    activity_mode = v_edit.activity_mode,
    log_type = v_edit.log_type,
    pages_read = v_edit.pages_read,
    start_page = v_edit.start_page,
    end_page = v_edit.end_page,
    audio_start_minute = v_edit.audio_start_minute,
    audio_end_minute = v_edit.audio_end_minute,
    read_number = v_edit.read_number,
    progress_start_percent = v_edit.progress_start_percent,
    progress_end_percent = v_edit.progress_end_percent
  where id = v_old.id and user_id = v_reader;

  if v_note is null then
    delete from public.reading_session_private_notes where session_id = v_old.id;
  else
    insert into public.reading_session_private_notes (session_id, user_id, note)
      values (v_old.id, v_reader, v_note)
      on conflict (session_id) do update set note = excluded.note;
  end if;

  if v_checkpoint.session_id is not null then
    v_prev_source := v_checkpoint.previous_session_id;
    -- Only a checkpoint in this same reading pass can stay a source.
    if v_prev_source is not null and not exists (
      select 1 from public.reading_progress_checkpoints c
      join public.reading_sessions s on s.id = c.session_id
      where c.session_id = v_prev_source and c.user_book_id = v_book.id
        and s.read_number = v_old.read_number
    ) then v_prev_source := null; end if;
    update public.reading_progress_checkpoints
      set previous_page = coalesce(v_page, v_checkpoint.previous_page),
          previous_session_id = case when v_page is null then v_prev_source else v_old.id end
      where user_book_id = v_book.id and previous_session_id = v_old.id;
    if v_book.progress_session_id = v_old.id then
      if v_page is null then
        v_book.current_page := v_checkpoint.previous_page;
        v_book.progress_session_id := v_prev_source;
      elsif v_page <> v_book.current_page then
        -- The book trigger treats a page change with an unchanged source as a
        -- hand edit; detach, then restore the source with the new page below.
        update public.user_books set progress_session_id = null where id = v_book.id and user_id = v_reader;
        v_book.current_page := v_page;
      end if;
    end if;
    if v_page is null then
      delete from public.reading_progress_checkpoints where session_id = v_old.id;
    end if;
  end if;

  -- Without a checkpoint the session has no trustworthy page provenance, so
  -- editing it never sets a new current page. This also bumps updated_at.
  update public.user_books
    set current_page = v_book.current_page, progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_book.id;
end;
$$;

revoke all on function public.edit_reading_session(uuid, timestamptz, jsonb, integer) from public, anon;
grant execute on function public.edit_reading_session(uuid, timestamptz, jsonb, integer)
  to authenticated, service_role;

commit;
