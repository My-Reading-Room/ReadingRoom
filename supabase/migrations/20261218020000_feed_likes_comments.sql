-- Likes and comments on the Friends feed (Cy's PR #51 feed interactions, reworked).
--
-- Feed items aren't rows: the app builds them from books, sessions and reviews.
-- A like or comment points at one item by its source:
--   session            a reading session (session_id)
--   started, finished  a reading pass of a book (book_id + read_number)
--   review             a book's review (review_id, which is the book's id)
-- Deleting the book, session or review deletes its likes and comments.
--
-- Who can see or add one: anyone who can see the item itself, which today is
-- its owner and their friends (feed_target_owner). Ending a friendship hides
-- the item, and with it the likes and comments, without deleting them.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

-- The owner of a feed item, if it exists and the signed-in reader may see it.
create function public.feed_target_owner(p_kind text, p_book uuid, p_session uuid, p_read_number integer)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.user_id
  from public.user_books b
  where b.id = p_book
    and public.can_view_full(b.user_id)
    and case p_kind
      when 'session' then p_read_number is null and exists (
        select 1 from public.reading_sessions s
        where s.id = p_session and s.user_book_id = b.id and s.user_id = b.user_id)
      when 'started' then p_session is null and p_read_number between 1 and greatest(1,
        case when pg_catalog.jsonb_typeof(b.read_history) = 'array'
             then pg_catalog.jsonb_array_length(b.read_history) else 0 end)
      when 'finished' then p_session is null and p_read_number between 1 and greatest(1,
        case when pg_catalog.jsonb_typeof(b.read_history) = 'array'
             then pg_catalog.jsonb_array_length(b.read_history) else 0 end)
      when 'review' then p_session is null and p_read_number is null and exists (
        select 1 from public.book_reviews r
        where r.book_id = b.id and (r.visibility = 'friends' or r.user_id = (select auth.uid())))
      else false
    end;
$$;
revoke all on function public.feed_target_owner(text, uuid, uuid, integer) from public, anon;
grant execute on function public.feed_target_owner(text, uuid, uuid, integer) to authenticated, service_role;

create table public.feed_likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('session', 'started', 'finished', 'review')),
  book_id uuid not null references public.user_books(id) on delete cascade,
  session_id uuid references public.reading_sessions(id) on delete cascade,
  review_id uuid references public.book_reviews(book_id) on delete cascade,
  read_number integer,
  created_at timestamptz not null default now(),
  constraint feed_likes_target check (
    (target_kind = 'session' and session_id is not null and review_id is null and read_number is null)
    or (target_kind in ('started', 'finished') and session_id is null and review_id is null and read_number >= 1)
    or (target_kind = 'review' and review_id = book_id and session_id is null and read_number is null)
  )
);
-- One like per reader per item.
create unique index feed_likes_once on public.feed_likes
  (user_id, target_kind, book_id, coalesce(session_id, book_id), coalesce(read_number, 0));
create index feed_likes_book on public.feed_likes (book_id);

create table public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('session', 'started', 'finished', 'review')),
  book_id uuid not null references public.user_books(id) on delete cascade,
  session_id uuid references public.reading_sessions(id) on delete cascade,
  review_id uuid references public.book_reviews(book_id) on delete cascade,
  read_number integer,
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint feed_comments_target check (
    (target_kind = 'session' and session_id is not null and review_id is null and read_number is null)
    or (target_kind in ('started', 'finished') and session_id is null and review_id is null and read_number >= 1)
    or (target_kind = 'review' and review_id = book_id and session_id is null and read_number is null)
  )
);
create index feed_comments_book on public.feed_comments (book_id, created_at);

alter table public.feed_likes enable row level security;
alter table public.feed_comments enable row level security;
revoke all on public.feed_likes, public.feed_comments from public, anon, authenticated;
-- No updates: a like is there or not, and a comment is deleted rather than edited.
grant select, insert, delete on public.feed_likes, public.feed_comments to authenticated;
grant all on public.feed_likes, public.feed_comments to service_role;

create policy "See likes on items you can see" on public.feed_likes
  for select to authenticated using (
    public.feed_target_owner(target_kind, book_id, session_id, read_number) is not null);
create policy "Like items you can see" on public.feed_likes
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and public.feed_target_owner(target_kind, book_id, session_id, read_number) is not null);
create policy "Remove your own likes" on public.feed_likes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "See comments on items you can see" on public.feed_comments
  for select to authenticated using (
    public.feed_target_owner(target_kind, book_id, session_id, read_number) is not null);
create policy "Comment on items you can see" on public.feed_comments
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and public.feed_target_owner(target_kind, book_id, session_id, read_number) is not null);
-- Your own comments, or any comment on your own items.
create policy "Delete your comments or comments on your items" on public.feed_comments
  for delete to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.user_books b where b.id = book_id and b.user_id = (select auth.uid())));

-- Likes and comments on the given books' items, with each person's display
-- name. A friend's item can carry comments from their other friends, whose
-- profiles the viewer can't read, so the names come from here rather than
-- from profiles. Only items the viewer can see are included (the same check
-- as the policies above).
create function public.feed_social(p_book_ids uuid[])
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
  if coalesce(pg_catalog.cardinality(p_book_ids), 0) > 1000 then
    raise exception 'Too many books at once.' using errcode = '22023';
  end if;
  return pg_catalog.jsonb_build_object(
    'likes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'target_kind', l.target_kind, 'book_id', l.book_id, 'session_id', l.session_id,
          'read_number', l.read_number, 'user_id', l.user_id, 'name', p.display_name)
        order by l.created_at, l.id)
      from public.feed_likes l
      left join public.profiles p on p.id = l.user_id
      where l.book_id = any (p_book_ids)
        and public.feed_target_owner(l.target_kind, l.book_id, l.session_id, l.read_number) is not null
    ), '[]'::jsonb),
    'comments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', c.id, 'target_kind', c.target_kind, 'book_id', c.book_id, 'session_id', c.session_id,
          'read_number', c.read_number, 'user_id', c.user_id, 'name', p.display_name,
          'body', c.body, 'created_at', c.created_at)
        order by c.created_at, c.id)
      from public.feed_comments c
      left join public.profiles p on p.id = c.user_id
      where c.book_id = any (p_book_ids)
        and public.feed_target_owner(c.target_kind, c.book_id, c.session_id, c.read_number) is not null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.feed_social(uuid[]) from public, anon;
grant execute on function public.feed_social(uuid[]) to authenticated, service_role;

commit;
