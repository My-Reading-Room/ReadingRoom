-- Starts and finishes take their real place in the day's feed. They had only a
-- date, so they sorted after everything with a time, as if at midnight.
--
-- A start or finish now gets, in this order:
-- 1. finish only: the finish time saved with the pass (finished_local_time in
--    read_history, written when a book is finished from a log);
-- 2. the reader's timed sessions of that pass on that day: a start is when the
--    first one began, a finish is when the last one ended (23:59 at the latest);
-- 3. noted_at: when the reader marked it, recorded from now on for dates within
--    a day of today. It is a timestamp, so the app turns it into a clock time
--    and drops it if that lands on another day.
-- With none of these it stays without a time; the feed never invents one.
--
-- feed_events() gains a column, so it is dropped and created again. Who sees
-- what is unchanged, and an app that doesn't know noted_at ignores it.

begin;

alter table public.reading_passes
  add column finished_local_time time,
  add column started_noted_at timestamptz,
  add column finished_noted_at timestamptz;

-- As in 20261231235800_reading_passes.sql, plus the finish time and when each
-- date was noted. A rebuild keeps the noted times of passes whose dates stay.
create or replace function public.rebuild_reading_passes(p_book uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
  v_old public.reading_passes[];
  v_today date := (pg_catalog.now() at time zone 'UTC')::date;
begin
  select pg_catalog.array_agg(rp) into v_old from public.reading_passes rp where rp.user_book_id = p_book;
  delete from public.reading_passes where user_book_id = p_book;
  select ub.id, ub.user_id, ub.status, ub.started_on, ub.finished_on, ub.read_history into b
  from public.user_books ub where ub.id = p_book;
  if not found then
    return;
  end if;
  if pg_catalog.jsonb_typeof(b.read_history) = 'array' and pg_catalog.jsonb_array_length(b.read_history) > 0 then
    insert into public.reading_passes (user_book_id, user_id, position, number, status, started_on, finished_on,
      finished_local_time)
    select b.id, b.user_id, e.ord::integer, (e.pass ->> 'number')::numeric::integer,
      case when pg_catalog.jsonb_typeof(e.pass -> 'status') = 'string' and (e.pass ->> 'status') <> ''
           then e.pass ->> 'status' else 'reading' end,
      public.reading_pass_date(e.pass -> 'started_on'),
      public.reading_pass_date(e.pass -> 'finished_on'),
      case when (e.pass ->> 'finished_local_time') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           then (e.pass ->> 'finished_local_time')::time end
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

  -- A date that was already there keeps its noted time (or its lack of one); a
  -- new date is noted now, if it is about today rather than filled in later.
  update public.reading_passes rp set
    started_noted_at = case
      when o.started_on = rp.started_on then o.started_noted_at
      when rp.started_on between v_today - 1 and v_today + 1 then pg_catalog.now() end,
    finished_noted_at = case
      when o.finished_on = rp.finished_on then o.finished_noted_at
      when rp.finished_on between v_today - 1 and v_today + 1 then pg_catalog.now() end
  from public.reading_passes n
  left join pg_catalog.unnest(v_old) o on o.position = n.position and o.number = n.number
  where n.user_book_id = p_book
    and rp.user_book_id = n.user_book_id and rp.position = n.position;
end;
$$;

-- Existing books: fill in saved finish times. Dates don't change, so nothing is noted.
select public.rebuild_reading_passes(id) from public.user_books;

drop function public.feed_events(date, integer, text, uuid);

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
      and rp.finished_on <= p_through and (v_floor is null or rp.finished_on >= v_floor);
end;
$$;

revoke all on function public.feed_events(date, integer, text, uuid) from public, anon;
grant execute on function public.feed_events(date, integer, text, uuid) to authenticated, service_role;

commit;
