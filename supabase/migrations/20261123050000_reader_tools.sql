create table public.reader_tool_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('journal','goodreads','goal','plan','release','bracket','dashboard','queue')),
  entry_key text not null check (char_length(entry_key) between 1 and 180),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 40000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, entry_key)
);
alter table public.reader_tool_entries enable row level security;
revoke all on public.reader_tool_entries from public, anon, authenticated;
grant select, insert, update, delete on public.reader_tool_entries to authenticated;
create policy "Own reading tools" on public.reader_tool_entries for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Published journal entries for Full-shared viewers" on public.reader_tool_entries
for select to authenticated using (
  kind = 'journal' and payload->>'shared' = 'true' and public.can_view_full(user_id)
);
create index reader_tools_journal_book on public.reader_tool_entries (user_id, (payload->>'book')) where kind = 'journal';

create table public.book_reviews (
  book_id uuid primary key references public.user_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 8000),
  rating numeric check (rating between 0.25 and 5 and rating * 4 = trunc(rating * 4)),
  spoiler boolean not null default false,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.book_reviews enable row level security;
revoke all on public.book_reviews from public, anon, authenticated;
grant select, insert, update, delete on public.book_reviews to authenticated;
create policy "Read own and published Full-shared reviews" on public.book_reviews for select to authenticated
using (user_id = (select auth.uid()) or (published_at is not null and public.can_view_full(user_id)));
create policy "Create own review" on public.book_reviews for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid())
  )
);
create policy "Edit own review" on public.book_reviews for update to authenticated
using (user_id = (select auth.uid())) with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid())
  )
);
create policy "Delete own review" on public.book_reviews for delete to authenticated
using (user_id = (select auth.uid()));
create index book_reviews_feed on public.book_reviews (published_at desc) where published_at is not null;

-- Preserve existing book notes for owners and remove them from Full-share book reads.
create table public.book_private_notes (
  book_id uuid primary key references public.user_books(id) on delete cascade deferrable initially deferred,
  user_id uuid not null references auth.users(id) on delete cascade,
  note text not null
);
insert into public.book_private_notes (book_id,user_id,note)
  select id,user_id,notes from public.user_books where coalesce(notes,'') <> '';
update public.user_books set notes = '' where coalesce(notes,'') <> '';
alter table public.book_private_notes enable row level security;
revoke all on public.book_private_notes from public, anon, authenticated;
grant select on public.book_private_notes to authenticated;
create policy "Read own book notes" on public.book_private_notes for select to authenticated
using (user_id = (select auth.uid()));
create function public.store_book_private_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.notes,'') <> '' then
    if tg_op = 'INSERT' and exists (
      select 1 from public.user_books b where b.id = new.id and b.user_id <> new.user_id
    ) then
      raise exception 'You can only store notes for your own book.' using errcode = '42501';
    end if;
    insert into public.book_private_notes (book_id,user_id,note) values (new.id,new.user_id,new.notes)
      on conflict (book_id) do update set note = excluded.note
        where public.book_private_notes.user_id = excluded.user_id;
  elsif tg_op = 'UPDATE' then
    delete from public.book_private_notes where book_id = new.id and user_id = new.user_id;
  end if;
  new.notes := '';
  return new;
end;
$$;
revoke all on function public.store_book_private_note() from public,anon,authenticated;
create trigger user_books_private_note before insert or update of notes on public.user_books
  for each row execute function public.store_book_private_note();

-- Bring older session notes under the same owner-only rules as edited notes.
alter table public.reading_session_private_notes drop constraint reading_session_private_notes_note_check;
insert into public.reading_session_private_notes (session_id,note)
  select id,notes from public.reading_sessions where coalesce(notes,'') <> ''
  on conflict (session_id) do nothing;
update public.reading_sessions set notes = '' where coalesce(notes,'') <> '';
alter table public.reading_session_private_notes alter constraint reading_session_private_notes_session_id_fkey
  deferrable initially deferred;
create function public.store_session_private_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.notes,'') <> '' then
    if tg_op = 'INSERT' and exists (
      select 1 from public.reading_sessions s where s.id = new.id and s.user_id <> new.user_id
    ) then
      raise exception 'You can only store notes for your own session.' using errcode = '42501';
    end if;
    insert into public.reading_session_private_notes (session_id,note) values (new.id,left(new.notes,2000))
      on conflict (session_id) do update set note = excluded.note;
  end if;
  new.notes := '';
  return new;
end;
$$;
revoke all on function public.store_session_private_note() from public,anon,authenticated;
create trigger reading_sessions_private_note before insert or update of notes on public.reading_sessions
  for each row execute function public.store_session_private_note();
