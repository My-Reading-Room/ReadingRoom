-- Shelf items: a reader saves only their own; only short lowercase names and the
-- three amounts are accepted; a shelf saved before items existed is left alone.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '{}', now(), now()
from (values ('b2000000-0000-4000-8000-000000000001'::uuid, 'a@shelf.test'),
             ('b2000000-0000-4000-8000-000000000002'::uuid, 'b@shelf.test')) u(id, email);
insert into public.shelf_settings (user_id, decor) values
  ('b2000000-0000-4000-8000-000000000001', 'plant'),
  ('b2000000-0000-4000-8000-000000000002', 'minimal');

select pg_temp.sign_in('b2000000-0000-4000-8000-000000000001');
select is((select decor_items from public.shelf_settings), null, 'nothing is chosen for an existing shelf');
select is((select decor_amount from public.shelf_settings), 'some', '...and the amount starts at some');
select lives_ok($$ update public.shelf_settings set decor_items = '{catblack,candle}', decor_amount = 'lots' $$,
  'a reader saves several items');
select is((select decor_items from public.shelf_settings), array['catblack', 'candle'], '...and they are kept');
select lives_ok($$ update public.shelf_settings set decor_items = '{}' $$, 'an empty list (just books) is allowed');
select throws_ok($$ update public.shelf_settings set decor_items = '{../cat}' $$, '23514', null, 'a path is rejected');
select throws_ok($$ update public.shelf_settings set decor_items = '{cat,Candle}' $$, '23514', null, 'capitals are rejected');
select throws_ok($$ update public.shelf_settings set decor_items = array['cat', null] $$, '23514', null, 'an empty slot is rejected');
select throws_ok($$ update public.shelf_settings set decor_items = array_fill('cat'::text, array[101]) $$,
  '23514', null, 'a list that is too long is rejected');
select throws_ok($$ update public.shelf_settings set decor_amount = 'loads' $$, '23514', null, 'an unknown amount is rejected');

-- Row security hides the other reader's row, so this updates nothing.
update public.shelf_settings set decor_items = '{pumpkin}' where user_id = 'b2000000-0000-4000-8000-000000000002';
reset role;
select is((select decor_items from public.shelf_settings where user_id = 'b2000000-0000-4000-8000-000000000002'),
  null, 'a reader cannot change someone else''s shelf');

select * from finish();
rollback;
