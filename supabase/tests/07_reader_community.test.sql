begin;
create extension if not exists pgtap with schema extensions;
select plan(29);
insert into auth.users(id,email,raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001','a@community.test','{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002','b@community.test','{}'),
  ('cccccccc-0000-4000-8000-000000000003','c@community.test','{}');
insert into public.user_books(id,user_id,title,status,started_on,notes) values
  ('aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Owner book','reading','2026-11-01','private book notes');
insert into public.friendships(user_low,user_high,requested_by,state) values
  ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','accepted');
-- Historical one-way summary grant to C never authorizes profile access.
insert into public.profile_shares(owner_id,viewer_id,access_level) values
  ('aaaaaaaa-0000-4000-8000-000000000001','cccccccc-0000-4000-8000-000000000003','summary');

select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
set local role authenticated;
insert into public.book_reviews(user_id,book_id,body,rating,spoiler) values
  (auth.uid(),'aaaaaaaa-1111-4000-8000-000000000001','review draft',4.25,true);
insert into public.reader_tool_entries(user_id,kind,entry_key,payload) values
  (auth.uid(),'journal','private','{"body":"private journal"}'),
  (auth.uid(),'journal','shared','{"body":"shared journal","shared":true}'),
  (auth.uid(),'goodreads','timeline','{"action":"Marked read"}');
select is((select note from public.book_private_notes), 'private book notes', 'Owner reads migrated note data');
select is((select count(*) from public.book_reviews), 1::bigint, 'Owner can read a private review');
select set_config('test.group',public.book_group_action('create',null,'{"name":"Readers"}')::text,true);
select set_config('test.group2',public.book_group_action('create',null,'{"name":"Other group"}')::text,true);
select is(jsonb_array_length(public.my_book_groups()),2,'One owner can belong to multiple groups');
select set_config('test.invite',(select x->>'invite_code' from jsonb_array_elements(public.my_book_groups()) x where x->>'id' = current_setting('test.group')),true);
select set_config('test.challenge',public.reading_competition_action('create',null,
  '{"friend_id":"bbbbbbbb-0000-4000-8000-000000000002","metric":"minutes","duration":"week","label":"Weekly minutes"}')::text,true);
select set_config('test.award',public.reading_competition_action('create',null,
  jsonb_build_object('group_id',current_setting('test.group'),'metric','longest','duration','month','label','Longest session'))::text,true);
select is(public.my_reading_competitions()->0->>'state','invited','Invitation waits for explicit acceptance');

reset role;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is((select notes from public.user_books), '', 'accepted-friend profile does not expose private notes');
select is((select count(*) from public.book_private_notes), 0::bigint, 'accepted-friend profile cannot directly read note table');
select is((select count(*) from public.book_reviews), 0::bigint, 'accepted-friend profile cannot read unpublished reviews');
select is((select count(*) from public.reader_tool_entries), 1::bigint, 'accepted-friend profile can only read explicitly shared journal entries');
select is(jsonb_array_length(public.my_book_groups()),0,'A friendship does not confer group membership');
select is(jsonb_array_length(public.my_reading_competitions(current_setting('test.group')::uuid)),0,'Unauthorized group awards stay private');
select is(public.book_group_action('join',current_setting('test.invite')::uuid),current_setting('test.group')::uuid,'Valid invite joins a group');
select is(jsonb_array_length(public.my_book_groups()),1,'Group listing excludes other private groups');
select is(public.my_book_groups()->0->>'invite_code',null::text,'Only the group owner can see the invite');
select is(public.reading_competition_action('accept',current_setting('test.challenge')::uuid),current_setting('test.challenge')::uuid,'Invitee opts in');
select is(jsonb_array_length(public.my_reading_competitions()->0->'entries'),2,'Accepted challenge has exactly two entrants');
select is(public.reading_competition_action('join',current_setting('test.award')::uuid),current_setting('test.award')::uuid,'A group member explicitly opts into an award');

reset role;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
set local role authenticated;
update public.book_reviews set published_at = now();
select public.book_group_action('rotate',current_setting('test.group')::uuid);
reset role;

select set_config('request.jwt.claims','{"sub":"cccccccc-0000-4000-8000-000000000003"}',true);
set local role authenticated;
select is((select count(*) from public.book_reviews),0::bigint,'Summary profiles cannot read published reviews');
select is((select count(*) from public.reader_tool_entries),0::bigint,'Summary profiles do not read journal');
select throws_ok($q$select public.book_group_action('join',current_setting('test.invite')::uuid)$q$,
  'P0001','This group invite is unavailable.','Rotating an invite revokes the old code');
select is(jsonb_array_length(public.my_reading_competitions()),0,'A third party cannot read a 1v1 event');
reset role;

select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is((select count(*) from public.book_reviews),1::bigint,'Accepted friends can see a deliberately shared review');
reset role;
delete from public.friendships where user_high = 'bbbbbbbb-0000-4000-8000-000000000002';
set local role authenticated;
select is((select count(*) from public.book_reviews),0::bigint,'Revoking the friendship removes reviews immediately');
select is((select count(*) from public.reader_tool_entries),0::bigint,'Revoking the friendship removes shared journal entries');

reset role;
update public.reading_competitions set first_day = '2026-11-01', last_day = '2026-11-07', cutoff = '2026-11-10T00:00Z'
  where id = current_setting('test.challenge')::uuid;
insert into public.user_books(id,user_id,title,status,current_page,page_count)
values ('bbbbbbbb-1111-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002','Second owner book','reading',0,400);
insert into public.reading_sessions(user_id,user_book_id,session_date,created_at,duration_minutes,log_type,notes) values
  ('bbbbbbbb-0000-4000-8000-000000000002','bbbbbbbb-1111-4000-8000-000000000002','2026-11-07','2026-11-09T23:59Z',30,'time_only','old private note'),
  ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-1111-4000-8000-000000000001','2026-11-07','2026-11-08T00:01Z',30,'time_only',''),
  ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-1111-4000-8000-000000000001','2026-11-07','2026-11-10T00:01Z',45,'time_only','');
update public.profiles set tracking_start_date = '2026-11-01',tracking_start_goal_minutes = 30
  where id = 'bbbbbbbb-0000-4000-8000-000000000002';
select is(reader_internal.reading_competition_score('bbbbbbbb-0000-4000-8000-000000000002','goal_days',
  '2026-11-01','2026-11-07','2026-11-10T00:00Z'),1::bigint,'Goal-day scoring uses the reader’s personal recorded target');
select is(reader_internal.reading_competition_score('bbbbbbbb-0000-4000-8000-000000000002','tracked_pages',
  '2026-11-01','2026-11-07','2026-11-10T00:00Z'),null::bigint,'Time-only activity adds no tracked pages');
set local role authenticated;
select is((select note from public.reading_session_private_notes),'old private note','New legacy-style note writes stay private');
select is(public.reading_competition_action('finalize',current_setting('test.challenge')::uuid),current_setting('test.challenge')::uuid,'An accepted challenge can be finalized after its cutoff');
select is((select count(*) from jsonb_array_elements(public.my_reading_competitions()->0->'entries') e where e->>'score' = '30'),
  2::bigint,'A tie uses both eligible scores and ignores late-created logs');
-- The owner removes sessions through the checkpoint-aware RPC, not raw DML.
select public.delete_reading_session(id) from public.reading_sessions where user_id = auth.uid();
select is((select count(*) from jsonb_array_elements(public.my_reading_competitions()->0->'entries') e where e->>'score' = '30'),
  2::bigint,'Deleting logs after finalization does not mutate closed results');

select * from finish();
rollback;
