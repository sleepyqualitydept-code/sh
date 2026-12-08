-- Read-only verification for v1.8.3 scenario-line management.
SELECT
  to_regprocedure('public.sleepee_v19_add_scenario_line(uuid,jsonb)') IS NOT NULL AS function_present,
  COALESCE((SELECT prosecdef FROM pg_proc WHERE oid=to_regprocedure('public.sleepee_v19_add_scenario_line(uuid,jsonb)')),false) AS security_definer,
  has_function_privilege('anon','public.sleepee_v19_add_scenario_line(uuid,jsonb)','EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated','public.sleepee_v19_add_scenario_line(uuid,jsonb)','EXECUTE') AS authenticated_can_execute;

SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname='public' AND tablename IN ('planning_scenarios','planning_scenario_lines')
ORDER BY tablename;

SELECT policyname, tablename, cmd, roles
FROM pg_policies
WHERE schemaname='public' AND tablename IN ('planning_scenarios','planning_scenario_lines')
ORDER BY tablename, policyname;

SELECT
  to_regprocedure('public.sleepee_v19_analyze_scenario_machine_options(uuid)') IS NOT NULL AS function_present,
  COALESCE((SELECT prosecdef FROM pg_proc WHERE oid=to_regprocedure('public.sleepee_v19_analyze_scenario_machine_options(uuid)')),false) AS security_definer,
  has_function_privilege('anon','public.sleepee_v19_analyze_scenario_machine_options(uuid)','EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated','public.sleepee_v19_analyze_scenario_machine_options(uuid)','EXECUTE') AS authenticated_can_execute;
