-- Read-only verification for Sleepee v1.11 Migration 018.
SELECT
  to_regprocedure('public.update_service_case_status_v2(uuid,text)') IS NOT NULL AS service_case_transition_rpc_present,
  to_regprocedure('public.global_search(text)') IS NOT NULL AS global_search_rpc_present,
  has_function_privilege('anon','public.update_service_case_status_v2(uuid,text)','EXECUTE') AS anon_can_transition_service_case,
  has_function_privilege('authenticated','public.update_service_case_status_v2(uuid,text)','EXECUTE') AS authenticated_can_transition_service_case,
  has_function_privilege('anon','public.global_search(text)','EXECUTE') AS anon_can_global_search,
  has_function_privilege('authenticated','public.global_search(text)','EXECUTE') AS authenticated_can_global_search;


-- Function-definition inspection: read-only and does not invoke workflow actions.
SELECT
  pg_get_functiondef('public.update_service_case_status_v2(uuid,text)'::regprocedure) ILIKE '%WHEN ''open'' THEN ''assigned''%'
    AND pg_get_functiondef('public.update_service_case_status_v2(uuid,text)'::regprocedure) ILIKE '%WHEN ''resolved'' THEN ''closed''%' AS ordered_transition_definition_present,
  pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%v_role IN (''Administrator'',''Production Manager'',''Production Operator'',''Customer Service User'',''Warranty Manager'',''Read Only User'')%' AS serial_search_role_scope_present,
  pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%FROM public.replacement_requests rr%' AND pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%v_role IN (''Administrator'',''Customer Service User'')%' AS replacement_search_branch_present,
  pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%FROM public.print_jobs pj%' AND pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%v_role IN (''Administrator'',''Printing Operator'',''Production Manager'',''Read Only User'')%' AS print_job_search_branch_present,
  pg_get_functiondef('public.global_search(text)'::regprocedure) ILIKE '%v_role IN (''Administrator'',''Production Manager'',''Production Operator'')%' AS production_order_batch_role_scope_present;
