alter table public.user_books add column goodreads_book_id text
  check (goodreads_book_id is null or goodreads_book_id ~ '^[0-9]{1,30}$'),
  add column series_checked_at timestamptz;
create unique index user_books_goodreads_identity on public.user_books(user_id, goodreads_book_id)
  where goodreads_book_id is not null;

create table public.personal_shelves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  source_key text not null check (length(source_key) between 1 and 120),
  name text not null check (length(trim(name)) between 1 and 120),
  hidden boolean not null default false,
  sort_order integer not null default 0,
  unique (user_id, source_key)
);
create table public.personal_shelf_books (
  shelf_id uuid not null references public.personal_shelves(id) on delete cascade,
  book_id uuid not null references public.user_books(id) on delete cascade,
  source_position integer check (source_position > 0),
  primary key (shelf_id, book_id)
);
create index personal_shelf_books_book on public.personal_shelf_books(book_id);

create table public.library_change_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  batch_id uuid not null,
  kind text not null check (kind in ('csv','dates','series','catalog','edition')),
  book_id uuid,
  book_label text not null,
  source text not null,
  before_fields jsonb not null default '{}',
  after_fields jsonb not null default '{}',
  shelf_entries jsonb not null default '[]',
  added_shelves jsonb not null default '[]',
  create_book boolean not null default false,
  state text not null default 'pending' check (state in ('pending','applied','conflict','undone')),
  message text,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  expected_updated_at timestamptz,
  unique (user_id, batch_id, book_id)
);
create index library_change_items_reader_batch on public.library_change_items(user_id,batch_id,state);

create table public.reading_session_editions (
  session_id uuid primary key references public.reading_sessions(id) on delete cascade,
  user_book_id uuid not null references public.user_books(id) on delete cascade,
  edition jsonb not null
);
create index reading_session_editions_book on public.reading_session_editions(user_book_id);

alter table public.personal_shelves enable row level security;
alter table public.personal_shelf_books enable row level security;
alter table public.library_change_items enable row level security;
alter table public.reading_session_editions enable row level security;
revoke all on public.personal_shelves, public.personal_shelf_books,
  public.library_change_items, public.reading_session_editions from public, anon, authenticated;
grant select, insert, update on public.personal_shelves to authenticated;
grant select, insert, update, delete on public.personal_shelf_books to authenticated;
grant select, insert, update on public.library_change_items to authenticated;
grant select, insert on public.reading_session_editions to authenticated;

create policy "Manage own shelf" on public.personal_shelves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Manage own shelf membership" on public.personal_shelf_books for all to authenticated
  using (exists (select 1 from public.personal_shelves sh where sh.id = shelf_id and sh.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.personal_shelves sh where sh.id = shelf_id and sh.user_id = (select auth.uid()))
    and exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid()))
  );
create policy "Manage own review history" on public.library_change_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Record own historic session edition" on public.reading_session_editions for all to authenticated
  using (exists (select 1 from public.reading_sessions s where s.id = session_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.reading_sessions s where s.id = session_id
    and s.user_book_id = reading_session_editions.user_book_id and s.user_id = (select auth.uid())));

-- One review item is atomic. A failed item leaves all of its fields untouched,
-- so the rest of the batch can continue and pending items can be retried.
create function public.apply_library_change(p_item_id uuid, p_undo boolean default false)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_item public.library_change_items%rowtype;
  v_book public.user_books%rowtype;
  v_allowed text[];
  v_patch jsonb;
  v_expected jsonb;
  v_book_json jsonb;
  v_change record;
  v_columns text;
  v_values text;
  v_sets text;
  v_shelf jsonb;
  v_shelf_id uuid;
  v_position integer;
  v_added jsonb := '[]';
  v_page_count integer;
begin
  select * into v_item from public.library_change_items
  where id = p_item_id and user_id = v_owner for update;
  if not found then return 'unavailable'; end if;
  if p_undo then
    if v_item.state <> 'applied' then return v_item.state; end if;
    if v_item.create_book then return 'created-book'; end if;
    v_patch := v_item.before_fields;
    v_expected := v_item.after_fields;
  else
    if v_item.state <> 'pending' then return v_item.state; end if;
    v_patch := v_item.after_fields;
    v_expected := v_item.before_fields;
  end if;

  v_allowed := case v_item.kind
    when 'dates' then array['started_on','finished_on','tbr_added_on']
    when 'series' then array['series_name','series_number','series_total','series_total_source','series_source_url','series_checked_at']
    when 'edition' then array['isbn','edition_key','work_key','page_count','publisher','binding','edition_year','cover_url']
    when 'catalog' then array['isbn','cover_url','work_key','edition_key','description','publisher','binding','page_count','published_year','edition_year','original_published_year','genres']
    else array['goodreads_book_id','isbn','cover_url','published_year','edition_year','original_published_year',
      'publisher','binding','page_count','genres','series_name','series_number','rating',
      'goodreads_added_on','tbr_added_on','started_on','finished_on','read_history']
  end;
  if v_item.create_book and v_item.kind = 'csv' then
    v_allowed := v_allowed || array['title','author','status','favorite','current_page'];
  elsif v_item.create_book then return 'unavailable';
  end if;
  if jsonb_typeof(v_patch) <> 'object' or jsonb_typeof(v_expected) <> 'object'
    or exists(select 1 from jsonb_object_keys(v_patch) k where not (k = any(v_allowed)))
    or (v_item.kind <> 'csv' and (v_item.shelf_entries <> '[]' or v_item.added_shelves <> '[]'))
  then return 'unavailable'; end if;

  if not v_item.create_book then
    select * into v_book from public.user_books where id = v_item.book_id and user_id = v_owner for update;
    if not found then return 'unavailable'; end if;
    if not p_undo and v_item.expected_updated_at is not null and v_book.updated_at is distinct from v_item.expected_updated_at
      then return 'conflict'; end if;
    v_book_json := to_jsonb(v_book);
    -- JSON from the browser uses Z for UTC; Postgres serializes an offset.
    if v_patch ? 'series_checked_at' and v_expected ? 'series_checked_at' then
      v_expected := jsonb_set(v_expected, '{series_checked_at}',
        coalesce(to_jsonb((v_expected->>'series_checked_at')::timestamptz), 'null'::jsonb));
    end if;
    for v_change in select * from jsonb_each(v_patch) loop
      if v_book_json->v_change.key is distinct from v_expected->v_change.key then
        return 'conflict';
      end if;
      if not p_undo and v_item.kind = 'dates'
         and (v_book_json->v_change.key <> 'null'::jsonb
           or (v_change.key = 'finished_on' and v_book.status <> 'finished')) then
        return 'conflict';
      end if;
    end loop;
    if v_item.kind = 'dates' and not p_undo and (
      coalesce((v_patch->>'started_on')::date, v_book.started_on) >
        coalesce((v_patch->>'finished_on')::date, v_book.finished_on)
      or (v_patch ? 'tbr_added_on' and (v_patch->>'tbr_added_on')::date >
        coalesce((v_patch->>'started_on')::date, v_book.started_on,
          (v_patch->>'finished_on')::date, v_book.finished_on))
    ) then return 'conflict'; end if;

    if v_item.kind <> 'edition' and v_patch ? 'page_count' and (v_patch->>'page_count') is not null
      and (v_book.current_page > (v_patch->>'page_count')::int
        or exists(select 1 from public.reading_sessions s where s.user_book_id = v_book.id
          and (s.end_page > (v_patch->>'page_count')::int or s.pages_read > (v_patch->>'page_count')::int))
        or exists(select 1 from public.chapter_boundaries c where c.user_book_id = v_book.id
          and c.end_page > (v_patch->>'page_count')::int))
    then return 'edition-conflict'; end if;
    if v_item.kind = 'edition' then
      v_page_count := case when v_patch ? 'page_count' then (v_patch->>'page_count')::int else v_book.page_count end;
      if (v_book.current_page > coalesce(v_page_count, 0))
        or exists(select 1 from public.chapter_boundaries where user_book_id = v_book.id)
        or exists(select 1 from public.reading_sessions s where s.user_book_id = v_book.id
          and (s.log_type = 'chapters' or s.end_page > coalesce(v_page_count, 0)
            or s.pages_read > coalesce(v_page_count, 0)))
      then return 'edition-conflict'; end if;
      insert into public.reading_session_editions (session_id,user_book_id,edition)
        select s.id, v_book.id, jsonb_build_object('isbn',v_book.isbn,'edition_key',v_book.edition_key,
          'page_count',v_book.page_count,'binding',v_book.binding,'publisher',v_book.publisher)
        from public.reading_sessions s where s.user_book_id = v_book.id and s.user_id = v_owner
      on conflict (session_id) do nothing;
    end if;

    if p_undo and exists (
      select 1 from jsonb_array_elements(v_item.added_shelves) j
      left join public.personal_shelf_books m on m.shelf_id = (j->>'id')::uuid and m.book_id = v_book.id
      where m.book_id is null or m.source_position is distinct from (j->>'position')::int
    ) then return 'conflict'; end if;
  end if;

  select string_agg(format('%I', k), ', '), string_agg(format('r.%I', k), ', '),
    string_agg(format('%1$I = r.%1$I', k), ', ')
    into v_columns, v_values, v_sets from jsonb_object_keys(v_patch) k;
  if v_item.create_book then
    -- A shared owner row serializes reviewed inserts and their shelf ordering.
    perform 1 from public.profiles where id = v_owner for update;
    if exists(select 1 from public.user_books b where b.user_id = v_owner and (
      (nullif(v_patch->>'goodreads_book_id','') is not null and b.goodreads_book_id = v_patch->>'goodreads_book_id')
      or (nullif(v_patch->>'isbn','') is not null and b.isbn = v_patch->>'isbn')
      or (nullif(v_patch->>'goodreads_book_id','') is null and nullif(v_patch->>'isbn','') is null
          and lower(trim(b.title)) = lower(trim(v_patch->>'title'))
          and lower(trim(b.author)) = lower(trim(v_patch->>'author')))))
    then return 'conflict'; end if;
    execute format('insert into public.user_books (id,user_id,shelf_order,%s)
      select $1,$2,(select coalesce(max(shelf_order),0)+1 from public.user_books where user_id=$2),%s
      from jsonb_populate_record(null::public.user_books,$3) r', v_columns,v_values)
      using v_item.book_id,v_owner,v_patch;
  elsif v_sets is not null then
    if v_item.kind = 'edition' then v_sets := v_sets || ', progress_session_id = null'; end if;
    execute format('update public.user_books b set %s
      from jsonb_populate_record(null::public.user_books,$1) r where b.id=$2 and b.user_id=$3', v_sets)
      using v_patch,v_item.book_id,v_owner;
  end if;

  if p_undo then
    delete from public.personal_shelf_books where book_id = v_item.book_id
      and shelf_id in (select (j->>'id')::uuid from jsonb_array_elements(v_item.added_shelves) j);
  else
    for v_shelf in select * from jsonb_array_elements(v_item.shelf_entries) loop
      v_position := (v_shelf->>'position')::int;
      insert into public.personal_shelves(user_id,source_key,name)
        values (v_owner,v_shelf->>'key',v_shelf->>'name') on conflict (user_id,source_key) do nothing;
      select id into v_shelf_id from public.personal_shelves where user_id=v_owner and source_key=v_shelf->>'key';
      insert into public.personal_shelf_books(shelf_id,book_id,source_position)
        values (v_shelf_id,v_item.book_id,v_position) on conflict do nothing;
      if found then
        v_added := v_added || jsonb_build_object('id',v_shelf_id,'position',v_position,'name',v_shelf->>'name');
      end if;
    end loop;
  end if;
  update public.library_change_items set
    state = case when p_undo then 'undone' else 'applied' end,
    applied_at = coalesce(applied_at, now()),
    added_shelves = case when p_undo then added_shelves else v_added end
    where id = v_item.id and user_id = v_owner;
  return case when p_undo then 'undone' else 'applied' end;
end;
$$;
revoke all on function public.apply_library_change(uuid, boolean) from public, anon;
grant execute on function public.apply_library_change(uuid, boolean) to authenticated, service_role;

-- A shared reservation ledger keeps concurrent instances of the bulk tool
-- below the documented provider quota. It stores digests, not search text.
create table public.series_bulk_reservations (
  id bigint generated always as identity primary key,
  query_digest text not null,
  requested_at timestamptz not null default clock_timestamp()
);
alter table public.series_bulk_reservations enable row level security;
revoke all on public.series_bulk_reservations from public, anon, authenticated;

create function public.reserve_series_bulk_lookup(p_query text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_query text := md5(lower(trim(p_query)));
begin
  if (select auth.uid()) is null or p_query is null or length(trim(p_query)) not between 1 and 300 then
    return false;
  end if;
  perform pg_advisory_xact_lock(20261123, 15);
  delete from public.series_bulk_reservations where requested_at < v_now - interval '1 day';
  if (select count(*) from public.series_bulk_reservations) >= 160
    or (select count(*) from public.series_bulk_reservations where requested_at > v_now - interval '1 hour') >= 40
    or (select count(*) from public.series_bulk_reservations where requested_at > v_now - interval '1 minute') >= 8
    or ((select count(distinct query_digest) from public.series_bulk_reservations) >= 40
      and not exists(select 1 from public.series_bulk_reservations where query_digest = v_query)) then
    return false;
  end if;
  insert into public.series_bulk_reservations(query_digest) values (v_query);
  return true;
end;
$$;
revoke all on function public.reserve_series_bulk_lookup(text) from public, anon;
grant execute on function public.reserve_series_bulk_lookup(text) to authenticated, service_role;
