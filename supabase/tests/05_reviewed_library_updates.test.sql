begin;
create extension if not exists pgtap with schema extensions;
select plan(17);
insert into auth.users(id,email,raw_user_meta_data) values
 ('aaaaaaaa-0000-4000-8000-000000000001','a@changes.test','{}'),
 ('bbbbbbbb-0000-4000-8000-000000000002','b@changes.test','{}');
insert into public.user_books(id,user_id,title,status,finished_on,rating,page_count,current_page)
values('aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Example','finished','2026-11-10',4.5,300,80);
insert into public.reading_sessions(id,user_id,user_book_id,log_type,session_date,duration_minutes,pages_read,start_page,end_page,read_number)
values('aaaaaaaa-2222-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-1111-4000-8000-000000000001','pages','2026-11-09',30,80,0,80,2);
insert into public.friendships (user_low,user_high,requested_by,state)
values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','accepted');

select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
set local role authenticated;
insert into public.library_change_items(id,batch_id,kind,book_id,book_label,source,before_fields,after_fields)
values('aaaaaaaa-3333-4000-8000-000000000001','aaaaaaaa-4444-4000-8000-000000000001','dates',
 'aaaaaaaa-1111-4000-8000-000000000001','Example','activity.json','{"tbr_added_on":null}','{"tbr_added_on":"2026-11-02"}');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000001'),'applied','a reviewed missing date can be saved');
select is((select tbr_added_on from public.user_books),'2026-11-02'::date,'the exact chosen date is saved');
select is((select rating from public.user_books),4.50::numeric,'date review preserves existing rating');
select is((select finished_on from public.user_books),'2026-11-10'::date,'date review preserves completed date');
select is((select count(*) from public.reading_sessions),1::bigint,'date review leaves reading sessions alone');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000001'),'applied','retrying an applied review is idempotent');
update public.user_books set tbr_added_on='2026-11-03';
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000001',true),'conflict','undo detects a later edit');
select is((select tbr_added_on from public.user_books),'2026-11-03'::date,'undo preserves newer dates');
insert into public.library_change_items(id,batch_id,kind,book_id,book_label,source,shelf_entries)
values('aaaaaaaa-3333-4000-8000-000000000002','aaaaaaaa-4444-4000-8000-000000000002','csv',
 'aaaaaaaa-1111-4000-8000-000000000001','Example','CSV','[{"key":"my-shelf","name":"My Shelf","position":3}]');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000002'),'applied','reviewed shelf memberships are saved');
select is((select source_position from public.personal_shelf_books),3,'the export position is retained');
insert into public.library_change_items(id,batch_id,kind,book_id,book_label,source,before_fields,after_fields)
values
('aaaaaaaa-3333-4000-8000-000000000003','aaaaaaaa-4444-4000-8000-000000000003','edition',
 'aaaaaaaa-1111-4000-8000-000000000001','Example','catalog','{"page_count":300}','{"page_count":60}'),
('aaaaaaaa-3333-4000-8000-000000000004','aaaaaaaa-4444-4000-8000-000000000004','edition',
 'aaaaaaaa-1111-4000-8000-000000000001','Example','catalog','{"page_count":300}','{"page_count":400}');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000003'),'edition-conflict','a too-short edition is rejected');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000004'),'applied','a compatible edition can be saved in place');
select is((select edition->>'page_count' from public.reading_session_editions),'300','existing sessions retain original edition page count');
insert into public.library_change_items(id,batch_id,kind,book_id,book_label,source,before_fields,after_fields)
values('aaaaaaaa-3333-4000-8000-000000000005','aaaaaaaa-4444-4000-8000-000000000005','series',
 'aaaaaaaa-1111-4000-8000-000000000001','Example','List Of Books',
 '{"series_checked_at":null}','{"series_checked_at":"2026-11-23T12:00:00.000Z"}');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000005'),'applied','reviewed series timestamp is saved');
select is(public.apply_library_change('aaaaaaaa-3333-4000-8000-000000000005',true),'undone','timestamp serialization does not create a false undo conflict');
reset role;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is((select count(*) from public.library_change_items),0::bigint,'a Full viewer cannot read private reviews');
select is((select count(*) from public.personal_shelves),0::bigint,'a Full viewer cannot read personal shelves');
select * from finish();
rollback;
