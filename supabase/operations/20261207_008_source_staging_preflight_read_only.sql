-- Read-only preflight for migration 008. Run before the source staging import.
SELECT '005_RAW_MATERIALS' AS check_name, to_regclass('public.raw_materials') IS NOT NULL AS pass
UNION ALL SELECT '005_BOM_COMPONENTS', to_regclass('public.product_bom_components') IS NOT NULL
UNION ALL SELECT '005_ROUTING_VERSIONS', to_regclass('public.manufacturing_routing_versions') IS NOT NULL
UNION ALL SELECT 'SOURCE_STAGING_SCHEMA_ABSENT', NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='sleepee_import_staging')
UNION ALL SELECT 'ROLE_HELPER_PRESENT', to_regprocedure('public.get_current_user_role()') IS NOT NULL;

SELECT nspname AS conflicting_schema
FROM pg_namespace WHERE nspname='sleepee_import_staging';
