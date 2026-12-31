-- Friend (150) and group member (30) limits, whatever the path.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- Reader n of this test: n = 0 is "a", who fills up; 1..153 are the others.
create function pg_temp.r(n int) returns uuid language sql immutable as $$
  select ('16000000-0000-4000-8000-' || pg_catalog.lpad(n::text, 12, '0'))::uuid
$$;
grant execute on function pg_temp.r(int) to authenticated;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', pg_temp.r(n), 'authenticated', 'authenticated',
  'r' || n || '@limits.test', '{}', now(), now()
from generate_series(0, 153) n;

-- a gets 150 friends: readers 1..150.
insert into public.friendships (user_low, user_high, requested_by, state)
select pg_temp.r(0), pg_temp.r(n), pg_temp.r(0), 'accepted' from generate_series(1, 150) n;
select is((select count(*)::int from public.friendships where user_low = pg_temp.r(0) and state = 'accepted'), 150,
  'a reader can reach 150 friends');

select throws_ok($$ insert into public.friendships (user_low, user_high, requested_by, state)
  values (pg_temp.r(0), pg_temp.r(151), pg_temp.r(0), 'accepted') $$,
  '22023', 'One of you already has 150 friends, the most a reader can have.', 'the 151st friend is refused');

-- Through the app's path: 152 asks a, a accepts.
insert into public.friendships (user_low, user_high, requested_by, state)
  values (pg_temp.r(0), pg_temp.r(152), pg_temp.r(152), 'pending');
select pg_temp.sign_in(pg_temp.r(0));
select throws_ok($$ select public.friendship_action(pg_temp.r(152), 'accept') $$,
  '22023', null, 'accepting a request past the limit is refused');

-- ...and when the other side is the full one: a asks 153, 153 accepts.
reset role;
insert into public.friendships (user_low, user_high, requested_by, state)
  values (pg_temp.r(0), pg_temp.r(153), pg_temp.r(0), 'pending');
select pg_temp.sign_in(pg_temp.r(153));
select throws_ok($$ select public.friendship_action(pg_temp.r(0), 'accept') $$,
  '22023', null, 'the limit holds for the person who is full, not just the one accepting');

reset role;
select lives_ok($$ update public.friendships set state = 'accepted', updated_at = now()
  where user_low = pg_temp.r(0) and user_high = pg_temp.r(1) $$,
  'saving an existing friendship again is not a new friend');

-- Unfriending makes room.
select pg_temp.sign_in(pg_temp.r(0));
select lives_ok($$ select public.friendship_action(pg_temp.r(150), 'unfriend') $$, 'a unfriends one reader');
select lives_ok($$ select public.friendship_action(pg_temp.r(152), 'accept') $$, '...and can accept a new friend');

-- Groups: 30 members at most. a owns a group with themself and 29 friends.
reset role;
insert into public.reading_groups (id, owner_id, name) values ('16eeeeee-0000-4000-8000-000000000001', pg_temp.r(0), 'Full group');
insert into public.reading_group_members (group_id, user_id)
select '16eeeeee-0000-4000-8000-000000000001', pg_temp.r(n) from generate_series(0, 29) n;
select is((select count(*)::int from public.reading_group_members where group_id = '16eeeeee-0000-4000-8000-000000000001'), 30,
  'a group can reach 30 members');
select pg_temp.sign_in(pg_temp.r(0));
select throws_ok($$ insert into public.reading_group_members (group_id, user_id)
  values ('16eeeeee-0000-4000-8000-000000000001', pg_temp.r(30)) $$,
  '22023', 'A group can have up to 30 members.', 'the owner can''t add a 31st member');

select * from finish();
rollback;
