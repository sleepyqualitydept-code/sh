-- Read-only contract verification for v1.12.5.
SELECT to_regclass('public.production_stage_events') IS NOT NULL AS table_exists,
 to_regprocedure('public.sleepee_v30_record_production_stage_event(uuid,uuid,text,integer,text)') IS NOT NULL AS rpc_exists,
 EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='production_stage_events' AND policyname='sleepee_v30_stage_events_select') AS select_policy_exists;
