-- Batch 06: persisted, stable-identity feed reactions and first-level comments.
-- SECURITY: interim interaction visibility is restricted to the owner OR two-way
-- existing FULL shares. Batch07 must replace the legacy reciprocity predicate
-- with mutually accepted friendship, not preserve one-way access.
-- No private journal, session notes, or unpublished review content are exposed.

create or replace function public.can_interact_feed_event(
  p_owner uuid, p_book uuid, p_kind text, p_pass integer, p_session uuid
) returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and exists (select 1 from public.user_books b where b.id = p_book and b.user_id = p_owner)
    and (
      p_owner = auth.uid() or (
        exists (select 1 from public.profile_shares s
          where s.owner_id = p_owner and s.viewer_id = auth.uid() and s.access_level = 'full')
        and exists (select 1 from public.profile_shares s
          where s.owner_id = auth.uid() and s.viewer_id = p_owner and s.access_level = 'full')
      )
    )
    and (
      (p_kind = 'session' and p_session is not null and exists (
        select 1 from public.reading_sessions rs
        where rs.id = p_session and rs.user_id = p_owner
          and rs.user_book_id = p_book and rs.read_number = p_pass
      ))
      or (p_kind in ('started', 'finished') and p_session is null and p_pass between 1 and 10000)
      or (p_kind = 'review' and p_session is null and p_pass = 1
        and exists (select 1 from public.book_reviews rv where rv.book_id = p_book
          and rv.user_id = p_owner and rv.published_at is not null))
    );
$$;
revoke all on function public.can_interact_feed_event(uuid,uuid,text,integer,uuid) from public, anon;
grant execute on function public.can_interact_feed_event(uuid,uuid,text,integer,uuid) to authenticated;

create table public.feed_reactions (
  event_key text not null,
  event_kind text not null check (event_kind in ('started','session','finished','review')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.user_books(id) on delete cascade,
  read_number integer not null check (read_number between 1 and 10000),
  session_id uuid references public.reading_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '[[:alnum:][:space:][:cntrl:]]'),
  created_at timestamptz not null default now(),
  primary key (event_key,user_id,emoji),
  constraint feed_reactions_event_identity check (
    (event_kind = 'session' and session_id is not null and event_key = 'session:' || session_id::text)
    or (event_kind in ('started','finished','review') and session_id is null
      and event_key = event_kind || ':' || book_id::text || ':' || read_number::text)
  )
);
create index feed_reactions_book_event on public.feed_reactions (book_id,event_key);
alter table public.feed_reactions enable row level security;
revoke all on public.feed_reactions from public, anon, authenticated;
grant select,insert,delete on public.feed_reactions to authenticated;
create policy "See authorized feed reactions" on public.feed_reactions for select to authenticated
using (public.can_interact_feed_event(owner_id,book_id,event_kind,read_number,session_id));
create policy "Add authorized feed reaction" on public.feed_reactions for insert to authenticated
with check (user_id = (select auth.uid()) and public.can_interact_feed_event(owner_id,book_id,event_kind,read_number,session_id));
create policy "Delete own reaction" on public.feed_reactions for delete to authenticated
using (user_id = (select auth.uid()));

create table public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  event_kind text not null check (event_kind in ('started','session','finished','review')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.user_books(id) on delete cascade,
  read_number integer not null check (read_number between 1 and 10000),
  session_id uuid references public.reading_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feed_comments_event_identity check (
    (event_kind = 'session' and session_id is not null and event_key = 'session:' || session_id::text)
    or (event_kind in ('started','finished','review') and session_id is null
      and event_key = event_kind || ':' || book_id::text || ':' || read_number::text)
  )
);
create index feed_comments_event on public.feed_comments (event_key,created_at,id);
create index feed_comments_user_rate on public.feed_comments (user_id,created_at desc);
alter table public.feed_comments enable row level security;
revoke all on public.feed_comments from public, anon, authenticated;
grant select,insert,delete on public.feed_comments to authenticated;
-- Edit only text/timestamp; never permit clients to rewrite event ownership or authorship.
grant update (body, updated_at) on public.feed_comments to authenticated;
create policy "See authorized feed comments" on public.feed_comments for select to authenticated
using (public.can_interact_feed_event(owner_id,book_id,event_kind,read_number,session_id));
create policy "Add authorized feed comment" on public.feed_comments for insert to authenticated
with check (user_id = (select auth.uid()) and public.can_interact_feed_event(owner_id,book_id,event_kind,read_number,session_id));
create policy "Edit own authorized feed comment" on public.feed_comments for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and public.can_interact_feed_event(owner_id,book_id,event_kind,read_number,session_id));
create policy "Remove own feed comment" on public.feed_comments for delete to authenticated
using (user_id = (select auth.uid()));

-- Protect against single-user comment floods (not a substitute for platform abuse controls).
create or replace function public.limit_feed_comments() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from public.feed_comments
    where user_id = new.user_id and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'Too many comments. Try again later.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_feed_comments() from public, anon, authenticated;
create trigger limit_new_feed_comments before insert on public.feed_comments
for each row execute function public.limit_feed_comments();
