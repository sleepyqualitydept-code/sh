-- Read-only verification for proposed Migration 023. Expected result: all rows present after approved Staging application.
SELECT 'production_material_waste' AS object_name, to_regclass('public.production_material_waste') IS NOT NULL AS present
UNION ALL SELECT 'production_material_returns', to_regclass('public.production_material_returns') IS NOT NULL
UNION ALL SELECT 'waste_rpc', to_regprocedure('public.sleepee_v28_record_production_material_waste(uuid,numeric,uuid,text,uuid,uuid)') IS NOT NULL
UNION ALL SELECT 'return_rpc', to_regprocedure('public.sleepee_v28_return_unused_production_material(uuid,numeric,uuid,text,uuid,uuid)') IS NOT NULL;

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('production_material_waste','production_material_returns');
