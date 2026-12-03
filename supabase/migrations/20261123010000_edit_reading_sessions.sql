-- Keep notes added in the session editor private even when reading activity is shared.
create table public.reading_session_private_notes (
  session_id uuid primary key references public.reading_sessions(id) on delete cascade,
  note text not null check (char_length(note) <= 2000)
);

alter table public.reading_session_private_notes enable row level security;
revoke all on public.reading_session_private_notes from anon, authenticated;
grant select, insert, update, delete on public.reading_session_private_notes to authenticated;

create policy "Manage own private session notes"
  on public.reading_session_private_notes for all to authenticated
  using (exists (
    select 1 from public.reading_sessions s
    where s.id = session_id and s.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.reading_sessions s
    where s.id = session_id and s.user_id = (select auth.uid())
  ));

grant delete on public.reading_progress_checkpoints to authenticated;

-- Preserve the session ID and its creation time, and update any checkpoint
-- links and private notes in the same transaction as the edit.
create function public.edit_reading_session(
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

revoke all on function public.edit_reading_session(uuid, timestamptz, jsonb, integer) from public, anon;
grant execute on function public.edit_reading_session(uuid, timestamptz, jsonb, integer)
  to authenticated, service_role;
