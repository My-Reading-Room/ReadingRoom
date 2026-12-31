-- Friend and group size limits (#87). The feed is built from you plus your
-- friends (or a group's members), so capping both keeps every feed bounded
-- however many readers sign up.
-- - A reader can have at most 150 accepted friends. Checked whenever a
--   friendship becomes accepted, for both people, whatever the path.
-- - A group can have at most 30 members (was 50).
-- Both raise 22023; the app shows the message with the reason for the limit
-- (src/lib/social-limits.ts keeps the same numbers).

begin;

do $$
begin
  if exists (
    select 1 from (
      select user_low as reader from public.friendships where state = 'accepted'
      union all
      select user_high from public.friendships where state = 'accepted'
    ) f group by reader having count(*) > 150
  ) then
    raise exception 'A reader already has more than 150 friends; decide what to do before adding the limit.';
  end if;
  if exists (
    select 1 from public.reading_group_members group by group_id having count(*) > 30
  ) then
    raise exception 'A group already has more than 30 members; decide what to do before lowering the limit.';
  end if;
end;
$$;

-- Friends ----------------------------------------------------------------------

create function public.friendships_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reader uuid;
begin
  if new.state <> 'accepted' or (tg_op = 'UPDATE' and old.state = 'accepted') then
    return new;
  end if;
  -- Lock both readers, always lower id first (user_low < user_high), so two
  -- accepts at once can't both slip under the limit or deadlock.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('friendships:' || new.user_low::text, 0));
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('friendships:' || new.user_high::text, 0));
  foreach v_reader in array array[new.user_low, new.user_high] loop
    if (
      select count(*) from public.friendships f
      where f.state = 'accepted'
        and v_reader in (f.user_low, f.user_high)
        and (f.user_low, f.user_high) <> (new.user_low, new.user_high)
    ) >= 150 then
      raise exception 'One of you already has 150 friends, the most a reader can have.'
        using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.friendships_cap() from public, anon, authenticated;
create trigger friendships_cap before insert or update of state on public.friendships
  for each row execute function public.friendships_cap();

-- Groups -----------------------------------------------------------------------

create or replace function public.reading_group_members_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('reading_group:' || new.group_id::text, 0));
  if (select count(*) from public.reading_group_members where group_id = new.group_id) >= 30 then
    raise exception 'A group can have up to 30 members.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.reading_group_members_cap() from public, anon, authenticated;

commit;
