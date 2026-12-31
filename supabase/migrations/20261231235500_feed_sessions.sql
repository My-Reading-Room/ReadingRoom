-- Cursor paging for the friends and group feeds (#87, stage 1).
-- A feed page used to load every session of you and all your friends (or all
-- group members) and slice in the app. feed_sessions() returns only what the
-- next page can need: every session on the cursor's day, plus the newest
-- `limit + 1` before it, rounded out to whole days. The app merges these with
-- started/finished events and cuts the page; any session not returned is older
-- than everything it was given, so the page is exact.
--
-- Who you see is unchanged: yourself and accepted friends (the friends feed),
-- or the members of a group you're in (as reading_group_activity()).
-- reading_group_feed_books() is reading_group_activity() without the sessions.
-- reading_group_activity() stays until the app no longer calls it.

begin;

create function public.feed_sessions(p_through date, p_limit integer, p_group uuid default null)
returns table (
  id uuid,
  user_id uuid,
  user_book_id uuid,
  session_date date,
  start_local_time time,
  duration_minutes integer,
  activity_mode text,
  read_number integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  v_readers uuid[];
  v_floor date;
begin
  if v_me is null or p_through is null then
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

  -- The day of the (limit + 1)th newest session before p_through, or null if
  -- there aren't that many. Each reader's newest few come from
  -- reading_sessions_user_date_idx, so this doesn't scan anyone's history.
  select pg_catalog.min(t.session_date) into v_floor
  from (
    select s.session_date
    from pg_catalog.unnest(v_readers) as r(id)
    cross join lateral (
      select rs.session_date from public.reading_sessions rs
      where rs.user_id = r.id and rs.session_date < p_through
      order by rs.session_date desc
      limit v_limit + 1
    ) s
    order by s.session_date desc
    limit v_limit + 1
  ) t
  having pg_catalog.count(*) > v_limit;

  return query
    select s.id, s.user_id, s.user_book_id, s.session_date, s.start_local_time,
           s.duration_minutes, s.activity_mode, s.read_number
    from public.reading_sessions s
    where s.user_id = any (v_readers)
      and s.session_date <= p_through
      and (v_floor is null or s.session_date >= v_floor);
end;
$$;

-- Members' started/finished books, only the fields the feed shows.
create function public.reading_group_feed_books(p_group uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.is_group_member(p_group) then null else coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', b.id, 'user_id', b.user_id, 'title', b.title, 'author', b.author,
        'cover_url', b.cover_url, 'status', b.status, 'started_on', b.started_on,
        'finished_on', b.finished_on, 'read_history', b.read_history, 'rating', b.rating))
    from public.library_books b
    join public.reading_group_members m on m.user_id = b.user_id and m.group_id = p_group
    where b.started_on is not null
       or (pg_catalog.jsonb_typeof(b.read_history) = 'array' and pg_catalog.jsonb_array_length(b.read_history) > 0)
  ), '[]'::jsonb) end;
$$;

revoke all on function public.feed_sessions(date, integer, uuid), public.reading_group_feed_books(uuid)
  from public, anon;
grant execute on function public.feed_sessions(date, integer, uuid), public.reading_group_feed_books(uuid)
  to authenticated, service_role;

commit;
