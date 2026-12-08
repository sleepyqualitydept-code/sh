-- Read-only verification for v1.12.8 defect disposition migration.
SELECT to_regclass('public.production_defect_dispositions') AS disposition_table,
       to_regprocedure('public.sleepee_v30_dispose_production_defect(uuid,text,integer,text)') AS disposition_rpc,
       (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.production_defect_dispositions')) AS rls_enabled,
       (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='production_defect_dispositions') AS policy_count,
       (SELECT count(*) FROM pg_trigger WHERE tgrelid=to_regclass('public.production_defect_dispositions') AND NOT tgisinternal) AS trigger_count;
