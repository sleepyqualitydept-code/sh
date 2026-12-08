-- Read-only preflight. No schema or data changes.
SELECT to_regclass('public.production_rework_events') AS rework_events,
       to_regclass('public.production_stage_events') AS stage_events,
       to_regclass('public.production_defect_dispositions') AS defect_dispositions,
       to_regclass('public.audit_logs') AS audit_logs,
       to_regprocedure('public.get_current_user_role()') AS role_function;
