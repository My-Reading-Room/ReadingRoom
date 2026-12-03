-- Preserve exact page data while adding two methods without observed pages.
alter table public.user_books
  add column progress_edition_revision uuid not null default gen_random_uuid();

create function public.set_progress_edition_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if row(new.edition_key, new.isbn, new.page_count)
       is distinct from row(old.edition_key, old.isbn, old.page_count) then
    new.progress_edition_revision := gen_random_uuid();
  else
    new.progress_edition_revision := old.progress_edition_revision;
  end if;
  return new;
end;
$$;

create trigger user_books_progress_edition_revision before update on public.user_books
  for each row execute function public.set_progress_edition_revision();
revoke all on function public.set_progress_edition_revision() from public, anon, authenticated;

alter table public.reading_sessions
  add column progress_start_percent numeric,
  add column progress_end_percent numeric,
  add column progress_edition_revision uuid,
  add column progress_edition_page_count integer,
  add column estimated_pages integer generated always as
    (round((progress_end_percent - progress_start_percent) * progress_edition_page_count / 100)::integer) stored,
  drop constraint valid_reading_session_fields,
  add constraint valid_reading_session_fields check (
    activity_mode in ('reading', 'audiobook', 'read_listen') and
    case log_type
      when 'pages' then pages_read > 0 and chapter_from is null and chapter_to is null
        and audio_start_minute is null and audio_end_minute is null
      when 'chapters' then chapter_from > 0 and chapter_to >= chapter_from and pages_read > 0
        and audio_start_minute is null and audio_end_minute is null
      when 'audio_position' then activity_mode in ('audiobook', 'read_listen')
        and pages_read is null and chapter_from is null and chapter_to is null
        and audio_start_minute >= 0 and audio_end_minute > audio_start_minute
      else log_type in ('time_only', 'percent') and pages_read is null
        and start_page is null and end_page is null and chapter_from is null and chapter_to is null
        and audio_start_minute is null and audio_end_minute is null
    end
  ),
  add constraint valid_percent_progress check (
    case when log_type = 'percent' then progress_start_percent is not null
      and progress_end_percent is not null and progress_start_percent >= 0
      and progress_end_percent <= 100 and progress_end_percent > progress_start_percent
      and progress_start_percent = trunc(progress_start_percent, 2)
      and progress_end_percent = trunc(progress_end_percent, 2)
      and progress_edition_revision is not null
      and (progress_edition_page_count is null or progress_edition_page_count > 0)
    else progress_start_percent is null and progress_end_percent is null
      and progress_edition_revision is null and progress_edition_page_count is null end
  );

create index reading_sessions_percent_history on public.reading_sessions
  (user_book_id, read_number, progress_edition_revision, session_date, created_at, id)
  where log_type = 'percent';

create function public.set_percent_progress_snapshot() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_book public.user_books%rowtype;
begin
  if new.log_type <> 'percent' then
    new.progress_edition_revision := null;
    new.progress_edition_page_count := null;
    return new;
  end if;

  select b.* into v_book from public.user_books b
    where b.id = new.user_book_id and b.user_id = new.user_id for update;
  if not found then
    raise exception 'Choose one of your own books.' using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' and old.log_type = 'percent' and old.user_book_id = new.user_book_id then
    new.progress_edition_revision := old.progress_edition_revision;
    new.progress_edition_page_count := old.progress_edition_page_count;
  else
    new.progress_edition_revision := v_book.progress_edition_revision;
    new.progress_edition_page_count := case when v_book.page_count > 0 then v_book.page_count end;
  end if;

  if exists (
    select 1 from public.reading_sessions s
    where s.user_book_id = new.user_book_id and s.read_number = new.read_number
      and s.log_type = 'percent' and s.progress_edition_revision = new.progress_edition_revision
      and s.id <> new.id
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

create trigger reading_sessions_percent_snapshot before insert or update on public.reading_sessions
  for each row execute function public.set_percent_progress_snapshot();
revoke all on function public.set_percent_progress_snapshot() from public, anon, authenticated;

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

  v_log := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session);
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

create or replace function public.edit_reading_session(
  p_session_id uuid,
  p_expected_updated_at timestamptz,
  p_session jsonb,
  p_checkpoint_page integer
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_old public.reading_sessions%rowtype;
  v_edit public.reading_sessions%rowtype;
  v_checkpoint public.reading_progress_checkpoints%rowtype;
  v_page integer := p_checkpoint_page;
begin
  select b.* into v_book from public.user_books b
    join public.reading_sessions s on s.user_book_id = b.id
    where s.id = p_session_id and s.user_id = v_reader and b.user_id = v_reader
    for update of b;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;

  select s.* into v_old from public.reading_sessions s
    where s.id = p_session_id and s.user_id = v_reader for update;
  if not found then return null; end if;

  v_edit := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session);
  if v_edit.log_type in ('time_only', 'percent') then v_page := null; end if;
  select c.* into v_checkpoint from public.reading_progress_checkpoints c
    where c.session_id = v_old.id and c.user_book_id = v_book.id;
  if found then
    if v_edit.read_number <> v_old.read_number then
      raise exception 'This session supplies a page checkpoint. Keep it on the same reading pass.' using errcode = '22023';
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
      raise exception 'This date would move the session across another page checkpoint. Choose a date within that range.' using errcode = '22023';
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
    insert into public.reading_session_private_notes (session_id, note) values (v_old.id, v_edit.notes)
      on conflict (session_id) do update set note = excluded.note;
  end if;

  if v_checkpoint.session_id is not null then
    if v_edit.log_type = 'chapters' and v_page is not null then
      v_page := greatest(v_checkpoint.previous_page, v_page);
    end if;
    update public.reading_progress_checkpoints
      set previous_page = coalesce(v_page, v_checkpoint.previous_page),
          previous_session_id = case when v_page is null then v_checkpoint.previous_session_id else v_old.id end
      where user_book_id = v_book.id and previous_session_id = v_old.id;
    if v_book.progress_session_id = v_old.id then
      if v_page is not null and v_page <> v_book.current_page then
        -- The normal book-edit trigger treats a page change with an unchanged
        -- source as manual. Detach briefly, then restore the updated source.
        update public.user_books set progress_session_id = null where id = v_book.id;
      end if;
      v_book.current_page := coalesce(v_page, v_checkpoint.previous_page);
      if v_page is null then v_book.progress_session_id := v_checkpoint.previous_session_id; end if;
    end if;
    if v_page is null then
      delete from public.reading_progress_checkpoints where session_id = v_old.id;
    end if;
  end if;

  update public.user_books
    set current_page = v_book.current_page, progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_book.id;
end;
$$;
