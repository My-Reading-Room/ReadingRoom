-- Reading groups (Cy's PR #51 groups, cut down): a named set of readers with
-- their own feed of posts and reading activity.
--
-- - The owner creates a group and adds people who are already their friends.
--   No invite codes, so a stranger can't get in.
-- - Members see each other's reading activity on the group page, friends or
--   not (that's what joining means), through reading_group_activity() only.
--   Group membership doesn't open anyone's library, book pages, notes or
--   reviews: can_view_full is unchanged.
-- - Members write posts. Likes and comments (feed_likes, feed_comments) now
--   also work on posts and on group members' activity.
-- - Removing a member, or a member leaving, takes their access away at once.
--
-- Also retires the old app's reading circles, which nothing uses (no rows on
-- prod or Dev, Dec 18).

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

-- Retire reading circles -------------------------------------------------------

do $$
begin
  if exists (select 1 from public.circle_members) then
    raise exception 'Reading circles have members; move them to groups before retiring circles.';
  end if;
end;
$$;
drop table public.circle_members;
drop table public.reading_circles;
drop function public.create_reading_circle();
drop function public.join_reading_circle(text);
drop function public.in_reading_circle(uuid);
drop function public.shares_reading_circle(uuid);

-- Groups -----------------------------------------------------------------------

create table public.reading_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create index reading_groups_owner on public.reading_groups (owner_id);

create table public.reading_group_members (
  group_id uuid not null references public.reading_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index reading_group_members_user on public.reading_group_members (user_id);

create table public.reading_group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.reading_groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index reading_group_posts_recent on public.reading_group_posts (group_id, created_at desc);

create function public.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.reading_group_members
    where group_id = p_group and user_id = (select auth.uid()));
$$;

create function public.is_group_owner(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.reading_groups where id = p_group and owner_id = (select auth.uid()));
$$;

-- Whether the signed-in reader and p_other are in a group together.
create function public.shares_group(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and p_other is not null and exists (
    select 1 from public.reading_group_members mine
    join public.reading_group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_other);
$$;

-- Create a group with yourself as owner and first member. At most 25 per owner.
create function public.create_reading_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_group uuid;
begin
  if v_me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  -- One owner creating groups at a time, so the cap holds.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('reading_groups:' || v_me::text, 0));
  if (select count(*) from public.reading_groups where owner_id = v_me) >= 25 then
    raise exception 'You can own up to 25 groups.' using errcode = '22023';
  end if;
  insert into public.reading_groups (owner_id, name) values (v_me, pg_catalog.btrim(p_name))
    returning id into v_group;
  insert into public.reading_group_members (group_id, user_id) values (v_group, v_me);
  return v_group;
end;
$$;

-- At most 50 members; checked on every add.
create function public.reading_group_members_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended('reading_group:' || new.group_id::text, 0));
  if (select count(*) from public.reading_group_members where group_id = new.group_id) >= 50 then
    raise exception 'A group can have up to 50 members.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.reading_group_members_cap() from public, anon, authenticated;
create trigger reading_group_members_cap before insert on public.reading_group_members
  for each row execute function public.reading_group_members_cap();

alter table public.reading_groups enable row level security;
alter table public.reading_group_members enable row level security;
alter table public.reading_group_posts enable row level security;
revoke all on public.reading_groups, public.reading_group_members, public.reading_group_posts
  from public, anon, authenticated;
-- Groups are created through create_reading_group() only.
grant select, update (name), delete on public.reading_groups to authenticated;
grant select, insert, delete on public.reading_group_members to authenticated;
grant select, insert, delete on public.reading_group_posts to authenticated;
grant all on public.reading_groups, public.reading_group_members, public.reading_group_posts to service_role;

create policy "Members see their groups" on public.reading_groups
  for select to authenticated using (public.is_group_member(id));
create policy "Owners rename their groups" on public.reading_groups
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "Owners delete their groups" on public.reading_groups
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "Members see who is in their groups" on public.reading_group_members
  for select to authenticated using (public.is_group_member(group_id));
create policy "Owners add their friends" on public.reading_group_members
  for insert to authenticated with check (
    public.is_group_owner(group_id) and public.are_friends(user_id));
-- Members leave; owners remove others. An owner deletes the group instead of leaving it.
create policy "Leave, or remove members of your group" on public.reading_group_members
  for delete to authenticated using (
    (user_id = (select auth.uid()) and not public.is_group_owner(group_id))
    or (public.is_group_owner(group_id) and user_id <> (select auth.uid())));

create policy "Members read group posts" on public.reading_group_posts
  for select to authenticated using (public.is_group_member(group_id));
create policy "Members post in their groups" on public.reading_group_posts
  for insert to authenticated with check (
    user_id = (select auth.uid()) and public.is_group_member(group_id));
create policy "Delete your posts, or any post in your group" on public.reading_group_posts
  for delete to authenticated using (
    user_id = (select auth.uid()) or public.is_group_owner(group_id));

-- Your groups, with member counts.
create function public.my_reading_groups()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', g.id, 'name', g.name, 'owner_id', g.owner_id,
      'member_count', (select count(*) from public.reading_group_members c where c.group_id = g.id))
    order by g.name, g.id), '[]'::jsonb)
  from public.reading_groups g
  join public.reading_group_members m on m.group_id = g.id and m.user_id = (select auth.uid());
$$;

-- One group and its members' names, or null if you aren't a member. Members
-- who aren't your friends show here by display name only.
create function public.reading_group_details(p_group uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', g.id, 'name', g.name, 'owner_id', g.owner_id,
    'members', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', m.user_id, 'name', coalesce(p.display_name, 'Reader'), 'added_at', m.added_at)
        order by m.user_id <> g.owner_id, p.display_name, m.user_id)
      from public.reading_group_members m
      left join public.profiles p on p.id = m.user_id
      where m.group_id = g.id))
  from public.reading_groups g
  where g.id = p_group and public.is_group_member(g.id);
$$;

-- The group feed's reading activity: members' started/finished books and
-- sessions, with only the fields the feed shows (no notes, reviews or
-- progress details). Nothing if you aren't a member.
create function public.reading_group_activity(p_group uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.is_group_member(p_group) then null else pg_catalog.jsonb_build_object(
    'books', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', b.id, 'user_id', b.user_id, 'title', b.title, 'author', b.author,
          'cover_url', b.cover_url, 'status', b.status, 'started_on', b.started_on,
          'finished_on', b.finished_on, 'read_history', b.read_history, 'rating', b.rating))
      from public.library_books b
      join public.reading_group_members m on m.user_id = b.user_id and m.group_id = p_group
      where b.started_on is not null
         or (pg_catalog.jsonb_typeof(b.read_history) = 'array' and pg_catalog.jsonb_array_length(b.read_history) > 0)
    ), '[]'::jsonb),
    'sessions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', s.id, 'user_id', s.user_id, 'user_book_id', s.user_book_id,
          'session_date', s.session_date, 'duration_minutes', s.duration_minutes,
          'activity_mode', s.activity_mode, 'start_local_time', s.start_local_time,
          'read_number', s.read_number))
      from public.reading_sessions s
      join public.reading_group_members m on m.user_id = s.user_id and m.group_id = p_group
    ), '[]'::jsonb)
  ) end;
$$;

revoke all on function public.is_group_member(uuid), public.is_group_owner(uuid), public.shares_group(uuid),
  public.create_reading_group(text), public.my_reading_groups(), public.reading_group_details(uuid),
  public.reading_group_activity(uuid) from public, anon;
grant execute on function public.is_group_member(uuid), public.is_group_owner(uuid), public.shares_group(uuid),
  public.create_reading_group(text), public.my_reading_groups(), public.reading_group_details(uuid),
  public.reading_group_activity(uuid) to authenticated, service_role;

-- Likes and comments on posts and on group members' activity -------------------

drop policy "See likes on items you can see" on public.feed_likes;
drop policy "Like items you can see" on public.feed_likes;
drop policy "See comments on items you can see" on public.feed_comments;
drop policy "Comment on items you can see" on public.feed_comments;
drop policy "Delete your comments or comments on your items" on public.feed_comments;
drop function public.feed_social(uuid[]);
drop function public.feed_target_owner(text, uuid, uuid, integer);

alter table public.feed_likes
  add column post_id uuid references public.reading_group_posts(id) on delete cascade,
  alter column book_id drop not null,
  drop constraint feed_likes_target_kind_check,
  add constraint feed_likes_target_kind_check
    check (target_kind in ('session', 'started', 'finished', 'review', 'group_post')),
  drop constraint feed_likes_target,
  add constraint feed_likes_target check (
    (target_kind = 'group_post' and post_id is not null and book_id is null
       and session_id is null and review_id is null and read_number is null)
    or (target_kind <> 'group_post' and post_id is null and book_id is not null and (
      (target_kind = 'session' and session_id is not null and review_id is null and read_number is null)
      or (target_kind in ('started', 'finished') and session_id is null and review_id is null and read_number >= 1)
      or (target_kind = 'review' and review_id = book_id and session_id is null and read_number is null))));
alter table public.feed_comments
  add column post_id uuid references public.reading_group_posts(id) on delete cascade,
  alter column book_id drop not null,
  drop constraint feed_comments_target_kind_check,
  add constraint feed_comments_target_kind_check
    check (target_kind in ('session', 'started', 'finished', 'review', 'group_post')),
  drop constraint feed_comments_target,
  add constraint feed_comments_target check (
    (target_kind = 'group_post' and post_id is not null and book_id is null
       and session_id is null and review_id is null and read_number is null)
    or (target_kind <> 'group_post' and post_id is null and book_id is not null and (
      (target_kind = 'session' and session_id is not null and review_id is null and read_number is null)
      or (target_kind in ('started', 'finished') and session_id is null and review_id is null and read_number >= 1)
      or (target_kind = 'review' and review_id = book_id and session_id is null and read_number is null))));

drop index public.feed_likes_once;
create unique index feed_likes_once on public.feed_likes
  (user_id, target_kind, coalesce(book_id, post_id), coalesce(session_id, book_id, post_id), coalesce(read_number, 0));
create index feed_likes_post on public.feed_likes (post_id) where post_id is not null;
create index feed_comments_post on public.feed_comments (post_id, created_at) where post_id is not null;

-- The owner of a feed item (a post's author), if it exists and the signed-in
-- reader may see it:
--   activity (session, started, finished): its owner, their friends, and
--     anyone in a group with them;
--   review: its owner and, if shared, their friends (groups don't widen it);
--   group_post: members of the post's group.
create function public.feed_item_owner(
  p_kind text, p_book uuid, p_session uuid, p_read_number integer, p_post uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'group_post' then (
      select gp.user_id from public.reading_group_posts gp
      where gp.id = p_post and p_book is null and public.is_group_member(gp.group_id))
    else (
      select b.user_id
      from public.user_books b
      where p_post is null and b.id = p_book
        and case p_kind
          when 'session' then p_read_number is null
            and (public.can_view_full(b.user_id) or public.shares_group(b.user_id))
            and exists (
              select 1 from public.reading_sessions s
              where s.id = p_session and s.user_book_id = b.id and s.user_id = b.user_id)
          when 'started' then p_session is null
            and (public.can_view_full(b.user_id) or public.shares_group(b.user_id))
            and p_read_number between 1 and greatest(1,
              case when pg_catalog.jsonb_typeof(b.read_history) = 'array'
                   then pg_catalog.jsonb_array_length(b.read_history) else 0 end)
          when 'finished' then p_session is null
            and (public.can_view_full(b.user_id) or public.shares_group(b.user_id))
            and p_read_number between 1 and greatest(1,
              case when pg_catalog.jsonb_typeof(b.read_history) = 'array'
                   then pg_catalog.jsonb_array_length(b.read_history) else 0 end)
          when 'review' then p_session is null and p_read_number is null
            and public.can_view_full(b.user_id)
            and exists (
              select 1 from public.book_reviews r
              where r.book_id = b.id and (r.visibility = 'friends' or r.user_id = (select auth.uid())))
          else false
        end)
  end;
$$;
revoke all on function public.feed_item_owner(text, uuid, uuid, integer, uuid) from public, anon;
grant execute on function public.feed_item_owner(text, uuid, uuid, integer, uuid) to authenticated, service_role;

create policy "See likes on items you can see" on public.feed_likes
  for select to authenticated using (
    public.feed_item_owner(target_kind, book_id, session_id, read_number, post_id) is not null);
create policy "Like items you can see" on public.feed_likes
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and public.feed_item_owner(target_kind, book_id, session_id, read_number, post_id) is not null);

create policy "See comments on items you can see" on public.feed_comments
  for select to authenticated using (
    public.feed_item_owner(target_kind, book_id, session_id, read_number, post_id) is not null);
create policy "Comment on items you can see" on public.feed_comments
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and public.feed_item_owner(target_kind, book_id, session_id, read_number, post_id) is not null);
-- Your own comments, or any comment on your own items (including your posts).
create policy "Delete your comments or comments on your items" on public.feed_comments
  for delete to authenticated using (
    user_id = (select auth.uid())
    or public.feed_item_owner(target_kind, book_id, session_id, read_number, post_id) = (select auth.uid()));

-- Likes and comments on the given books' items and posts, with display names.
-- Only items the viewer can see are included (the same check as the policies).
create function public.feed_social(p_book_ids uuid[], p_post_ids uuid[] default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
          'read_number', l.read_number, 'post_id', l.post_id, 'user_id', l.user_id, 'name', p.display_name)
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
          'body', c.body, 'created_at', c.created_at)
        order by c.created_at, c.id)
      from public.feed_comments c
      left join public.profiles p on p.id = c.user_id
      where (c.book_id = any (p_book_ids) or c.post_id = any (p_post_ids))
        and public.feed_item_owner(c.target_kind, c.book_id, c.session_id, c.read_number, c.post_id) is not null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.feed_social(uuid[], uuid[]) from public, anon;
grant execute on function public.feed_social(uuid[], uuid[]) to authenticated, service_role;

commit;
