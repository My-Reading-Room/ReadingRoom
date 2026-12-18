-- Reading-pace planner (Cy's PR #51 reader tools, reworked): per book, how
-- many minutes a day the reader plans to read and an optional finish-by date.
-- Owner-only; friends who can see the book never see its plan.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

create table public.reading_plans (
  book_id uuid primary key references public.user_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  minutes_per_day integer not null check (minutes_per_day between 1 and 1440),
  finish_by date,
  activity_mode text not null default 'reading'
    check (activity_mode in ('reading', 'audiobook', 'read_listen')),
  updated_at timestamptz not null default now()
);
create index reading_plans_user on public.reading_plans (user_id);

alter table public.reading_plans enable row level security;
revoke all on public.reading_plans from public, anon, authenticated;
grant select, insert, update, delete on public.reading_plans to authenticated;
grant all on public.reading_plans to service_role;
create policy "Read own reading plans" on public.reading_plans
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Plan own books" on public.reading_plans
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid()))
  );
create policy "Change own reading plans" on public.reading_plans
  for update to authenticated using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid()))
  );
create policy "Delete own reading plans" on public.reading_plans
  for delete to authenticated using (user_id = (select auth.uid()));

commit;
