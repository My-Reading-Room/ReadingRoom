-- "Added to their shelf" in the friends feed: a book a reader added to their
-- want-to-read list, on the day they added it (tbr_added_on).
--
-- - Friends can already see each other's whole library, so this shows nothing
--   new. Groups can hold people who aren't friends, so the group feed doesn't
--   have these. The reader's own named shelves are private and aren't used.
-- - Goodreads imports are left out (goodreads_added_on), and so are dates
--   filled in later: the book's row must have been made within a day of the date.
-- - noted_at is when the book was added. An app that doesn't know the 'added'
--   kind skips these rows.
-- feed_events() is otherwise as in 20270101120000_feed_event_times.sql.

begin;

create index user_books_tbr_added on public.user_books (user_id, tbr_added_on desc)
  where tbr_added_on is not null and goodreads_added_on is null;

create or replace function public.feed_events(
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
  rating numeric,
  noted_at timestamptz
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
  v_added boolean := p_group is null and (p_kind is null or p_kind = 'added');
  v_readers uuid[];
  v_floor date;
begin
  if v_me is null or p_through is null
     or (p_kind is not null and p_kind not in ('session', 'started', 'finished', 'added')) then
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
      union all
      (select ub.tbr_added_on from public.user_books ub
       where v_added and ub.user_id = r.id and ub.tbr_added_on < p_through and ub.goodreads_added_on is null
         and (ub.created_at at time zone 'UTC')::date between ub.tbr_added_on - 1 and ub.tbr_added_on + 1
       order by ub.tbr_added_on desc limit v_limit + 1)
    ) x
    order by x.d desc
    limit v_limit + 1
  ) t
  having pg_catalog.count(*) > v_limit;

  return query
    select 'session'::text, s.session_date, s.start_local_time, s.user_id, s.user_book_id, s.id,
           s.read_number, s.duration_minutes, s.activity_mode, b.title, b.author, b.cover_url, b.rating, null::timestamptz
    from public.reading_sessions s
    join public.library_books b on b.id = s.user_book_id and b.user_id = s.user_id
    where v_sessions and s.user_id = any (v_readers) and s.duration_minutes > 0
      and s.session_date <= p_through and (v_floor is null or s.session_date >= v_floor)
    union all
    select 'started', rp.started_on,
           (select pg_catalog.min(s.start_local_time) from public.reading_sessions s
            where s.user_book_id = rp.user_book_id and s.user_id = rp.user_id
              and s.session_date = rp.started_on and s.read_number = rp.number and s.duration_minutes > 0),
           rp.user_id, rp.user_book_id, null::uuid,
           rp.number, null::integer, null::text, b.title, b.author, b.cover_url, b.rating, rp.started_noted_at
    from public.reading_passes rp
    join public.library_books b on b.id = rp.user_book_id
    where v_started and rp.user_id = any (v_readers)
      and rp.started_on <= p_through and (v_floor is null or rp.started_on >= v_floor)
    union all
    select 'finished', rp.finished_on,
           -- Minutes past midnight, so a session that runs over ends the day at 23:59.
           coalesce(rp.finished_local_time,
             (select '00:00'::time + pg_catalog.make_interval(mins => pg_catalog.max(least(1439,
                 pg_catalog.date_part('hour', s.start_local_time) * 60
                 + pg_catalog.date_part('minute', s.start_local_time) + s.duration_minutes))::integer)
              from public.reading_sessions s
              where s.user_book_id = rp.user_book_id and s.user_id = rp.user_id
                and s.session_date = rp.finished_on and s.read_number = rp.number and s.duration_minutes > 0)),
           rp.user_id, rp.user_book_id, null::uuid,
           rp.number, null::integer, null::text, b.title, b.author, b.cover_url, b.rating, rp.finished_noted_at
    from public.reading_passes rp
    join public.library_books b on b.id = rp.user_book_id
    where v_finished and rp.user_id = any (v_readers) and rp.status = 'finished'
      and rp.finished_on <= p_through and (v_floor is null or rp.finished_on >= v_floor)
    union all
    select 'added', b.tbr_added_on, null::time, b.user_id, b.id, null::uuid,
           null::integer, null::integer, null::text, b.title, b.author, b.cover_url, b.rating, b.created_at
    from public.library_books b
    where v_added and b.user_id = any (v_readers) and b.goodreads_added_on is null
      and (b.created_at at time zone 'UTC')::date between b.tbr_added_on - 1 and b.tbr_added_on + 1
      and b.tbr_added_on <= p_through and (v_floor is null or b.tbr_added_on >= v_floor);
end;
$$;

revoke all on function public.feed_events(date, integer, text, uuid) from public, anon;
grant execute on function public.feed_events(date, integer, text, uuid) to authenticated, service_role;

commit;
