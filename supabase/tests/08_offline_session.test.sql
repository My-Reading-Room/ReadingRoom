begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
insert into auth.users(id,email,raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001','a@offline.test','{}'),
  ('bbbbbbbb-0000-4000-8000-000000000002','b@offline.test','{}');
insert into public.user_books(id,user_id,title,status,started_on,current_page,page_count) values
  ('aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Offline book','reading','2026-11-01',0,400);
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
set local role authenticated;
select set_config('test.op','11111111-2222-4000-8000-000000000011',true);
select set_config('test.book',(select id::text from public.user_books),true);
select set_config('test.version',(select updated_at::text from public.user_books),true);
select set_config('test.payload','{"session_date":"2026-11-12","start_local_time":"00:30","duration_minutes":20,"activity_mode":"reading","log_type":"pages","read_number":1,"start_page":0,"end_page":20,"pages_read":20}',true);
select set_config('test.saved',public.sync_reading_session(current_setting('test.op')::uuid,
  current_setting('test.book')::uuid,current_setting('test.version')::timestamptz,current_setting('test.payload')::jsonb,
  20,'reading','2026-11-01')::text,true);
select is((select current_page from public.user_books),20,'Offline RPC advances book from the reviewed version');
select is(public.sync_reading_session(current_setting('test.op')::uuid,
  current_setting('test.book')::uuid,current_setting('test.version')::timestamptz,current_setting('test.payload')::jsonb,
  20,'reading','2026-11-01'),current_setting('test.saved')::uuid,'Replaying the same operation returns the same receipt');
select is((select count(*) from public.reading_sessions),1::bigint,'Repeated requests create only one session');
select throws_ok($q$
  select public.sync_reading_session('11111111-2222-4000-8000-000000000012',
    current_setting('test.book')::uuid,'2026-01-01'::timestamptz,current_setting('test.payload')::jsonb,20,'reading','2026-11-01')
$q$,'40001','The book or its sessions changed. Refresh and try again.','Another operation cannot apply a stale book version');
select public.delete_reading_session(current_setting('test.saved')::uuid);
select public.sync_reading_session(current_setting('test.op')::uuid,
  current_setting('test.book')::uuid,current_setting('test.version')::timestamptz,current_setting('test.payload')::jsonb,
  20,'reading','2026-11-01');
select is((select count(*) from public.reading_sessions),0::bigint,'Replaying a deleted session does not recreate it');
select is((select current_page from public.user_books),0,'The exact page checkpoint remains restored');
reset role;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is((select count(*) from public.offline_session_receipts),0::bigint,'Another account cannot read operation receipts');
select * from finish();
rollback;
