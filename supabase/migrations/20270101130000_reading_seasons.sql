-- Reading seasons: a group's points race over 1, 2, 3 or 6 calendar months.
--
-- - Off until the group's owner starts one; then each member chooses to join.
--   Only players who joined, and are still in the group, have scores.
-- - Every member sees every player's points and what they were for: book
--   titles, pages, minutes and dates. Members already see these in the group's
--   activity. No notes, reviews or clock times. can_view_full is unchanged.
-- - Points aren't stored. reading_season_data() returns the sessions and
--   finishes, and src/lib/season.ts turns them into points.
-- - A month locks at 12:00 UTC on the 4th of the next month, when the 3rd is
--   over everywhere. The first read after that copies the month's sessions and
--   finishes to reading_season_entries; later edits don't change them. (So an
--   edit between the lock and that first read still counts. Sessions and books
--   created after the lock don't.)
-- - The owner can choose one group pick a month, before the month or during it.
--   Once its month has begun a pick can't be changed.

begin;

create table public.reading_seasons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.reading_groups(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  start_month date not null check (extract(day from start_month) = 1),
  months integer not null check (months in (1, 2, 3, 6)),
  -- The last day that counts, if the owner ended it early.
  ended_on date check (ended_on >= start_month),
  created_at timestamptz not null default now()
);
create index reading_seasons_group on public.reading_seasons (group_id, start_month desc);

create table public.reading_season_players (
  season_id uuid not null references public.reading_seasons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (season_id, user_id)
);
create index reading_season_players_user on public.reading_season_players (user_id);

create table public.reading_season_picks (
  season_id uuid not null references public.reading_seasons(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  work_id uuid not null references public.works(id) on delete cascade,
  -- What the owner's copy was called: members may not be able to read the book itself.
  title text not null check (pg_catalog.char_length(title) <= 500),
  author text check (pg_catalog.char_length(author) <= 500),
  primary key (season_id, month)
);
create index reading_season_picks_work on public.reading_season_picks (work_id);

-- Locked months: the marker, and the copied rows.
create table public.reading_season_locks (
  season_id uuid not null references public.reading_seasons(id) on delete cascade,
  month date not null,
  locked_at timestamptz not null default now(),
  primary key (season_id, month)
);
create table public.reading_season_entries (
  id bigint generated always as identity primary key,
  season_id uuid not null references public.reading_seasons(id) on delete cascade,
  month date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('session', 'finish')),
  on_date date not null,
  title text,
  minutes integer,
  pages integer,
  activity_mode text,
  is_pick boolean not null
);
create index reading_season_entries_month on public.reading_season_entries (season_id, month);
create index reading_season_entries_user on public.reading_season_entries (user_id);

alter table public.reading_seasons enable row level security;
alter table public.reading_season_players enable row level security;
alter table public.reading_season_picks enable row level security;
alter table public.reading_season_locks enable row level security;
alter table public.reading_season_entries enable row level security;
revoke all on public.reading_seasons, public.reading_season_players, public.reading_season_picks,
  public.reading_season_locks, public.reading_season_entries from public, anon, authenticated;
-- Everything is written through the functions below; locks and entries are only read there too.
grant select on public.reading_seasons, public.reading_season_players, public.reading_season_picks to authenticated;
grant all on public.reading_seasons, public.reading_season_players, public.reading_season_picks,
  public.reading_season_locks, public.reading_season_entries to service_role;

-- Whether the signed-in reader is in the season's group.
create function public.in_season_group(p_season uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.reading_seasons s
    where s.id = p_season and public.is_group_member(s.group_id));
$$;

create policy "Members see their group's seasons" on public.reading_seasons
  for select to authenticated using (public.is_group_member(group_id));
create policy "Members see who is playing" on public.reading_season_players
  for select to authenticated using (public.in_season_group(season_id));
create policy "Members see the group picks" on public.reading_season_picks
  for select to authenticated using (public.in_season_group(season_id));

-- Start a season from the first of this month or next. The owner joins too.
create function public.start_reading_season(p_group uuid, p_start date, p_months integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
begin
  if not public.is_group_owner(p_group) then
    raise exception 'Only the group''s owner can start a season.' using errcode = '42501';
  end if;
  if p_months is null or p_months not in (1, 2, 3, 6) then
    raise exception 'Choose 1, 2, 3 or 6 months.' using errcode = '22023';
  end if;
  -- "This month" where the reader is, which may be a day either side of the server's.
  if p_start is null or extract(day from p_start) <> 1
     or p_start < pg_catalog.date_trunc('month', (current_date - 1)::timestamp)::date
     or p_start > (pg_catalog.date_trunc('month', (current_date + 1)::timestamp) + interval '1 month')::date then
    raise exception 'A season starts this month or next month.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('reading_seasons:' || p_group::text, 0));
  if exists (select 1 from public.reading_seasons s where s.group_id = p_group and s.ended_on is null
             and (s.start_month + pg_catalog.make_interval(months => s.months))::date > p_start
             and s.start_month < (p_start + pg_catalog.make_interval(months => p_months))::date) then
    raise exception 'This group already has a season in those months.' using errcode = '22023';
  end if;
  insert into public.reading_seasons (group_id, created_by, start_month, months)
    values (p_group, v_me, p_start, p_months) returning id into v_id;
  insert into public.reading_season_players (season_id, user_id) values (v_id, v_me);
  return v_id;
end;
$$;

-- Join or leave a season that is still open. Only ever yourself.
create function public.set_season_player(p_season uuid, p_playing boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if p_playing is null or not public.in_season_group(p_season) then
    raise exception 'You aren''t in this group.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.reading_seasons s where s.id = p_season and s.ended_on is null
                 and (s.start_month + pg_catalog.make_interval(months => s.months))::date >= current_date) then
    raise exception 'This season is over.' using errcode = '22023';
  end if;
  if p_playing then
    insert into public.reading_season_players (season_id, user_id) values (p_season, v_me)
      on conflict do nothing;
  else
    delete from public.reading_season_players where season_id = p_season and user_id = v_me;
  end if;
  return true;
end;
$$;

-- End a season early: p_today is the last day that counts. One that hasn't begun is removed.
create function public.end_reading_season(p_season uuid, p_today date)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.reading_seasons%rowtype;
begin
  select * into s from public.reading_seasons where id = p_season for update;
  if not found or not public.is_group_owner(s.group_id) then
    raise exception 'Only the group''s owner can end a season.' using errcode = '42501';
  end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Invalid date.' using errcode = '22023';
  end if;
  if s.ended_on is not null or p_today >= (s.start_month + pg_catalog.make_interval(months => s.months))::date then
    raise exception 'This season is over.' using errcode = '22023';
  end if;
  if p_today < s.start_month then
    delete from public.reading_seasons where id = p_season;
  else
    update public.reading_seasons set ended_on = p_today where id = p_season;
  end if;
  return true;
end;
$$;

-- The owner's pick for a month, from their own library. Any edition of the work counts.
create function public.set_season_pick(p_season uuid, p_month date, p_book uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  s public.reading_seasons%rowtype;
  b record;
begin
  select * into s from public.reading_seasons where id = p_season for update;
  if not found or not public.is_group_owner(s.group_id) then
    raise exception 'Only the group''s owner can choose the pick.' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 or p_month < s.start_month or s.ended_on is not null
     or p_month >= (s.start_month + pg_catalog.make_interval(months => s.months))::date
     or p_month < pg_catalog.date_trunc('month', (current_date - 1)::timestamp)::date then
    raise exception 'Choose this month or a later one in the season.' using errcode = '22023';
  end if;
  if p_month <= current_date
     and exists (select 1 from public.reading_season_picks where season_id = p_season and month = p_month) then
    raise exception 'This month has begun, so its pick can''t change.' using errcode = '22023';
  end if;
  select lb.work_id, lb.title, lb.author into b
    from public.library_books lb where lb.id = p_book and lb.user_id = v_me;
  if not found or b.work_id is null then
    raise exception 'Choose a book from your library.' using errcode = '22023';
  end if;
  insert into public.reading_season_picks (season_id, month, work_id, title, author)
    values (p_season, p_month, b.work_id,
      pg_catalog.left(coalesce(nullif(pg_catalog.btrim(b.title), ''), 'Untitled book'), 500),
      pg_catalog.left(nullif(pg_catalog.btrim(b.author), ''), 500))
    on conflict (season_id, month) do update
      set work_id = excluded.work_id, title = excluded.title, author = excluded.author;
  return true;
end;
$$;

-- One month's sessions and finishes for the season's players, from their
-- libraries as they are now. Internal: reading_season_data() checks who asks.
create function public.reading_season_live(p_season uuid, p_month date, p_created_by timestamptz)
returns table (user_id uuid, kind text, on_date date, title text, minutes integer, pages integer,
  activity_mode text, is_pick boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with span as (
    select s.id, p_month as first_day,
      least((p_month + interval '1 month')::date - 1, coalesce(s.ended_on, 'infinity'::date)) as last_day,
      (select k.work_id from public.reading_season_picks k where k.season_id = s.id and k.month = p_month) as pick
    from public.reading_seasons s where s.id = p_season
  ), players as (
    select p.user_id from public.reading_season_players p
    join public.reading_seasons s on s.id = p.season_id
    join public.reading_group_members m on m.group_id = s.group_id and m.user_id = p.user_id
    where p.season_id = p_season
  )
  select rs.user_id, 'session', rs.session_date, b.title, rs.duration_minutes,
    case when rs.log_type = 'percent' then rs.estimated_pages else rs.pages_read end,
    rs.activity_mode, false
  from span
  join public.reading_sessions rs on rs.session_date between span.first_day and span.last_day
  join players on players.user_id = rs.user_id
  join public.library_books b on b.id = rs.user_book_id and b.user_id = rs.user_id
  where rs.created_at <= p_created_by
  union all
  select rp.user_id, 'finish', rp.finished_on, b.title, null, b.page_count, null,
    coalesce(b.work_id = span.pick, false)
  from span
  join public.reading_passes rp on rp.status = 'finished' and rp.finished_on between span.first_day and span.last_day
  join players on players.user_id = rp.user_id
  join public.library_books b on b.id = rp.user_book_id and b.user_id = rp.user_id
  where b.created_at <= p_created_by;
$$;

-- Everything a season's scores are worked out from, or null if you aren't in
-- the group. JSON, so the API's row limit can't cut it short.
create function public.reading_season_data(p_season uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.reading_seasons%rowtype;
  v_month date;
  v_lock timestamptz;
  v_entries jsonb := '[]'::jsonb;
  v_rows jsonb;
begin
  if not public.in_season_group(p_season) then
    return null;
  end if;
  select * into s from public.reading_seasons where id = p_season;
  for i in 0 .. s.months - 1 loop
    v_month := (s.start_month + pg_catalog.make_interval(months => i))::date;
    exit when v_month > current_date + 1 or v_month > s.ended_on;
    v_lock := ((v_month + interval '1 month' + interval '3 days 12 hours') at time zone 'UTC');
    if pg_catalog.now() >= v_lock then
      -- One reader copies the month; anyone arriving meanwhile waits, then reads the copy.
      if not exists (select 1 from public.reading_season_locks where season_id = p_season and month = v_month) then
        perform pg_advisory_xact_lock(
          pg_catalog.hashtextextended('reading_season_lock:' || p_season::text || v_month::text, 0));
        insert into public.reading_season_locks (season_id, month) values (p_season, v_month)
          on conflict do nothing;
        if found then
          insert into public.reading_season_entries
              (season_id, month, user_id, kind, on_date, title, minutes, pages, activity_mode, is_pick)
            select p_season, v_month, l.* from public.reading_season_live(p_season, v_month, v_lock) l;
        end if;
      end if;
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('user_id', e.user_id, 'kind', e.kind,
          'on_date', e.on_date, 'title', e.title, 'minutes', e.minutes, 'pages', e.pages,
          'activity_mode', e.activity_mode, 'is_pick', e.is_pick)) into v_rows
      from public.reading_season_entries e where e.season_id = p_season and e.month = v_month;
    else
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l)) into v_rows
      from public.reading_season_live(p_season, v_month, 'infinity') l;
    end if;
    v_entries := v_entries || coalesce(v_rows, '[]'::jsonb);
  end loop;
  return pg_catalog.jsonb_build_object(
    'players', coalesce((select pg_catalog.jsonb_agg(p.user_id order by p.joined_at, p.user_id)
      from public.reading_season_players p
      join public.reading_group_members m on m.group_id = s.group_id and m.user_id = p.user_id
      where p.season_id = p_season), '[]'::jsonb),
    'picks', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'month', k.month, 'title', k.title, 'author', k.author) order by k.month)
      from public.reading_season_picks k where k.season_id = p_season), '[]'::jsonb),
    'entries', v_entries);
end;
$$;

revoke all on function public.in_season_group(uuid), public.start_reading_season(uuid, date, integer),
  public.set_season_player(uuid, boolean), public.end_reading_season(uuid, date),
  public.set_season_pick(uuid, date, uuid), public.reading_season_live(uuid, date, timestamptz),
  public.reading_season_data(uuid) from public, anon, authenticated;
grant execute on function public.in_season_group(uuid), public.start_reading_season(uuid, date, integer),
  public.set_season_player(uuid, boolean), public.end_reading_season(uuid, date),
  public.set_season_pick(uuid, date, uuid), public.reading_season_data(uuid) to authenticated, service_role;

commit;
