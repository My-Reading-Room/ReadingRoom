-- Checkpoints record where current progress came from and what it replaced.
-- Old progress has no provenance and stays untouched until a new log moves it.
alter table public.user_books
  add column progress_session_id uuid references public.reading_sessions(id) on delete set null;

create table public.reading_progress_checkpoints (
  session_id uuid primary key references public.reading_sessions(id) on delete cascade,
  user_book_id uuid not null references public.user_books(id) on delete cascade,
  previous_page integer not null check (previous_page >= 0),
  previous_session_id uuid references public.reading_sessions(id) on delete set null
    check (previous_session_id is distinct from session_id)
);

create index reading_progress_checkpoints_previous_session
  on public.reading_progress_checkpoints(previous_session_id);

create index reading_progress_checkpoints_book
  on public.reading_progress_checkpoints(user_book_id);

create index user_books_progress_session
  on public.user_books(progress_session_id);

alter table public.reading_progress_checkpoints enable row level security;
revoke all on public.reading_progress_checkpoints from anon, authenticated;
grant select, insert, update on public.reading_progress_checkpoints to authenticated;

create policy "Manage own reading progress checkpoints"
  on public.reading_progress_checkpoints for all to authenticated
  using (exists (
    select 1 from public.user_books b
    where b.id = user_book_id and b.user_id = (select auth.uid())
  ))
  with check (
    exists (
      select 1 from public.reading_sessions s
      where s.id = session_id and s.user_book_id = reading_progress_checkpoints.user_book_id
        and s.user_id = (select auth.uid())
    )
    and (previous_session_id is null or exists (
      select 1 from public.reading_sessions s
      where s.id = previous_session_id
        and s.user_book_id = reading_progress_checkpoints.user_book_id
        and s.user_id = (select auth.uid())
    ))
  );

-- Book-detail edits and rereads can set progress independently of the log.
create function public.clear_reading_progress_source()
returns trigger
language plpgsql
set search_path = ''
as $$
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
    or new.isbn is distinct from old.isbn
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

create trigger user_books_clear_reading_progress_source
  before insert or update on public.user_books
  for each row execute function public.clear_reading_progress_source();

-- Commit the validated log plan and the corresponding book update together.
-- Lock the book first, matching the delete operation's lock order.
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
    audio_start_minute, audio_end_minute, read_number, notes
  ) values (
    v_reader, v_book.id, v_log.session_date, v_log.duration_minutes, v_log.start_local_time,
    v_log.activity_mode, v_log.log_type, v_log.pages_read, v_log.start_page, v_log.end_page,
    v_log.chapter_from, v_log.chapter_to, v_log.audio_start_minute, v_log.audio_end_minute,
    v_log.read_number, coalesce(v_log.notes, '')
  ) returning id into v_session_id;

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

-- Reconnect the saved checkpoints when an earlier log is removed. The current
-- page moves only when the deleted log is the explicit source of that page.
create function public.delete_reading_session(p_session_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_reader uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_checkpoint public.reading_progress_checkpoints%rowtype;
begin
  select b.* into v_book from public.user_books b
    join public.reading_sessions s on s.user_book_id = b.id
    where s.id = p_session_id and s.user_id = v_reader and b.user_id = v_reader
    for update of b;
  if not found then
    return null;
  end if;

  select c.* into v_checkpoint from public.reading_progress_checkpoints c
    where c.session_id = p_session_id and c.user_book_id = v_book.id;
  if found then
    update public.reading_progress_checkpoints
      set previous_page = v_checkpoint.previous_page,
          previous_session_id = v_checkpoint.previous_session_id
      where user_book_id = v_book.id and previous_session_id = p_session_id;

    if v_book.progress_session_id = p_session_id then
      v_book.current_page := v_checkpoint.previous_page;
      v_book.progress_session_id := v_checkpoint.previous_session_id;
    end if;
  end if;

  delete from public.reading_sessions
    where id = p_session_id and user_book_id = v_book.id and user_id = v_reader;
  if not found then
    return null;
  end if;
  -- Also bump updated_at when current progress doesn't change so a log plan
  -- made against the old session list cannot be committed.
  update public.user_books
    set current_page = v_book.current_page, progress_session_id = v_book.progress_session_id
    where id = v_book.id and user_id = v_reader;
  return v_book.id;
end;
$$;

revoke all on function public.save_reading_session(uuid, timestamptz, jsonb, integer, text, date)
  from public, anon;
revoke all on function public.delete_reading_session(uuid) from public, anon;
grant execute on function
  public.save_reading_session(uuid, timestamptz, jsonb, integer, text, date),
  public.delete_reading_session(uuid)
  to authenticated, service_role;
