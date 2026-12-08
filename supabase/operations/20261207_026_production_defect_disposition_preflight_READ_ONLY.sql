-- Read-only preflight. No data is changed.
SELECT name, present FROM (VALUES
 ('production_stage_events',to_regclass('public.production_stage_events') IS NOT NULL),
 ('audit_logs',to_regclass('public.audit_logs') IS NOT NULL),
 ('get_current_user_role',to_regprocedure('public.get_current_user_role()') IS NOT NULL),
 ('profiles',to_regclass('public.profiles') IS NOT NULL)
) AS checks(name,present);
SELECT to_regclass('public.production_defect_dispositions') AS existing_disposition_table,
       to_regprocedure('public.sleepee_v30_dispose_production_defect(uuid,text,integer,text)') AS existing_disposition_rpc;
