-- Read-only verification for v1.8.9 bucket-aware inventory counts.
SELECT to_regclass('public.inventory_count_events') IS NOT NULL AS count_event_table_exists;
SELECT to_regprocedure('public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text)') IS NOT NULL AS bucket_count_rpc_exists;
SELECT c.relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname='inventory_count_events';
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema='public' AND table_name='inventory_count_events'
ORDER BY grantee, privilege_type;
SELECT policyname, cmd, roles, qual
FROM pg_policies WHERE schemaname='public' AND tablename='inventory_count_events';
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE specific_schema='public' AND routine_name='sleepee_v24_record_inventory_bucket_count';

-- Append-only trigger verification: must return one enabled, non-internal trigger row.
SELECT tgname, tgenabled, pg_get_triggerdef(oid) AS trigger_definition
FROM pg_trigger
WHERE tgrelid='public.inventory_count_events'::regclass
  AND tgname='trg_sleepee_v24_inventory_count_event_immutable'
  AND NOT tgisinternal;
