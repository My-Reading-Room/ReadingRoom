-- Batch 09: replace the Batch 04 completion RPC with a provenance-correct
-- version that requires derived completion time to match session start + minutes.
-- Preserves the same signature, owner checks, atomicity and quarter-star review rules.
-- Apply after the Batch 08 migration. No existing reading history is rewritten.
create or replace function public.finish_reading_session(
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
  p_review_publish boolean,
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
  v_review text := nullif(pg_catalog.btrim(p_review_body), '');
  v_derived_finish timestamp without time zone;
begin
  if v_owner is null or pg_catalog.jsonb_typeof(p_session) <> 'object' then
    raise exception 'Invalid session or account.' using errcode = '22023';
  end if;
  -- Always lock the parent first, matching save/edit/delete session lock order.
  select * into v_book from public.user_books
    where id = p_book_id and user_id = v_owner for update;
  if not found then return null; end if;
  if v_book.updated_at is distinct from p_expected_updated_at then
    raise exception 'The book or its sessions changed. Refresh and try again.' using errcode = '40001';
  end if;
  if v_book.status not in ('reading', 'tbr') or p_status not in ('reading', 'tbr') then
    raise exception 'This book is already finished or DNF. Start a reread first.' using errcode = '22023';
  end if;
  v_session := pg_catalog.jsonb_populate_record(null::public.reading_sessions, p_session);
  if p_finished_on is null or v_session.session_date is null or
     p_finished_on < v_session.session_date or
     (v_book.started_on is not null and p_finished_on < v_book.started_on) then
    raise exception 'Completion date must be on or after the reading session and start date.' using errcode = '22023';
  end if;
  if p_finished_local_time is not null and
     (p_finished_local_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or
      p_finished_time_zone is null or pg_catalog.length(p_finished_time_zone) > 100 or
      not exists(select 1 from pg_catalog.pg_timezone_names where name=p_finished_time_zone)) then
    raise exception 'Completion time requires a valid local time zone.' using errcode = '22023';
  end if;
  -- A local start time and recorded minutes, not a separately typed finish,
  -- determine the timeline. Zero/unknown start leaves time/date-only provenance.
  if v_session.start_local_time is null and p_finished_local_time is not null then
    raise exception 'Completion time requires a recorded session start.' using errcode='22023';
  end if;
  if v_session.start_local_time is not null then
    v_derived_finish := (v_session.session_date + v_session.start_local_time)
      + (v_session.duration_minutes * interval '1 minute');
    if p_finished_local_time is not null and
       (p_finished_on is distinct from v_derived_finish::date or
        p_finished_local_time <> pg_catalog.to_char(v_derived_finish, 'HH24:MI')) then
      raise exception 'Completion time must equal session start plus logged minutes.' using errcode='22023';
    end if;
  end if;
  if p_rating is not null and (p_rating < 0.25 or p_rating > 5 or p_rating*4 <> pg_catalog.trunc(p_rating*4)) then
    raise exception 'Rating must use quarter-star increments.' using errcode = '22023';
  end if;
  if pg_catalog.length(v_review) > 8000 or (p_review_publish and v_review is null) then
    raise exception 'A published review must contain 1-8000 characters.' using errcode = '22023';
  end if;
  v_history := coalesce(v_book.read_history, '[]'::jsonb);
  if pg_catalog.jsonb_array_length(v_history) > 0 then
    v_last := v_history -> -1;
    v_expected_pass := (v_last ->> 'number')::integer;
    if v_last ->> 'status' <> 'reading' then
      raise exception 'This pass has already ended.' using errcode = '22023';
    end if;
    v_started := nullif(v_last ->> 'started_on','')::date;
  else
    v_expected_pass := 1;
    v_started := v_book.started_on;
  end if;
  if v_expected_pass is distinct from v_session.read_number or
      (v_started is not null and p_finished_on < v_started) then
    raise exception 'Finish the current reading pass on or after its start.' using errcode = '22023';
  end if;
  if exists(select 1 from public.reading_sessions
      where user_book_id=p_book_id and user_id=v_owner and read_number=v_expected_pass
        and session_date>p_finished_on) then
    raise exception 'A later session exists in this reading pass.' using errcode = '22023';
  end if;

  -- A failed insert/update below rolls back *everything*, including the session.
  v_session_id := public.save_reading_session(
    p_book_id, p_expected_updated_at, p_session, p_current_page, p_status, p_started_on
  );
  if v_session_id is null then return null; end if;
  select * into v_after from public.user_books where id=p_book_id and user_id=v_owner;
  v_last := coalesce(v_last, pg_catalog.jsonb_build_object(
    'number', 1, 'started_on', v_after.started_on
  ));
  v_last := v_last || pg_catalog.jsonb_build_object(
    'status', 'finished', 'started_on', coalesce(v_started, v_after.started_on),
    'finished_on', p_finished_on, 'finished_year', extract(year from p_finished_on)::integer,
    'finished_local_time', p_finished_local_time,
    'finished_time_zone', case when p_finished_local_time is null then null else p_finished_time_zone end,
    'finished_time_source', case when p_finished_local_time is null then null else 'calculated' end
  );
  if pg_catalog.jsonb_array_length(v_history) = 0 then
    v_history := pg_catalog.jsonb_build_array(v_last);
  else
    v_history := pg_catalog.jsonb_set(v_history,
      array[(pg_catalog.jsonb_array_length(v_history)-1)::text], v_last);
  end if;
  update public.user_books
    set status='finished', finished_on=p_finished_on, read_history=v_history,
        rating=coalesce(p_rating, rating)
    where id=p_book_id and user_id=v_owner;
  if v_review is not null then
    insert into public.book_reviews (book_id,user_id,body,rating,spoiler,published_at,updated_at)
      values (p_book_id,v_owner,v_review,p_rating,coalesce(p_review_spoiler,false),
              case when p_review_publish then now() else null end, now())
      on conflict (book_id) do update set
        body=excluded.body, rating=excluded.rating, spoiler=excluded.spoiler,
        published_at=excluded.published_at, updated_at=excluded.updated_at
      where public.book_reviews.user_id=v_owner;
  end if;
  return v_session_id;
end;
$$;
revoke all on function public.finish_reading_session(
  uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean
) from public,anon,authenticated;
grant execute on function public.finish_reading_session(
  uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean
) to authenticated;
