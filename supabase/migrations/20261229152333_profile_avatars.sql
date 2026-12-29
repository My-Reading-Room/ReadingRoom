-- Animal avatars (redesign step 6). Readers pick an animal; anyone who has not
-- picked keeps their initials (avatar is null), so nobody is given an animal
-- they did not choose.
--
-- The database checks only the format (a short lowercase name). The list of
-- animals lives in src/lib/avatars.ts: saveAvatar() accepts only those, and the
-- app shows initials for anything else, so a new animal needs no migration.
--
-- Writes: the existing "Edit own profile" policy (id = auth.uid()) and the
-- table-level UPDATE grant already limit readers to their own avatar.
-- Reads: friends see it through my_friendships(); group members and people
-- who like or comment are not always friends, so reading_group_details() and
-- feed_social() return it next to the name they already return.

begin;

alter table public.profiles add column avatar text
  constraint profiles_avatar_check check (avatar ~ '^[a-z]{1,20}$');

-- The returned columns change, so this function must be dropped first.
drop function public.my_friendships();
create function public.my_friendships()
returns table (other_id uuid, display_name text, avatar text, state text,
  requested_by uuid, blocked_by uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.other_id, coalesce(nullif(p.display_name, ''), 'Reader'), p.avatar, f.state,
    f.requested_by, f.blocked_by, f.created_at
  from public.friendships f
  cross join lateral (select case when f.user_low = (select auth.uid())
    then f.user_high else f.user_low end as other_id) o
  join public.profiles p on p.id = o.other_id
  where (select auth.uid()) in (f.user_low, f.user_high)
  order by (f.state = 'pending') desc, f.created_at desc;
$$;
revoke all on function public.my_friendships() from public, anon;
grant execute on function public.my_friendships() to authenticated, service_role;

-- Unchanged from 20261218030000_reading_groups.sql except 'avatar' per member.
create or replace function public.reading_group_details(p_group uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'id', g.id, 'name', g.name, 'owner_id', g.owner_id,
    'members', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', m.user_id, 'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar,
          'added_at', m.added_at)
        order by m.user_id <> g.owner_id, p.display_name, m.user_id)
      from public.reading_group_members m
      left join public.profiles p on p.id = m.user_id
      where m.group_id = g.id))
  from public.reading_groups g
  where g.id = p_group and public.is_group_member(g.id);
$$;

-- Unchanged from 20261218030000_reading_groups.sql except 'avatar' on likes and comments.
create or replace function public.feed_social(p_book_ids uuid[], p_post_ids uuid[] default '{}')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_book_ids), 0) + coalesce(pg_catalog.cardinality(p_post_ids), 0) > 1000 then
    raise exception 'Too many items at once.' using errcode = '22023';
  end if;
  return pg_catalog.jsonb_build_object(
    'likes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'target_kind', l.target_kind, 'book_id', l.book_id, 'session_id', l.session_id,
          'read_number', l.read_number, 'post_id', l.post_id, 'user_id', l.user_id, 'name', p.display_name,
          'avatar', p.avatar)
        order by l.created_at, l.id)
      from public.feed_likes l
      left join public.profiles p on p.id = l.user_id
      where (l.book_id = any (p_book_ids) or l.post_id = any (p_post_ids))
        and public.feed_item_owner(l.target_kind, l.book_id, l.session_id, l.read_number, l.post_id) is not null
    ), '[]'::jsonb),
    'comments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', c.id, 'target_kind', c.target_kind, 'book_id', c.book_id, 'session_id', c.session_id,
          'read_number', c.read_number, 'post_id', c.post_id, 'user_id', c.user_id, 'name', p.display_name,
          'avatar', p.avatar, 'body', c.body, 'created_at', c.created_at)
        order by c.created_at, c.id)
      from public.feed_comments c
      left join public.profiles p on p.id = c.user_id
      where (c.book_id = any (p_book_ids) or c.post_id = any (p_post_ids))
        and public.feed_item_owner(c.target_kind, c.book_id, c.session_id, c.read_number, c.post_id) is not null
    ), '[]'::jsonb)
  );
end;
$$;

commit;
