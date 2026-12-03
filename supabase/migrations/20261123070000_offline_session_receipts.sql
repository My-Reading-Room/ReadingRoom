create table public.offline_session_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  book_id uuid not null,
  session_id uuid not null,
  primary key(user_id,operation_id)
);
alter table public.offline_session_receipts enable row level security;
revoke all on public.offline_session_receipts from public,anon,authenticated;
grant select,insert on public.offline_session_receipts to authenticated;
create policy "Read own session receipts" on public.offline_session_receipts for select to authenticated
using (user_id = (select auth.uid()));
create policy "Create own session receipt" on public.offline_session_receipts for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.reading_sessions s where s.id = session_id and s.user_id = (select auth.uid())
    and s.user_book_id = book_id
));

create function public.sync_reading_session(p_operation uuid,p_book_id uuid,p_expected_updated_at timestamptz,
  p_session jsonb,p_current_page integer,p_status text,p_started_on date)
returns uuid language plpgsql set search_path = '' as $$
declare
  me uuid := auth.uid();
  old_record public.offline_session_receipts%rowtype;
  saved uuid;
begin
  if me is null or p_operation is null then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text || ':' || p_operation::text,0));
  select * into old_record from public.offline_session_receipts where user_id = me and operation_id = p_operation;
  if found then
    if old_record.book_id <> p_book_id then
      raise exception 'This queued operation refers to a different book.' using errcode = '22023';
    end if;
    return old_record.session_id;
  end if;
  saved := public.save_reading_session(p_book_id,p_expected_updated_at,p_session,p_current_page,p_status,p_started_on);
  if saved is not null then
    insert into public.offline_session_receipts values(me,p_operation,p_book_id,saved);
  end if;
  return saved;
end;
$$;
revoke all on function public.sync_reading_session(uuid,uuid,timestamptz,jsonb,integer,text,date) from public,anon,authenticated;
grant execute on function public.sync_reading_session(uuid,uuid,timestamptz,jsonb,integer,text,date) to authenticated;
