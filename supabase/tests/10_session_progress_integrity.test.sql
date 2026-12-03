-- Batch 08: independently verified checkpoint provenance and owned mutation RPCs.
-- Execute with pgTAP against a disposable, fully migrated LOCAL Supabase DB.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users(id,email,raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001','a@integrity.test','{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002','b@integrity.test','{}');
insert into public.user_books(id,user_id,title,status,current_page,page_count,started_on) values
  ('aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Integrity fixture','reading',50,400,'2026-11-01'),
  ('bbbbbbbb-1111-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002','Other reader','reading',10,400,'2026-11-01');

select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
set local role authenticated;
select ok(not pg_catalog.has_table_privilege('authenticated','public.reading_sessions','INSERT'),
  'Raw session INSERT is not available to the browser role');
select ok(not pg_catalog.has_table_privilege('authenticated','public.reading_sessions','UPDATE'),
  'Raw session UPDATE is not available to the browser role');
select ok(not pg_catalog.has_table_privilege('authenticated','public.reading_sessions','DELETE'),
  'Raw session DELETE is not available to the browser role');
select ok(not pg_catalog.has_table_privilege('authenticated','public.reading_progress_checkpoints','DELETE'),
  'Raw checkpoint DELETE is not available to the browser role');
select throws_ok($q$
  delete from public.reading_sessions where user_id=auth.uid()
$q$,'42501',null,'An owner cannot bypass the checkpoint-aware deletion RPC');

-- Current-page rewind and next Log default: 50 -> 100 -> 150 -> delete -> 100.
select set_config('t.s1', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-15","duration_minutes":30,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":50,"end_page":100,"pages_read":50}',
  100,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select is((select current_page from public.user_books where user_id=auth.uid()),100,
  'Session 1 establishes the page the Log form should display');
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  current_setting('t.s1')::uuid,'Session 1 is the authoritative checkpoint');
select set_config('t.s2', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-16","duration_minutes":30,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":100,"end_page":150,"pages_read":50}',
  150,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select is((select current_page from public.user_books where user_id=auth.uid()),150,
  'Session 2 advances the page');
select is(public.delete_reading_session(current_setting('t.s2')::uuid),
  'aaaaaaaa-1111-4000-8000-000000000001'::uuid,'Deleting session 2 returns its book');
select is((select current_page from public.user_books where user_id=auth.uid()),100,
  'Deleting newest page checkpoint rewinds to 100');
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  current_setting('t.s1')::uuid,'Deleting newest checkpoint restores its prior source');
select public.delete_reading_session(current_setting('t.s1')::uuid);
select is((select current_page from public.user_books where user_id=auth.uid()),50,
  'Deleting first page checkpoint restores original manual baseline');
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  null::uuid,'Deleting first checkpoint leaves a manual position');

-- Middle deletion must rewire successor provenance before later deletion.
select set_config('t.s1', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-15","duration_minutes":15,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":50,"end_page":75,"pages_read":25}',
  75,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select set_config('t.s2', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-16","duration_minutes":15,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":75,"end_page":100,"pages_read":25}',
  100,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select set_config('t.s3', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-17","duration_minutes":15,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":100,"end_page":125,"pages_read":25}',
  125,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select public.delete_reading_session(current_setting('t.s2')::uuid);
select is((select current_page from public.user_books where user_id=auth.uid()),125,
  'Deleting a middle session retains the newer sourced page');
select is((select previous_page from public.reading_progress_checkpoints
  where session_id=current_setting('t.s3')::uuid),75,
  'Deleting the middle checkpoint rewires its successor to the earlier page');

select is(public.edit_reading_session(current_setting('t.s3')::uuid,updated_at,
  '{"session_date":"2026-11-17","duration_minutes":25,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":100,"end_page":135,"pages_read":35}',135),id,
  'Editing the active checkpoint updates the original session')
from public.user_books where user_id=auth.uid();
select is((select current_page from public.user_books where user_id=auth.uid()),135,
  'Editing an active checkpoint updates the current page');
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  current_setting('t.s3')::uuid,'Editing preserves the checkpoint source');
select public.delete_reading_session(current_setting('t.s3')::uuid);
select is((select current_page from public.user_books where user_id=auth.uid()),75,
  'Deleting an edited successor rewinds through the correctly rewired chain');
select public.delete_reading_session(current_setting('t.s1')::uuid);

-- The manually changed Book details page must not be overwritten by deletion.
select set_config('t.manual', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-18","duration_minutes":20,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":50,"end_page":85,"pages_read":35}',
  85,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
update public.user_books set current_page=200 where user_id=auth.uid();
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  null::uuid,'Manual Book details progress detaches checkpoint provenance');
select public.delete_reading_session(current_setting('t.manual')::uuid);
select is((select current_page from public.user_books where user_id=auth.uid()),200,
  'Deleting a prior session does not overwrite a deliberate manual page');

-- Reject stale plans and disallow inconsistent checkpoint payloads.
select set_config('t.s4', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-19","duration_minutes":20,"activity_mode":"reading",
  "log_type":"pages","read_number":1,"start_page":200,"end_page":220,"pages_read":20}',
  220,status,started_on)::text,true) from public.user_books where user_id=auth.uid();
select throws_ok($q$
  select public.edit_reading_session(current_setting('t.s4')::uuid,'2000-01-01'::timestamptz,
    '{"session_date":"2026-11-19","duration_minutes":21,"activity_mode":"reading",
    "log_type":"pages","read_number":1,"start_page":200,"end_page":230,"pages_read":30}',230)
$q$,'40001','The book or its sessions changed. Refresh and try again.',
  'An outdated edit cannot modify page progress');
select throws_ok($q$
  select public.edit_reading_session(current_setting('t.s4')::uuid,updated_at,
    '{"session_date":"2026-11-19","duration_minutes":21,"activity_mode":"reading",
    "log_type":"pages","read_number":1,"start_page":200,"end_page":230,"pages_read":30}',240)
  from public.user_books where user_id=auth.uid()
$q$,'22023','Session ending page and checkpoint must match.',
  'Database refuses a checkpoint inconsistent with the edited session');
select is((select current_page from public.user_books where user_id=auth.uid()),220,
  'Rejected edit leaves current progress unchanged');

-- A reread-history reclassification atomically detaches old provenance.
select is(public.save_read_history_atomic(id,updated_at,
  '{"status":"reading","started_on":"2026-11-19","finished_on":null,
    "read_history":[{"number":1,"status":"finished","started_on":"2026-11-01",
      "finished_on":"2026-11-18","finished_year":2026},
      {"number":2,"status":"reading","started_on":"2026-11-19","finished_on":null}]}',
  jsonb_build_array(jsonb_build_object('session_id',current_setting('t.s4'),'from',1,'to',2))),
  1,'One transaction moves the session into its reread')
from public.user_books where user_id=auth.uid();
select is((select read_number from public.reading_sessions where id=current_setting('t.s4')::uuid),2,
  'Reading-pass reassignment persists on the existing session');
select is((select progress_session_id from public.user_books where user_id=auth.uid()),
  null::uuid,'Pass reassignment clears obsolete active checkpoint authority');
select is((select current_page from public.user_books where user_id=auth.uid()),220,
  'Pass reassignment preserves the last known page as manual');
select public.delete_reading_session(current_setting('t.s4')::uuid);
select is((select current_page from public.user_books where user_id=auth.uid()),220,
  'Deleting a reread-reassigned session does not rewind a manual position');

select throws_ok($q$
  select public.save_read_history_atomic(id,updated_at,'{}',
    '[{"session_id":"aaaaaaaa-2222-4000-8000-000000000001","from":1,"to":99}]')
  from public.user_books where user_id=auth.uid()
$q$,'22023','Reassignment refers to an unavailable reading pass.',
  'Invalid reread targets are rejected without partial writes');
select throws_ok($q$
  select public.save_read_history_atomic(id,'2000-01-01'::timestamptz,'{}','[]')
  from public.user_books where user_id=auth.uid()
$q$,'40001','The book or its sessions changed. Refresh and try again.',
  'Stale reading-history plans are rejected');

-- Another authenticated account cannot use the definer RPC to change A's data.
-- Keep a live, owned session to prove the check rather than testing a missing id.
select set_config('t.owned', public.save_reading_session(
  id,updated_at,'{"session_date":"2026-11-20","duration_minutes":10,"activity_mode":"reading",
  "log_type":"pages","read_number":2,"start_page":220,"end_page":230,"pages_read":10}',
  230,status,started_on)::text,true)
  from public.user_books where user_id=auth.uid();
select is((select current_page from public.user_books where user_id=auth.uid()),230,
  'A new measured reread session establishes fresh provenance');
reset role;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is(public.delete_reading_session(current_setting('t.owned')::uuid),null::uuid,
  'A different owner cannot delete an A session through the RPC');
select is(public.save_read_history_atomic(
  'aaaaaaaa-1111-4000-8000-000000000001'::uuid,now(),'{}','[]'),null::integer,
  'A different owner cannot modify A reading history through the RPC');
select is((select count(*) from public.reading_progress_checkpoints),0::bigint,
  'A different owner cannot SELECT A checkpoint records');

select * from finish();
rollback;
