-- Batch 08: authoritative reading-session mutations and checkpoint repair.
-- Run AFTER 20261202020000_mutual_friendships_private_profiles.sql.
-- No existing reading data is rewritten or guessed during migration.
-- Database functions below lock the owning book before session/checkpoint rows.

-- Save, finish, and offline-sync paths already validate ownership, acquire the
-- book lock, and use the invoker identity for their session inserts. Make that
-- existing narrow RPC a trusted writer before revoking raw table mutations.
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
  v_log public.reading_sessions%rowtype;
  v_session_id uuid;
  v_progress_session_id uuid;
begin
  select b.* into v_book from public.user_books b
    where b.id = p_book_id and b.user_id = v_reader for update;
  if not found then
    return null;
  end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;

  if pg_catalog.jsonb_typeof(p_session) <> 'object' then
    raise exception 'Invalid reading session.' using errcode = '22023';
  end if;
  v_log := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session);
  -- New measured page progress must equal the page saved on this session.
  -- Backdated page logs may leave current_page unchanged on purpose.
  if v_log.log_type = 'pages' and v_log.end_page is not null
      and p_current_page is distinct from v_book.current_page
      and p_current_page is distinct from v_log.end_page then
    raise exception 'The saved page must match this session ending page.' using errcode = '22023';
  end if;
  if v_log.log_type in ('audio_position', 'pages') and v_log.end_page is null
       and p_current_page is distinct from v_book.current_page then
    raise exception 'Sessions without a verified ending page cannot set current progress.'
      using errcode = '22023';
  end if;
  if v_log.log_type not in ('time_only', 'percent')
      and p_current_page is distinct from v_book.current_page and
      (p_current_page is null or p_current_page < 0 or
       (v_book.page_count is not null and p_current_page > v_book.page_count)) then
    raise exception 'The current page is outside this edition.' using errcode = '22023';
  end if;
  insert into public.reading_sessions (
    user_id, user_book_id, session_date, duration_minutes, start_local_time, activity_mode,
    log_type, pages_read, start_page, end_page, chapter_from, chapter_to,
    audio_start_minute, audio_end_minute, read_number, notes, progress_start_percent, progress_end_percent
  ) values (
    v_reader, v_book.id, v_log.session_date, v_log.duration_minutes, v_log.start_local_time,
    v_log.activity_mode, v_log.log_type, v_log.pages_read, v_log.start_page, v_log.end_page,
    v_log.chapter_from, v_log.chapter_to, v_log.audio_start_minute, v_log.audio_end_minute,
    v_log.read_number, coalesce(v_log.notes, ''), v_log.progress_start_percent, v_log.progress_end_percent
  ) returning id into v_session_id;

  if v_log.log_type in ('time_only', 'percent') then
    p_current_page := v_book.current_page;
    p_status := case when v_book.status = 'tbr' then 'reading' else v_book.status end;
    p_started_on := case when v_book.status = 'tbr' then coalesce(v_book.started_on, v_log.session_date)
                         else v_book.started_on end;
  end if;

  v_progress_session_id := v_book.progress_session_id;
  if p_current_page is distinct from v_book.current_page then
    insert into public.reading_progress_checkpoints (
      session_id, user_book_id, previous_page, previous_session_id
    ) values (
      v_session_id, v_book.id, v_book.current_page, v_book.progress_session_id
    );
    v_progress_session_id := v_session_id;
  end if;

  update public.user_books
    set current_page = p_current_page, status = p_status, started_on = p_started_on,
        progress_session_id = v_progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_session_id;
end;
$$;

-- Rewire provenance before deleting a session. Only rewind the live page when
-- the deleted checkpoint is the book's current, same-reading-pass source.
-- An explicit/manual page override (no source) must never be overwritten.
create or replace function public.delete_reading_session(p_session_id uuid)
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
  v_current_pass integer;
  v_safe_previous boolean;
begin
  if v_reader is null or p_session_id is null then return null; end if;
  select b.* into v_book from public.user_books b
    join public.reading_sessions s on s.user_book_id = b.id
    where s.id = p_session_id and s.user_id = v_reader and b.user_id = v_reader
    for update of b;
  if not found then return null; end if;

  select * into v_old from public.reading_sessions
    where id = p_session_id and user_book_id = v_book.id and user_id = v_reader
    for update;
  if not found then return null; end if;
  select * into v_checkpoint from public.reading_progress_checkpoints
    where session_id = v_old.id and user_book_id = v_book.id;

  -- A legacy/direct mutation might have left a pointer without provenance.
  -- Don't delete the only evidence and silently invent a replacement page.
  if v_book.progress_session_id = v_old.id and v_checkpoint.session_id is null then
    raise exception 'The saved page has no valid checkpoint. Correct the book page before deleting this session.'
      using errcode = '22023';
  end if;

  if v_checkpoint.session_id is not null then
    v_prev_source := v_checkpoint.previous_session_id;
    v_safe_previous := v_prev_source is null or exists (
      select 1 from public.reading_progress_checkpoints c
      join public.reading_sessions s on s.id = c.session_id
      where c.session_id = v_prev_source and c.user_book_id = v_book.id
        and s.user_book_id = v_book.id and s.read_number = v_old.read_number
    );
    if not v_safe_previous then v_prev_source := null; end if;

    update public.reading_progress_checkpoints
      set previous_page = v_checkpoint.previous_page,
          previous_session_id = v_prev_source
      where user_book_id = v_book.id and previous_session_id = v_old.id;

    if v_book.progress_session_id = v_old.id then
      -- The reading-history editor normally detaches source on a pass change.
      -- Guard older inconsistent rows instead of rewinding to an old reread.
      v_current_pass := coalesce((v_book.read_history -> -1 ->> 'number')::integer, 1);
      if v_old.read_number <> v_current_pass or not v_safe_previous then
        -- Keep the user's existing page as manual when provenance is ambiguous.
        v_book.progress_session_id := null;
      else
        v_book.current_page := v_checkpoint.previous_page;
        v_book.progress_session_id := v_prev_source;
      end if;
    end if;
  end if;

  -- Change the parent first: ON DELETE SET NULL on session foreign keys must
  -- never unexpectedly clear a source established during the same operation.
  update public.user_books
    set current_page = v_book.current_page,
        progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  delete from public.reading_sessions
    where id = v_old.id and user_book_id = v_book.id and user_id = v_reader;
  if not found then
    raise exception 'Session disappeared during deletion; refresh and retry.'
      using errcode = '40001';
  end if;
  return v_book.id;
end;
$$;

-- Reuse the existing validated edit schema (including percent-edition fields).
-- Changes to a sourced ending-page checkpoint propagate forward to dependent
-- snapshots, or rewind to the preceding checkpoint when progress is removed.
create or replace function public.edit_reading_session(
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
  v_page integer := p_checkpoint_page;
  v_mapped_end integer;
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
    where s.id = p_session_id and s.user_id = v_reader and s.user_book_id = v_book.id
    for update;
  if not found then return null; end if;

  v_edit := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session);
  if v_page is not null and v_page < 0 then
    raise exception 'Ending page must be nonnegative.' using errcode = '22023';
  end if;
  if v_edit.log_type in ('time_only', 'percent', 'audio_position') then
    v_page := null;
  elsif v_edit.log_type = 'pages' and v_edit.end_page is not null then
    if v_page is distinct from v_edit.end_page then
      raise exception 'Session ending page and checkpoint must match.' using errcode = '22023';
    end if;
  elsif v_edit.log_type = 'chapters' then
    select cb.end_page into v_mapped_end from public.chapter_boundaries cb
      where cb.user_book_id = v_book.id and cb.user_id = v_reader
        and cb.chapter_number = v_edit.chapter_to;
    if v_page is distinct from v_mapped_end then
      raise exception 'Chapter checkpoint must match the saved chapter boundary.' using errcode = '22023';
    end if;
  end if;

  select c.* into v_checkpoint from public.reading_progress_checkpoints c
    where c.session_id = v_old.id and c.user_book_id = v_book.id;
  if v_checkpoint.session_id is not null then
    if v_edit.log_type = 'chapters' and v_page is not null then
      v_page := greatest(v_checkpoint.previous_page, v_page);
    end if;
    if v_edit.read_number <> v_old.read_number then
      raise exception 'A checkpointed session cannot move reading passes; use Read history.'
        using errcode = '22023';
    end if;
    if v_edit.session_date <> v_old.session_date and (
      exists (select 1 from public.reading_sessions s
        where s.id = v_checkpoint.previous_session_id and
          (s.session_date, s.created_at, s.id) > (v_edit.session_date, v_old.created_at, v_old.id))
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
    chapter_from = v_edit.chapter_from,
    chapter_to = v_edit.chapter_to,
    audio_start_minute = v_edit.audio_start_minute,
    audio_end_minute = v_edit.audio_end_minute,
    read_number = v_edit.read_number,
    progress_start_percent = v_edit.progress_start_percent,
    progress_end_percent = v_edit.progress_end_percent,
    notes = ''
  where id = v_old.id and user_id = v_reader;

  if coalesce(v_edit.notes, '') = '' then
    delete from public.reading_session_private_notes where session_id = v_old.id;
  else
    insert into public.reading_session_private_notes (session_id, note)
      values (v_old.id, v_edit.notes)
      on conflict (session_id) do update set note = excluded.note;
  end if;

  if v_checkpoint.session_id is not null then
    v_prev_source := v_checkpoint.previous_session_id;
    -- Only a checkpoint in this same reading pass can remain a source.
    if v_prev_source is not null and not exists (
      select 1 from public.reading_progress_checkpoints c
      join public.reading_sessions s on s.id = c.session_id
      where c.session_id = v_prev_source and c.user_book_id = v_book.id
        and s.user_book_id = v_book.id and s.read_number = v_old.read_number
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
        -- The book's BEFORE UPDATE trigger identifies changing a sourced page
        -- without changing its source as a *manual* edit. Detach first, then
        -- restore the source in this same transaction after writing the page.
        update public.user_books set progress_session_id = null
          where id = v_book.id and user_id = v_reader;
        v_book.current_page := v_page;
      end if;
    end if;
    if v_page is null then
      delete from public.reading_progress_checkpoints where session_id = v_old.id;
    end if;
  end if;

  -- A historical session WITHOUT a checkpoint has no trustworthy saved-page
  -- provenance. Do not guess a new active page when editing it.
  update public.user_books
    set current_page = v_book.current_page,
        progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_book.id;
end;
$$;

-- The former Read history UI updated the book and then assigned session passes
-- via independent PostgREST requests. This RPC does both atomically and
-- detaches current-page provenance when reassignment invalidates its pass.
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
  v_id uuid;
  v_from integer;
  v_to integer;
  v_count integer := 0;
begin
  if v_reader is null or pg_catalog.jsonb_typeof(p_updates) <> 'object'
     or pg_catalog.jsonb_typeof(p_moves) <> 'array'
     or pg_catalog.jsonb_array_length(p_moves) > 2000
     or (p_updates - 'status' - 'started_on' - 'finished_on' - 'read_history') <> '{}'::jsonb
  then
    raise exception 'Invalid reading history update.' using errcode = '22023';
  end if;

  select * into v_book from public.user_books
    where id = p_book_id and user_id = v_reader for update;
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
         or (v_entry ->> 'status') not in ('reading','finished','dnf') then
        raise exception 'Invalid reading-pass numbering or status.' using errcode = '22023';
      end if;
    end loop;
    if (v_changed.read_history -> -1 ->> 'status') is distinct from v_changed.status then
      raise exception 'Book status must match the latest reading pass.' using errcode = '22023';
    end if;
  end if;
  v_pass_count := greatest(1, coalesce(pg_catalog.jsonb_array_length(v_changed.read_history), 0));

  -- Preserving current_page but removing provenance is safer than letting a
  -- reassigned old checkpoint rewind a later reread. The saved value becomes
  -- an explicit manual starting point until the next tracked page session.
  if p_updates <> '{}'::jsonb or pg_catalog.jsonb_array_length(p_moves) > 0 then
    update public.user_books set
      read_history = v_changed.read_history,
      status = v_changed.status,
      started_on = v_changed.started_on,
      finished_on = v_changed.finished_on,
      progress_session_id = case when pg_catalog.jsonb_array_length(p_moves) > 0
        then null else v_book.progress_session_id end
    where id = v_book.id and user_id = v_reader;
  end if;

  for v_item in select * from pg_catalog.jsonb_array_elements(p_moves) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
       or (v_item - 'session_id' - 'from' - 'to') <> '{}'::jsonb
       or pg_catalog.jsonb_typeof(v_item -> 'session_id') <> 'string'
       or pg_catalog.jsonb_typeof(v_item -> 'from') <> 'number'
       or pg_catalog.jsonb_typeof(v_item -> 'to') <> 'number' then
      raise exception 'Invalid reading-session reassignment.' using errcode = '22023';
    end if;
    v_id := (v_item ->> 'session_id')::uuid;
    v_from := (v_item ->> 'from')::integer;
    v_to := (v_item ->> 'to')::integer;
    if v_to < 1 or v_to > v_pass_count or v_from < 1 then
      raise exception 'Reassignment refers to an unavailable reading pass.' using errcode = '22023';
    end if;
    update public.reading_sessions
      set read_number = v_to
      where id = v_id and user_book_id = v_book.id and user_id = v_reader
        and read_number = v_from;
    if not found then
      raise exception 'A session assignment changed. Refresh and retry.' using errcode = '40001';
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Grant execute only for the audited, authenticated, owner-checked entry points.
revoke all on function public.save_read_history_atomic(uuid,timestamptz,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.save_read_history_atomic(uuid,timestamptz,jsonb,jsonb)
  to authenticated;
revoke all on function public.save_reading_session(uuid,timestamptz,jsonb,integer,text,date)
  from public, anon;
revoke all on function public.edit_reading_session(uuid,timestamptz,jsonb,integer)
  from public, anon;
revoke all on function public.delete_reading_session(uuid) from public, anon;
grant execute on function public.save_reading_session(uuid,timestamptz,jsonb,integer,text,date),
  public.edit_reading_session(uuid,timestamptz,jsonb,integer),
  public.delete_reading_session(uuid) to authenticated;

-- Eliminate the raw mutation route that previously bypassed checkpoint repair.
-- Existing SELECT/RLS privileges and service_role maintenance access remain.
-- The owner-checked SECURITY DEFINER RPCs above retain write functionality.
revoke insert, update, delete on public.reading_sessions from authenticated;
revoke insert, update, delete on public.reading_progress_checkpoints from authenticated;
revoke insert, update, delete on public.reading_session_private_notes from authenticated;
