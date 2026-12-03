-- Batch07: mutual consent replaces legacy one-way sharing without data grants.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',json_build_object('sub',uid,'role','authenticated')::text,true);
  select set_config('role','authenticated',true);
$$;
insert into auth.users (instance_id,id,aud,role,email,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',id,'authenticated','authenticated',email,
  jsonb_build_object('display_name',name),now(),now() from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid,'a@friend.test','Owner A'),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid,'b@friend.test','Reader B'),
  ('cccccccc-0000-4000-8000-000000000003'::uuid,'c@friend.test','Reader C')) people(id,email,name);
insert into public.user_books(id,user_id,title,status,finished_on,notes)
  values('aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Private title','finished',current_date,'Secret notes');
insert into public.profile_shares(owner_id,viewer_id,access_level) values
 ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','full'),
 ('bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','full'),
 ('aaaaaaaa-0000-4000-8000-000000000001','cccccccc-0000-4000-8000-000000000003','summary');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'),false,'Even reciprocal archival Full shares are not accepted friendships');
select is_empty($$select id from public.user_books where user_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Archival shares reveal no books');
select is_empty($$select owner_id from public.get_viewable_profile_summaries() where owner_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Archival shares reveal no aggregates');
select ok(not has_function_privilege('authenticated','public.create_profile_share_invite(text)','execute'),'Legacy invite RPC disabled');
select ok(not has_function_privilege('authenticated','public.redeem_profile_share_invite(text)','execute'),'Legacy redemption RPC disabled');
select ok(not has_function_privilege('authenticated','public.set_profile_share_level(uuid,text)','execute'),'Legacy share update RPC disabled');
select ok(not has_table_privilege('authenticated','public.profile_shares','select'),'Historical shares not directly listable');
select ok(not has_table_privilege('authenticated','public.friendships','select'),'Friendship table is RPC-only');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('test.friend_code',public.create_friend_invite(),true);
select is(length(current_setting('test.friend_code')),32,'One-use invitation has high-entropy code');
select throws_ok($q$select public.request_friendship(current_setting('test.friend_code'))$q$, 'P0001','This invitation is invalid or expired.','Cannot redeem own code');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.request_friendship(current_setting('test.friend_code')),
 'Friend request sent. Wait for the recipient to accept.','Redeeming code only requests consent');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'),false,'Pending friendship is not authorized');
select is_empty($$select 1 from public.user_books where user_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Pending requester sees no books');
select is((select state from public.my_friendships() where other_id='aaaaaaaa-0000-4000-8000-000000000001'),
 'pending','Requester can see their own pending status');
select throws_ok($q$select public.friendship_action('aaaaaaaa-0000-4000-8000-000000000001','accept')$q$,
 'P0001','Only the recipient can accept a pending request.','Requester cannot self-accept');
select throws_ok($q$select public.request_friendship(current_setting('test.friend_code'))$q$,
 'P0001','This invitation is invalid or expired.','One-use code cannot be reused');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is((select state from public.my_friendships() where other_id='bbbbbbbb-0000-4000-8000-000000000002'),
 'pending','Recipient can see the request');
select is(public.friendship_action('bbbbbbbb-0000-4000-8000-000000000002','accept'),'accept','Recipient explicitly accepts');
select is(public.are_friends('bbbbbbbb-0000-4000-8000-000000000002'),true,'Acceptance authorizes A to B');

reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'),true,'Acceptance authorizes B to A');
select isnt_empty($$select id from public.user_books where user_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Accepted friend sees book titles');
select is_empty($$select book_id from public.book_private_notes$$,'Private book notes remain owner-only');
update public.user_books set title='Unapproved edit' where id='aaaaaaaa-1111-4000-8000-000000000001';
select is_empty($$select id from public.user_books where title='Unapproved edit'$$,'Accepted friends cannot edit another library');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.friendship_action('bbbbbbbb-0000-4000-8000-000000000002','unfriend'),'unfriend','Either person may unfriend');
reset role;
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$select id from public.user_books where user_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Unfriend immediately revokes direct API reads');
select is_empty($$select owner_id from public.get_viewable_profile_summaries() where owner_id='aaaaaaaa-0000-4000-8000-000000000001'$$,'Unfriend immediately revokes aggregates');

reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('test.friend_code_c',public.create_friend_invite(),true);
reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select is(public.request_friendship(current_setting('test.friend_code_c')),
 'Friend request sent. Wait for the recipient to accept.','C can make a separate pending request');
reset role;
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.friendship_action('cccccccc-0000-4000-8000-000000000003','block'),'block','Recipient may block a pending request');
reset role;
select pg_temp.sign_in('cccccccc-0000-4000-8000-000000000003');
select is(public.are_friends('aaaaaaaa-0000-4000-8000-000000000001'),false,'Blocked reader has no profile visibility');

select * from finish();
rollback;
