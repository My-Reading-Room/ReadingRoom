-- Book reviews (Cy's PR #51 reader tools, reworked) and an optional review
-- when finishing a book.
--
-- A review has no rating of its own: it shows the book's rating (one rating
-- per book, set when finishing or on the book page). Private by default;
-- "friends" shares it with accepted friends. Reviews are owner-written
-- through RLS; finish_reading_session can write one in the same transaction
-- as the finish.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

create table public.book_reviews (
  book_id uuid primary key references public.user_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 8000),
  visibility text not null default 'private' check (visibility in ('private', 'friends')),
  spoiler boolean not null default false,
  -- When it was last shared with friends (feed order); null while private.
  shared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index book_reviews_shared on public.book_reviews (shared_at desc) where visibility = 'friends';
create index book_reviews_user on public.book_reviews (user_id);

create function public.book_reviews_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.book_id <> old.book_id or new.user_id <> old.user_id) then
    raise exception 'A review stays with its book.' using errcode = '22023';
  end if;
  new.updated_at := now();
  new.shared_at := case
    when new.visibility <> 'friends' then null
    when tg_op = 'UPDATE' and old.visibility = 'friends' then old.shared_at
    else now()
  end;
  return new;
end;
$$;
revoke all on function public.book_reviews_stamp() from public, anon, authenticated;
create trigger book_reviews_stamp before insert or update on public.book_reviews
  for each row execute function public.book_reviews_stamp();

alter table public.book_reviews enable row level security;
revoke all on public.book_reviews from public, anon, authenticated;
grant select, insert, update, delete on public.book_reviews to authenticated;
grant all on public.book_reviews to service_role;
create policy "Read own and friends' shared reviews" on public.book_reviews
  for select to authenticated using (
    user_id = (select auth.uid())
    or (visibility = 'friends' and public.can_view_full(user_id))
  );
create policy "Write reviews of own books" on public.book_reviews
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid()))
  );
create policy "Edit own reviews" on public.book_reviews
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Delete own reviews" on public.book_reviews
  for delete to authenticated using (user_id = (select auth.uid()));

-- finish_reading_session gains an optional review (same rules as above).
drop function public.finish_reading_session(uuid, timestamptz, jsonb, integer, text, date, date, text, text, numeric);

create function public.finish_reading_session(
  p_book_id uuid,
  p_expected_updated_at timestamptz,
  p_session jsonb,
  p_current_page integer,
  p_status text,
  p_started_on date,
  p_finished_on date,
  p_finished_local_time text,
  p_finished_time_zone text,
  p_rating numeric,
  p_review_body text,
  p_review_visibility text,
  p_review_spoiler boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_book public.user_books%rowtype;
  v_after public.user_books%rowtype;
  v_session public.reading_sessions%rowtype;
  v_session_id uuid;
  v_history jsonb;
  v_last jsonb;
  v_expected_pass integer;
  v_started date;
  v_derived_finish timestamp without time zone;
begin
  if v_owner is null or pg_catalog.jsonb_typeof(p_session) <> 'object' then
    raise exception 'Invalid session or account.' using errcode = '22023';
  end if;
  -- Lock the book first, the same order as the session functions.
  select * into v_book from public.user_books where id = p_book_id and user_id = v_owner for update;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;
  if v_book.status not in ('reading', 'tbr') or p_status not in ('reading', 'tbr') then
    raise exception 'This book is already finished or DNF. Start a reread first.' using errcode = '22023';
  end if;
  v_session := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session - 'notes');
  if p_finished_on is null or v_session.session_date is null
     or p_finished_on < v_session.session_date
     or (v_book.started_on is not null and p_finished_on < v_book.started_on) then
    raise exception 'Completion date must be on or after the reading session and start date.' using errcode = '22023';
  end if;
  if p_finished_local_time is not null and (
       p_finished_local_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or p_finished_time_zone is null or pg_catalog.length(p_finished_time_zone) > 100
       or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_finished_time_zone)) then
    raise exception 'Completion time requires a valid local time zone.' using errcode = '22023';
  end if;
  -- The session's start and minutes decide the finish; without a start, the
  -- completion stays date-only.
  if v_session.start_local_time is null and p_finished_local_time is not null then
    raise exception 'Completion time requires a recorded session start.' using errcode = '22023';
  end if;
  if v_session.start_local_time is not null then
    v_derived_finish := (v_session.session_date + v_session.start_local_time)
      + (v_session.duration_minutes * interval '1 minute');
    if p_finished_local_time is not null and (
         p_finished_on is distinct from v_derived_finish::date
         or p_finished_local_time <> pg_catalog.to_char(v_derived_finish, 'HH24:MI')) then
      raise exception 'Completion time must equal session start plus logged minutes.' using errcode = '22023';
    end if;
  end if;
  if p_review_body is not null and (
       pg_catalog.char_length(pg_catalog.btrim(p_review_body)) not between 1 and 8000
       or coalesce(p_review_visibility, 'private') not in ('private', 'friends')) then
    raise exception 'A review needs 1 to 8,000 characters and a private or friends visibility.' using errcode = '22023';
  end if;
  if p_rating is not null and (p_rating < 0.25 or p_rating > 5 or p_rating * 4 <> pg_catalog.trunc(p_rating * 4)) then
    raise exception 'Rating must use quarter-star increments.' using errcode = '22023';
  end if;

  v_history := coalesce(v_book.read_history, '[]'::jsonb);
  if pg_catalog.jsonb_array_length(v_history) > 0 then
    v_last := v_history -> -1;
    v_expected_pass := (v_last ->> 'number')::integer;
    if v_last ->> 'status' <> 'reading' then
      raise exception 'This pass has already ended.' using errcode = '22023';
    end if;
    v_started := nullif(v_last ->> 'started_on', '')::date;
  else
    v_expected_pass := 1;
    v_started := v_book.started_on;
  end if;
  if v_expected_pass is distinct from v_session.read_number
     or (v_started is not null and p_finished_on < v_started) then
    raise exception 'Finish the current reading pass on or after its start.' using errcode = '22023';
  end if;
  if exists (select 1 from public.reading_sessions
             where user_book_id = p_book_id and user_id = v_owner and read_number = v_expected_pass
               and session_date > p_finished_on) then
    raise exception 'A later session exists in this reading pass.' using errcode = '22023';
  end if;

  -- Any failure below rolls back everything, including the session.
  v_session_id := public.save_reading_session(
    p_book_id, p_expected_updated_at, p_session, p_current_page, p_status, p_started_on);
  if v_session_id is null then return null; end if;
  select * into v_after from public.user_books where id = p_book_id and user_id = v_owner;
  v_last := coalesce(v_last, pg_catalog.jsonb_build_object('number', 1, 'started_on', v_after.started_on));
  v_last := v_last || pg_catalog.jsonb_build_object(
    'status', 'finished',
    'started_on', coalesce(v_started, v_after.started_on),
    'finished_on', p_finished_on,
    'finished_year', extract(year from p_finished_on)::integer,
    'finished_local_time', p_finished_local_time,
    'finished_time_zone', case when p_finished_local_time is null then null else p_finished_time_zone end,
    'finished_time_source', case when p_finished_local_time is null then null else 'calculated' end
  );
  if pg_catalog.jsonb_array_length(v_history) = 0 then
    v_history := pg_catalog.jsonb_build_array(v_last);
  else
    v_history := pg_catalog.jsonb_set(v_history,
      array[(pg_catalog.jsonb_array_length(v_history) - 1)::text], v_last);
  end if;
  update public.user_books
    set status = 'finished', finished_on = p_finished_on, read_history = v_history,
        rating = coalesce(p_rating, rating)
    where id = p_book_id and user_id = v_owner;
  if p_review_body is not null then
    insert into public.book_reviews (book_id, user_id, body, visibility, spoiler)
      values (p_book_id, v_owner, pg_catalog.btrim(p_review_body),
              coalesce(p_review_visibility, 'private'), coalesce(p_review_spoiler, false))
      on conflict (book_id) do update
        set body = excluded.body, visibility = excluded.visibility, spoiler = excluded.spoiler;
  end if;
  return v_session_id;
end;
$$;
revoke all on function public.finish_reading_session(
  uuid, timestamptz, jsonb, integer, text, date, date, text, text, numeric, text, text, boolean) from public, anon;
grant execute on function public.finish_reading_session(
  uuid, timestamptz, jsonb, integer, text, date, date, text, text, numeric, text, text, boolean) to authenticated, service_role;

commit;
