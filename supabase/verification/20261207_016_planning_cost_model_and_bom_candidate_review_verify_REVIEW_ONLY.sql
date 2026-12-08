-- Read-only verification for v1.10 Migration 016.
SELECT
  to_regprocedure('public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb)') IS NOT NULL AS cost_model_rpc_present,
  to_regprocedure('public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer)') IS NOT NULL AS bom_candidate_rpc_present,
  has_function_privilege('anon','public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb)','EXECUTE') AS anon_can_save_cost_model,
  has_function_privilege('authenticated','public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb)','EXECUTE') AS authenticated_can_save_cost_model,
  has_function_privilege('anon','public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer)','EXECUTE') AS anon_can_read_bom_candidates,
  has_function_privilege('authenticated','public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer)','EXECUTE') AS authenticated_can_read_bom_candidates;

SELECT
  count(*) FILTER (WHERE mapping_status='unique_sap_candidate') AS candidate_rows,
  count(*) FILTER (WHERE mapping_status<>'unique_sap_candidate') AS rows_requiring_review
FROM sleepee_import_staging.bom_components_source;

SELECT count(*) AS scenario_lines_with_planning_cost_model
FROM public.planning_scenario_lines
WHERE assumptions ? 'cost_model';
