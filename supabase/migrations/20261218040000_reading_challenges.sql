-- Reading challenges (Cy's PR #51 competitions, cut down): one friend against
-- another, started as soon as it's made. Two kinds:
--   books_per_year  first to finish `target` books in `year` (the yearly
--                   goal's count: a book finished that year counts once)
--   same_book       first to finish the same work, each in their own copy
-- Progress isn't stored. The app works it out from both readers' books,
-- which friends can already read (can_view_full), so nothing new is shared.
-- Neither reader's library is changed: if you don't have the book, you add it.
-- Either reader can end a challenge; it stays as history.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

create table public.reading_challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  opponent_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('books_per_year', 'same_book')),
  year integer check (year between 2000 and 2100),
  target integer check (target between 1 and 500),
  work_id uuid references public.works(id) on delete cascade,
  -- What the creator's copy was called, so the opponent sees the book even
  -- before they have it (they can't read the catalog row until then).
  book_title text check (pg_catalog.char_length(book_title) <= 500),
  book_author text check (pg_catalog.char_length(book_author) <= 500),
  -- The creator's local date when it was made: a same-book finish counts from here.
  start_date date not null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references auth.users(id) on delete set null,
  check (creator_id <> opponent_id),
  check (
    (kind = 'books_per_year' and year is not null and target is not null
       and work_id is null and book_title is null and book_author is null)
    or (kind = 'same_book' and work_id is not null and book_title is not null
       and year is null and target is null)
  ),
  check ((ended_at is null) = (ended_by is null))
);
-- One open challenge of each kind (and book or year) per pair of readers.
create unique index reading_challenges_open_once on public.reading_challenges (
  least(creator_id, opponent_id), greatest(creator_id, opponent_id), kind,
  coalesce(work_id::text, year::text)
) where ended_at is null;
create index reading_challenges_creator on public.reading_challenges (creator_id);
create index reading_challenges_opponent on public.reading_challenges (opponent_id);

alter table public.reading_challenges enable row level security;
revoke all on public.reading_challenges from public, anon, authenticated;
-- Created and ended through the functions below only.
grant select on public.reading_challenges to authenticated;
grant all on public.reading_challenges to service_role;
create policy "See your challenges" on public.reading_challenges
  for select to authenticated using (
    (select auth.uid()) in (creator_id, opponent_id));

-- Challenge a friend. Same book: p_book is one of your own books; the
-- challenge follows its work, so any edition counts. At most 20 open
-- challenges per reader.
create function public.create_reading_challenge(
  p_opponent uuid, p_kind text, p_year integer, p_target integer, p_book uuid, p_start_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_book public.library_books%rowtype;
  v_id uuid;
begin
  if v_me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_opponent is null or p_opponent = v_me or not public.are_friends(p_opponent) then
    raise exception 'You can only challenge your friends.' using errcode = '42501';
  end if;
  -- The browser's local date, within a day of the server's.
  if p_start_date is null or p_start_date not between current_date - 1 and current_date + 1 then
    raise exception 'Invalid start date.' using errcode = '22023';
  end if;
  -- One reader creating at a time, so the cap holds.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('reading_challenges:' || v_me::text, 0));
  if (select count(*) from public.reading_challenges
      where v_me in (creator_id, opponent_id) and ended_at is null) >= 20 then
    raise exception 'You can have up to 20 open challenges.' using errcode = '22023';
  end if;

  if p_kind = 'books_per_year' then
    if p_year is null or p_year not between extract(year from p_start_date)::int
                                       and extract(year from p_start_date)::int + 1 then
      raise exception 'Choose this year or next.' using errcode = '22023';
    end if;
    if p_target is null or p_target not between 1 and 500 then
      raise exception 'Choose a target from 1 to 500 books.' using errcode = '22023';
    end if;
    insert into public.reading_challenges (creator_id, opponent_id, kind, year, target, start_date)
      values (v_me, p_opponent, p_kind, p_year, p_target, p_start_date)
      returning id into v_id;
  elsif p_kind = 'same_book' then
    select * into v_book from public.library_books where id = p_book and user_id = v_me;
    if not found or v_book.work_id is null then
      raise exception 'Choose a book from your library.' using errcode = '22023';
    end if;
    insert into public.reading_challenges
        (creator_id, opponent_id, kind, work_id, book_title, book_author, start_date)
      values (v_me, p_opponent, p_kind, v_book.work_id,
              pg_catalog.left(coalesce(nullif(pg_catalog.btrim(v_book.title), ''), 'Untitled book'), 500),
              pg_catalog.left(nullif(pg_catalog.btrim(v_book.author), ''), 500), p_start_date)
      returning id into v_id;
  else
    raise exception 'Unknown challenge kind.' using errcode = '22023';
  end if;
  return v_id;
exception
  when unique_violation then
    raise exception 'You already have this challenge open with them.' using errcode = '22023';
end;
$$;

-- End (leave) a challenge you're in.
create function public.end_reading_challenge(p_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with ended as (
    update public.reading_challenges
      set ended_at = now(), ended_by = (select auth.uid())
      where id = p_id and ended_at is null and (select auth.uid()) in (creator_id, opponent_id)
      returning 1)
  select exists (select 1 from ended);
$$;

revoke all on function public.create_reading_challenge(uuid, text, integer, integer, uuid, date),
  public.end_reading_challenge(uuid) from public, anon;
grant execute on function public.create_reading_challenge(uuid, text, integer, integer, uuid, date),
  public.end_reading_challenge(uuid) to authenticated, service_role;

commit;
