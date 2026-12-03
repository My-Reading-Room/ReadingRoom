begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users(id,email,raw_user_meta_data) values
  ('66666666-0000-4000-8000-000000000001','date-host@community.test','{}'),
  ('66666666-0000-4000-8000-000000000002','date-friend@community.test','{}');
insert into public.friendships (user_low,user_high,requested_by,state)
values ('66666666-0000-4000-8000-000000000001','66666666-0000-4000-8000-000000000002','66666666-0000-4000-8000-000000000001','accepted');

select set_config('request.jwt.claims','{"sub":"66666666-0000-4000-8000-000000000001"}',true);
set local role authenticated;
select set_config('test.date.group',public.book_group_action('create',null,'{"name":"Date tests"}')::text,true);
select set_config('test.date.groupinvite',(select x->>'invite_code' from jsonb_array_elements(public.my_book_groups()) x where x->>'id'=current_setting('test.date.group')),true);
select set_config('test.date.friend',public.reading_competition_action('create',null,
  jsonb_build_object('friend_id','66666666-0000-4000-8000-000000000002', 'label','Past reading',
    'metric','minutes','first_day',current_date-20,'last_day',current_date-14))::text,true);
select ok((select cutoff > now() + interval '1 day' from public.reading_competitions
  where id=current_setting('test.date.friend')::uuid),
  'Retrospective events leave time to accept and review recorded logs');
select is((select first_day from public.reading_competitions
  where id=current_setting('test.date.friend')::uuid),current_date-20,'Past first day is preserved');
select is(public.my_reading_competitions()->0->>'registration_open','true','Past invite stays open until cutoff');
select set_config('test.date.today',public.reading_competition_action('create',null,
  jsonb_build_object('group_id',current_setting('test.date.group'), 'label','Starts today',
    'metric','books','first_day',current_date,'last_day',current_date))::text,true);
select is((select last_day from public.reading_competitions
  where id=current_setting('test.date.today')::uuid),current_date,'Single-day current challenge is valid');
select throws_ok($q$select public.reading_competition_action('create',null,
  jsonb_build_object('group_id',current_setting('test.date.group'),'label','Invalid order',
   'metric','minutes','first_day',current_date,'last_day',current_date-1))$q$,
  'P0001','The event end must be on or after its start.','Reversed dates are rejected');
select throws_ok($q$select public.reading_competition_action('create',null,
  jsonb_build_object('group_id',current_setting('test.date.group'),'label','Too many days',
   'metric','minutes','first_day',current_date-400,'last_day',current_date))$q$,
  'P0001','Choose a period of at most 366 days.','Huge periods are rejected');
select ok((select (data->>'registration_open')::boolean from
    jsonb_array_elements(public.my_reading_competitions(current_setting('test.date.group')::uuid)) data
    where data->>'id'=current_setting('test.date.today')),
  'Current-day group challenge is open for joining');
reset role;
select set_config('request.jwt.claims','{"sub":"66666666-0000-4000-8000-000000000002"}',true);
set local role authenticated;
select is(public.reading_competition_action('accept',current_setting('test.date.friend')::uuid),
  current_setting('test.date.friend')::uuid,'Invitee can accept a retrospective challenge during grace');
select * from finish();
rollback;
