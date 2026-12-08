-- READ ONLY VERIFICATION. Expected: installed=true and exactly two enabled triggers.
SELECT
  to_regprocedure('public.sleepee_v35_require_draft_engineering_parent()') IS NOT NULL AS guard_function_installed;

SELECT c.relname AS table_name, t.tgname AS trigger_name, t.tgenabled
FROM pg_trigger t
JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND t.tgname IN ('trg_sleepee_v35_bom_component_draft_guard','trg_sleepee_v35_routing_step_draft_guard')
  AND NOT t.tgisinternal
ORDER BY c.relname, t.tgname;

SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema='public'
  AND (table_name, column_name) IN (
    ('product_bom_components','bom_version_id'),
    ('manufacturing_routing_steps','routing_version_id'),
    ('product_bom_versions','status'),
    ('manufacturing_routing_versions','status')
  )
ORDER BY table_name, column_name;
