-- Read-only verification for v1.13.0. Run after reviewed Staging migration.
SELECT to_regclass('public.production_rework_events') IS NOT NULL AS table_exists,
       to_regprocedure('public.sleepee_v30_record_rework_execution(uuid,integer,text)') IS NOT NULL AS execution_rpc_exists,
       to_regprocedure('public.sleepee_v30_record_rework_qc(uuid,text,integer,text)') IS NOT NULL AS qc_rpc_exists;
SELECT c.relname, c.relrowsecurity FROM pg_class c WHERE c.oid='public.production_rework_events'::regclass;
SELECT tgname, tgenabled FROM pg_trigger WHERE tgrelid='public.production_rework_events'::regclass AND NOT tgisinternal;
SELECT polname, polcmd FROM pg_policies WHERE schemaname='public' AND tablename='production_rework_events';
SELECT proname, prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('sleepee_v30_record_rework_execution','sleepee_v30_record_rework_qc');
