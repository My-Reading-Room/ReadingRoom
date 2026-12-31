-- Reading passes as rows, and the whole feed page in one query (#87, stage 2).
--
-- reading_passes holds each book's passes (first read and rereads) as rows,
-- so the feed can find started and finished events by date with an index
-- instead of loading every book of you and your friends. user_books.read_history
-- stays where passes are written; a trigger rebuilds a book's rows in the same
-- transaction whenever its history, dates or status change, so the two can't
-- drift. The rules match readingPasses() in src/lib/reading-history.ts:
-- - a non-empty read_history array: one row per entry whose number is a whole
--   number >= 1 that fits an integer (other entries are skipped; the app's
--   own saves only number passes 1..n); dates that aren't real
--   YYYY-MM-DD dates become null; a missing or empty status is 'reading';
-- - otherwise (legacy books): one pass if the book is reading, finished or
--   dnf, or has a start or finish date.
-- Only security definer functions read the table; nobody writes to it.
--
-- feed_events() returns one page's candidates for the friends feed or a
-- group's activity: sessions, starts and finishes on the cursor's day plus the
-- newest `limit + 1` before it (rounded out to whole days), each with its
-- book's title, author, cover and rating. It replaces feed_sessions() and
-- reading_group_feed_books() (added in 20261231235500, never released).

begin;

-- Passes -----------------------------------------------------------------------

create table public.reading_passes (
  user_book_id uuid not null references public.user_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position integer not null,
  number integer not null check (number >= 1),
  status text not null,
  started_on date,
  finished_on date,
  primary key (user_book_id, position)
);
create index reading_passes_started on public.reading_passes (user_id, started_on desc)
  where started_on is not null;
create index reading_passes_finished on public.reading_passes (user_id, finished_on desc)
  where status = 'finished' and finished_on is not null;
alter table public.reading_passes enable row level security;
revoke all on public.reading_passes from public, anon, authenticated;
grant all on public.reading_passes to service_role;

-- A YYYY-MM-DD string as a date, or null (never an error: history is free-form JSON).
create function public.reading_pass_date(p_value jsonb)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if pg_catalog.jsonb_typeof(p_value) is distinct from 'string'
     or (p_value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return (p_value #>> '{}')::date;
exception when others then
  return null;
end;
$$;

-- Rebuild one book's passes from its row.
create function public.rebuild_reading_passes(p_book uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  delete from public.reading_passes where user_book_id = p_book;
  select ub.id, ub.user_id, ub.status, ub.started_on, ub.finished_on, ub.read_history into b
  from public.user_books ub where ub.id = p_book;
  if not found then
    return;
  end if;
  if pg_catalog.jsonb_typeof(b.read_history) = 'array' and pg_catalog.jsonb_array_length(b.read_history) > 0 then
    insert into public.reading_passes (user_book_id, user_id, position, number, status, started_on, finished_on)
    select b.id, b.user_id, e.ord::integer, (e.pass ->> 'number')::numeric::integer,
      case when pg_catalog.jsonb_typeof(e.pass -> 'status') = 'string' and (e.pass ->> 'status') <> ''
           then e.pass ->> 'status' else 'reading' end,
      public.reading_pass_date(e.pass -> 'started_on'),
      public.reading_pass_date(e.pass -> 'finished_on')
    from pg_catalog.jsonb_array_elements(b.read_history) with ordinality as e(pass, ord)
    where pg_catalog.jsonb_typeof(e.pass) = 'object'
      and pg_catalog.jsonb_typeof(e.pass -> 'number') = 'number'
      and (e.pass ->> 'number')::numeric between 1 and 2147483647
      and (e.pass ->> 'number')::numeric = pg_catalog.trunc((e.pass ->> 'number')::numeric);
  elsif b.status in ('reading', 'finished', 'dnf') or b.started_on is not null or b.finished_on is not null then
    insert into public.reading_passes (user_book_id, user_id, position, number, status, started_on, finished_on)
    values (b.id, b.user_id, 1, 1,
      case b.status when 'finished' then 'finished' when 'dnf' then 'dnf' else 'reading' end,
      b.started_on,
      case when b.status = 'finished' then b.finished_on end);
  end if;
end;
$$;

create function public.user_books_reading_passes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.rebuild_reading_passes(new.id);
  return null;
end;
$$;
create trigger user_books_reading_passes
  after insert or update of read_history, status, started_on, finished_on on public.user_books
  for each row execute function public.user_books_reading_passes();

revoke all on function public.reading_pass_date(jsonb), public.rebuild_reading_passes(uuid),
  public.user_books_reading_passes() from public, anon, authenticated;

-- Existing books.
select public.rebuild_reading_passes(id) from public.user_books;

-- The feed -----------------------------------------------------------------------

drop function public.feed_sessions(date, integer, uuid);
drop function public.reading_group_feed_books(uuid);

create function public.feed_events(
  p_through date,
  p_limit integer,
  p_kind text default null,
  p_group uuid default null
)
returns table (
  kind text,
  event_date date,
  local_time time,
  user_id uuid,
  user_book_id uuid,
  session_id uuid,
  read_number integer,
  duration_minutes integer,
  activity_mode text,
  title text,
  author text,
  cover_url text,
  rating numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  v_sessions boolean := p_kind is null or p_kind = 'session';
  v_started boolean := p_kind is null or p_kind = 'started';
  v_finished boolean := p_kind is null or p_kind = 'finished';
  v_readers uuid[];
  v_floor date;
begin
  if v_me is null or p_through is null
     or (p_kind is not null and p_kind not in ('session', 'started', 'finished')) then
    return;
  end if;
  if p_group is null then
    select pg_catalog.array_agg(r.id) into v_readers from (
      select v_me as id
      union
      select case when f.user_low = v_me then f.user_high else f.user_low end
      from public.friendships f
      where f.state = 'accepted' and v_me in (f.user_low, f.user_high)
    ) r;
  elsif public.is_group_member(p_group) then
    select pg_catalog.array_agg(m.user_id) into v_readers
    from public.reading_group_members m where m.group_id = p_group;
  else
    return;
  end if;

  -- The day of the (limit + 1)th newest event before p_through, or null if
  -- there aren't that many. It counts exactly the events returned below, from
  -- each reader's newest few by index, so no one's history is scanned.
  select pg_catalog.min(t.d) into v_floor
  from (
    select x.d
    from pg_catalog.unnest(v_readers) as r(id)
    cross join lateral (
      (select s.session_date as d from public.reading_sessions s
       join public.user_books ub on ub.id = s.user_book_id and ub.user_id = s.user_id
       where v_sessions and s.user_id = r.id and s.session_date < p_through and s.duration_minutes > 0
       order by s.session_date desc limit v_limit + 1)
      union all
      (select rp.started_on from public.reading_passes rp
       where v_started and rp.user_id = r.id and rp.started_on < p_through
       order by rp.started_on desc limit v_limit + 1)
      union all
      (select rp.finished_on from public.reading_passes rp
       where v_finished and rp.user_id = r.id and rp.status = 'finished' and rp.finished_on < p_through
       order by rp.finished_on desc limit v_limit + 1)
    ) x
    order by x.d desc
    limit v_limit + 1
  ) t
  having pg_catalog.count(*) > v_limit;

  return query
    select 'session'::text, s.session_date, s.start_local_time, s.user_id, s.user_book_id, s.id,
           s.read_number, s.duration_minutes, s.activity_mode, b.title, b.author, b.cover_url, b.rating
    from public.reading_sessions s
    join public.library_books b on b.id = s.user_book_id and b.user_id = s.user_id
    where v_sessions and s.user_id = any (v_readers) and s.duration_minutes > 0
      and s.session_date <= p_through and (v_floor is null or s.session_date >= v_floor)
    union all
    select 'started', rp.started_on, null::time, rp.user_id, rp.user_book_id, null::uuid,
           rp.number, null::integer, null::text, b.title, b.author, b.cover_url, b.rating
    from public.reading_passes rp
    join public.library_books b on b.id = rp.user_book_id
    where v_started and rp.user_id = any (v_readers)
      and rp.started_on <= p_through and (v_floor is null or rp.started_on >= v_floor)
    union all
    select 'finished', rp.finished_on, null::time, rp.user_id, rp.user_book_id, null::uuid,
           rp.number, null::integer, null::text, b.title, b.author, b.cover_url, b.rating
    from public.reading_passes rp
    join public.library_books b on b.id = rp.user_book_id
    where v_finished and rp.user_id = any (v_readers) and rp.status = 'finished'
      and rp.finished_on <= p_through and (v_floor is null or rp.finished_on >= v_floor);
end;
$$;

revoke all on function public.feed_events(date, integer, text, uuid) from public, anon;
grant execute on function public.feed_events(date, integer, text, uuid) to authenticated, service_role;

commit;
