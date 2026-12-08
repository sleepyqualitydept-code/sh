-- READ_ONLY verification for v2.2.2 Migration 038. No schema/data mutations.
WITH expected(signature) AS (
  VALUES
    ('public.activate_warranty(uuid,uuid,jsonb,text,date)'),
    ('public.record_warranty_event(uuid,text,text,jsonb)'),
    ('public.record_application_event_v2(text,uuid,text,jsonb)'),
    ('public.create_service_case_v2(uuid,uuid,text,text,text)'),
    ('public.record_service_case_note(uuid,text)'),
    ('public.admin_set_user_role(uuid,text)'),
    ('public.create_replacement_request_for_case_v1(uuid,text)'),
    ('public.update_replacement_status_v2(uuid,text)'),
    ('public.approve_replacement_v2(uuid,uuid)'),
    ('public.generate_serials(uuid,integer)'),
    ('public.get_dashboard_kpis()'),
    ('public.create_production_order_v1(jsonb,text)'),
    ('public.replace_production_order_lines_v1(uuid,jsonb)'),
    ('public.create_production_batch_v1(uuid,jsonb)'),
    ('public.update_production_batch_status_v1(uuid,text)'),
    ('public.update_production_order_status_v1(uuid,text)'),
    ('public.update_print_job_status_v1(uuid,text,text)'),
    ('public.update_service_case_status_v2(uuid,text)'),
    ('public.global_search(text)')
), resolved AS (
  SELECT signature, to_regprocedure(signature) AS oid FROM expected
)
SELECT 'expected_rpc_exists' AS check_name,
       signature AS object_name,
       oid IS NOT NULL AS passed
FROM resolved
UNION ALL
SELECT 'rpc_security_definer',
       p.oid::regprocedure::text,
       p.prosecdef
FROM pg_proc p
JOIN resolved r ON r.oid=p.oid
UNION ALL
SELECT 'global_search_serial_role_scope',
       'public.global_search(text)',
       position('V_ROLE IN' in upper(pg_get_functiondef('public.global_search(text)'::regprocedure))) > 0
       AND position('V_ROLE IS NULL' in upper(pg_get_functiondef('public.global_search(text)'::regprocedure))) > 0
WHERE to_regprocedure('public.global_search(text)') IS NOT NULL
UNION ALL
SELECT 'replacement_fail_closed',
       'public.create_replacement_request_for_case_v1(uuid,text)',
       position('V_ROLE IS NULL' in upper(pg_get_functiondef('public.create_replacement_request_for_case_v1(uuid,text)'::regprocedure))) > 0
WHERE to_regprocedure('public.create_replacement_request_for_case_v1(uuid,text)') IS NOT NULL
UNION ALL
SELECT 'dashboard_fail_closed',
       'public.get_dashboard_kpis()',
       position('V_ROLE IS NULL' in upper(pg_get_functiondef('public.get_dashboard_kpis()'::regprocedure))) > 0
WHERE to_regprocedure('public.get_dashboard_kpis()') IS NOT NULL;

-- Review EXECUTE ACLs after deployment; this query is read-only and exposes all grants.
SELECT p.oid::regprocedure AS function_signature,
       r.rolname AS grantee,
       x.privilege_type,
       x.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) x
JOIN pg_roles r ON r.oid=x.grantee
WHERE n.nspname='public'
  AND p.oid IN (
    to_regprocedure('public.global_search(text)'),
    to_regprocedure('public.get_dashboard_kpis()'),
    to_regprocedure('public.create_replacement_request_for_case_v1(uuid,text)'),
    to_regprocedure('public.admin_set_user_role(uuid,text)')
  )
ORDER BY 1,2,3;
