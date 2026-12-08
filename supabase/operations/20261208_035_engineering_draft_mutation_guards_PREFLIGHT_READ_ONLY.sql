-- READ ONLY PREFLIGHT. Does not modify schema or data.
SELECT
  to_regclass('public.product_bom_versions') IS NOT NULL AS bom_versions_exists,
  to_regclass('public.product_bom_components') IS NOT NULL AS bom_components_exists,
  to_regclass('public.manufacturing_routing_versions') IS NOT NULL AS routing_versions_exists,
  to_regclass('public.manufacturing_routing_steps') IS NOT NULL AS routing_steps_exists,
  to_regprocedure('public.sleepee_v35_require_draft_engineering_parent()') IS NULL AS guard_function_not_yet_installed;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema='public'
  AND (table_name, column_name) IN (
    ('product_bom_components','bom_version_id'),
    ('manufacturing_routing_steps','routing_version_id'),
    ('product_bom_versions','status'),
    ('manufacturing_routing_versions','status')
  )
ORDER BY table_name, ordinal_position;
