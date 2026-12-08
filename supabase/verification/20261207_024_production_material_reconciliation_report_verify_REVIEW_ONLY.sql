-- Read-only verification for Sleepee v1.12.4.
SELECT to_regprocedure('public.sleepee_v29_get_production_material_reconciliation(uuid)') IS NOT NULL AS reconciliation_rpc_exists,
       to_regclass('public.production_material_waste') IS NOT NULL AS waste_table_exists,
       to_regclass('public.production_material_returns') IS NOT NULL AS returns_table_exists;
