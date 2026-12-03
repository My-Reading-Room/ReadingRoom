-- Batch09 contract checks. Run against a fully migrated LOCAL Supabase database.
-- The substantive authenticated transaction/rollover path still requires three-account QA.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
select ok(to_regprocedure('public.finish_reading_session(uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean)') is not null,
  'The signed-in finish RPC retains its Batch04 signature');
select like(pg_get_functiondef(to_regprocedure('public.finish_reading_session(uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean)')),
  '%Completion time must equal session start plus logged minutes.%',
  'The server enforces start time plus elapsed minutes');
select like(pg_get_functiondef(to_regprocedure('public.finish_reading_session(uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean)')),
  '%''finished_time_source'', case when p_finished_local_time is null then null else ''calculated'' end%',
  'The finished read pass retains calculated-time provenance');
select ok(has_function_privilege('authenticated',
  'public.finish_reading_session(uuid,timestamptz,jsonb,integer,text,date,date,text,text,numeric,text,boolean,boolean)', 'EXECUTE'),
  'Authenticated user may invoke the owner-validated finish RPC');
select * from finish();
rollback;
