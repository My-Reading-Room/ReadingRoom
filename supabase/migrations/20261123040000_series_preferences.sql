create table public.series_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  series_key text not null check (char_length(series_key) between 1 and 500),
  series_name text not null check (char_length(series_name) between 1 and 500),
  status text not null default 'auto'
    check (status in ('auto', 'planned', 'in_progress', 'paused', 'not_continuing', 'caught_up')),
  hidden boolean not null default false,
  primary key (user_id, series_key)
);

alter table public.series_preferences enable row level security;
revoke all on public.series_preferences from public, anon, authenticated;
grant select, insert, update, delete on public.series_preferences to authenticated;
create policy "Manage own series preferences" on public.series_preferences
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A reader explicitly chooses which preferences to keep after changing a
-- series name or merging different names in their book records.
create function public.move_series_preference(p_source text, p_target text, p_target_name text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_reader uuid := (select auth.uid());
  v_saved public.series_preferences%rowtype;
begin
  delete from public.series_preferences
    where user_id = v_reader and series_key = p_source
    returning * into v_saved;
  if not found then return false; end if;
  insert into public.series_preferences (user_id, series_key, series_name, status, hidden)
    values (v_reader, p_target, p_target_name, v_saved.status, v_saved.hidden)
    on conflict (user_id, series_key) do update set
      series_name = excluded.series_name, status = excluded.status, hidden = excluded.hidden;
  return true;
end;
$$;
revoke all on function public.move_series_preference(text, text, text) from public, anon, authenticated;
grant execute on function public.move_series_preference(text, text, text) to authenticated;
