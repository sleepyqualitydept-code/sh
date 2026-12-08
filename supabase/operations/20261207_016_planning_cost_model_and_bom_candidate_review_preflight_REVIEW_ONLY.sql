-- READ ONLY preflight for v1.10 Migration 016. No writes, grants, or DDL.
SELECT
  to_regclass('public.planning_scenario_lines') IS NOT NULL AS planning_scenario_lines_present,
  to_regclass('public.planning_scenarios') IS NOT NULL AS planning_scenarios_present,
  to_regclass('public.audit_logs') IS NOT NULL AS audit_logs_present,
  to_regclass('sleepee_import_staging.bom_components_source') IS NOT NULL AS bom_staging_present,
  to_regprocedure('public.get_current_user_role()') IS NOT NULL AS role_function_present,
  to_regprocedure('public.sleepee_v19_add_scenario_line(uuid,jsonb)') IS NOT NULL AS scenario_line_rpc_present;

SELECT n.nspname AS schema_name, c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname IN ('planning_scenario_lines','planning_scenarios','audit_logs'))
   OR (n.nspname='sleepee_import_staging' AND c.relname='bom_components_source')
ORDER BY 1,2;

SELECT 'Migration 016 is safe to review only when every required object above exists and the source staging schema is private.' AS instruction;
