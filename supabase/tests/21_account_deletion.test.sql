-- Account deletion (#16): deleting a reader's auth.users row (what the
-- server's admin deleteUser does) removes everything of theirs and nothing of
-- anyone else's, apart from groups they own.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- a has something in every table; b is a's friend, in a's group, and keeps their own things.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, now(), '{}', now(), now()
from (values ('21a00000-0000-4000-8000-00000000000a'::uuid, 'a@delete21.test'),
             ('21b00000-0000-4000-8000-00000000000b'::uuid, 'b@delete21.test')) u(id, email);
insert into public.friendships (user_low, user_high, requested_by, state) values
  ('21a00000-0000-4000-8000-00000000000a', '21b00000-0000-4000-8000-00000000000b', '21a00000-0000-4000-8000-00000000000a', 'accepted');
insert into public.works (id, title) values ('21eeeeee-0000-4000-8000-000000000001', 'Deletion work');
insert into public.editions (id, work_id, title) values
  ('21eeeeee-1111-4000-8000-000000000001', '21eeeeee-0000-4000-8000-000000000001', 'Deletion edition');
insert into public.user_books (id, user_id, edition_id, status) values
  ('21a00000-1111-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', '21eeeeee-1111-4000-8000-000000000001', 'reading'),
  ('21b00000-1111-4000-8000-000000000001', '21b00000-0000-4000-8000-00000000000b', '21eeeeee-1111-4000-8000-000000000001', 'reading');
insert into public.reading_sessions (id, user_id, user_book_id, duration_minutes, log_type, activity_mode) values
  ('21a00000-2222-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', '21a00000-1111-4000-8000-000000000001', 30, 'time_only', 'reading'),
  ('21b00000-2222-4000-8000-000000000001', '21b00000-0000-4000-8000-00000000000b', '21b00000-1111-4000-8000-000000000001', 20, 'time_only', 'reading');
insert into public.book_private_notes (book_id, user_id, note) values
  ('21a00000-1111-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 'a''s private note');
insert into public.reading_session_private_notes (session_id, user_id, note) values
  ('21a00000-2222-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 'a''s session note');
insert into public.book_reviews (book_id, user_id, body, visibility) values
  ('21a00000-1111-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 'a''s review', 'friends');
insert into public.reader_shelves (id, user_id, name) values
  ('21a00000-3333-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 'a''s shelf');
insert into public.reader_shelf_books (shelf_id, book_id, user_id) values
  ('21a00000-3333-4000-8000-000000000001', '21a00000-1111-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a');
insert into public.reading_plans (book_id, user_id, minutes_per_day) values
  ('21a00000-1111-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 20);
insert into public.reading_goals (user_id, year) values ('21a00000-0000-4000-8000-00000000000a', 2027);
insert into public.reading_groups (id, owner_id, name) values
  ('21a00000-4444-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a', 'a''s group');
insert into public.reading_group_members (group_id, user_id) values
  ('21a00000-4444-4000-8000-000000000001', '21a00000-0000-4000-8000-00000000000a'),
  ('21a00000-4444-4000-8000-000000000001', '21b00000-0000-4000-8000-00000000000b');
insert into public.reading_group_posts (group_id, user_id, body) values
  ('21a00000-4444-4000-8000-000000000001', '21b00000-0000-4000-8000-00000000000b', 'b''s post in a''s group');
-- Likes and comments both ways, on each other's sessions.
insert into public.feed_likes (user_id, target_kind, book_id, session_id) values
  ('21a00000-0000-4000-8000-00000000000a', 'session', '21b00000-1111-4000-8000-000000000001', '21b00000-2222-4000-8000-000000000001'),
  ('21b00000-0000-4000-8000-00000000000b', 'session', '21a00000-1111-4000-8000-000000000001', '21a00000-2222-4000-8000-000000000001');
insert into public.feed_comments (user_id, target_kind, book_id, session_id, body) values
  ('21a00000-0000-4000-8000-00000000000a', 'session', '21b00000-1111-4000-8000-000000000001', '21b00000-2222-4000-8000-000000000001', 'a on b'),
  ('21b00000-0000-4000-8000-00000000000b', 'session', '21a00000-1111-4000-8000-000000000001', '21a00000-2222-4000-8000-000000000001', 'b on a');
insert into public.reading_challenges (creator_id, opponent_id, kind, year, target, start_date) values
  ('21a00000-0000-4000-8000-00000000000a', '21b00000-0000-4000-8000-00000000000b', 'books_per_year', 2027, 10, current_date);
insert into public.friend_invite_codes (owner_id, invite_code) values
  ('21a00000-0000-4000-8000-00000000000a', '21A0000000000000000000000000000A');
insert into public.friend_email_requests (requester_id, email) values
  ('21a00000-0000-4000-8000-00000000000a', 'someone@delete21.test');
-- The retired share invite a once redeemed: this used to block the delete.
insert into public.profile_share_invites (owner_id, invite_code, access_level, redeemed_by) values
  ('21b00000-0000-4000-8000-00000000000b', '21b0000000000000000b', 'full', '21a00000-0000-4000-8000-00000000000a');

select lives_ok($$ delete from auth.users where id = '21a00000-0000-4000-8000-00000000000a' $$,
  'a reader who redeemed an old share invite can be deleted');

-- Every public column that points at auth.users: no row still names a.
create temp table leftovers (place text, n bigint);
do $$
declare r record; n bigint;
begin
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.connamespace = 'public'::regnamespace
  loop
    execute format('select count(*) from %s where %I = %L', r.tbl, r.col, '21a00000-0000-4000-8000-00000000000a') into n;
    if n > 0 then insert into leftovers values (r.tbl || '.' || r.col, n); end if;
  end loop;
end;
$$;
select is((select array_agg(place) from leftovers), null, 'no row anywhere still refers to the deleted reader');
select is((select count(*)::int from public.reading_session_private_notes where session_id = '21a00000-2222-4000-8000-000000000001'), 0,
  'their private notes are gone with their sessions');
select is((select count(*)::int from public.feed_comments where session_id = '21a00000-2222-4000-8000-000000000001'), 0,
  'comments others left on their activity are gone with it');
select is((select count(*)::int from public.reading_groups where id = '21a00000-4444-4000-8000-000000000001'), 0,
  'a group they owned is deleted, with its posts');
select is((select redeemed_by from public.profile_share_invites where invite_code = '21b0000000000000000b'), null,
  'the old invite they redeemed stays with its owner, unlinked');

-- b keeps what is b's.
select is((select count(*)::int from public.user_books where user_id = '21b00000-0000-4000-8000-00000000000b')
        + (select count(*)::int from public.reading_sessions where user_id = '21b00000-0000-4000-8000-00000000000b')
        + (select count(*)::int from public.profiles where id = '21b00000-0000-4000-8000-00000000000b'), 3,
  'their friend keeps their own books, sessions and profile');
select is((select count(*)::int from public.editions where id = '21eeeeee-1111-4000-8000-000000000001'), 1,
  'the shared catalog is untouched');

select * from finish();
rollback;
