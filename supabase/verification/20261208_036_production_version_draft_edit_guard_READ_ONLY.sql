-- READ ONLY VERIFICATION. Expected: function installed and exactly one enabled trigger on production_versions.
SELECT to_regprocedure('public.sleepee_v36_guard_production_version_draft_edit()') IS NOT NULL AS guard_function_installed;
SELECT c.relname AS table_name, t.tgname AS trigger_name, t.tgenabled
FROM pg_trigger t
JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND t.tgname='trg_sleepee_v36_production_version_draft_edit_guard'
  AND NOT t.tgisinternal;
SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema='public'
  AND (table_name, column_name) IN (
    ('production_versions','model_id'),('production_versions','version_code'),
    ('production_versions','bom_version_id'),('production_versions','routing_version_id'),
    ('production_versions','design_version_id'),('production_versions','production_line_type'),
    ('production_versions','status'),('product_design_versions','status')
  )
ORDER BY table_name, column_name;
