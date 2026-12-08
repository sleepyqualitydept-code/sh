-- READ ONLY PREFLIGHT for Migration 032. No writes or DDL.
SELECT 'migration_031_ticket_table_exists' AS check_type,
       to_regclass('public.material_pick_tickets') IS NOT NULL AS passed
UNION ALL
SELECT 'migration_031_custody_table_exists',
       to_regclass('public.material_department_custody_events') IS NOT NULL
UNION ALL
SELECT 'receive_rpc_exists',
       to_regprocedure('public.sleepee_v202_receive_material_at_department(uuid,numeric,text)') IS NOT NULL
UNION ALL
SELECT 'role_function_exists',
       to_regprocedure('public.get_current_user_role()') IS NOT NULL
UNION ALL
SELECT 'shortage_column_absent',
       NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='material_pick_tickets' AND column_name='quantity_short_reported')
UNION ALL
SELECT 'shortage_rpc_absent',
       to_regprocedure('public.sleepee_v205_report_department_material_shortage(uuid,numeric,text)') IS NULL;
