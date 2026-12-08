-- Sleepee v1.8 preflight: read-only inspection. Run on Staging before migrations.
WITH required_base(name) AS (VALUES
 ('models'),('brands'),('categories'),('profiles'),('user_roles'),('model_engineering_specs'),
 ('product_bom_versions'),('product_bom_components'),('manufacturing_routing_versions'),
 ('manufacturing_routing_steps'),('production_orders'),('production_order_lines'),
 ('production_batches'),('production_batch_lines'),('serial_numbers'),('print_jobs'),('audit_logs')
), required_v18(name) AS (VALUES
 ('raw_materials'),('factory_machines'),('production_plans'),('production_plan_lines'),
 ('inventory_transactions'),('material_plan_runs'),('purchase_orders'),('goods_receipts'),('planning_scenarios')
)
SELECT 'BASE_DEPENDENCY' AS section, name AS object_name,
       (to_regclass('public.'||name) IS NOT NULL) AS present,
       CASE WHEN to_regclass('public.'||name) IS NOT NULL THEN 'PASS' ELSE 'BLOCK' END AS result
FROM required_base
UNION ALL
SELECT 'V18_COLLISION', name, (to_regclass('public.'||name) IS NOT NULL),
       CASE WHEN to_regclass('public.'||name) IS NULL THEN 'CLEAR' ELSE 'BLOCK — inspect; do not rerun 005' END
FROM required_v18
ORDER BY section, object_name;

SELECT 'ROLE_HELPER' AS check_name,
       (to_regprocedure('public.get_current_user_role()') IS NOT NULL) AS present;

SELECT schemaname, tablename, policyname, roles, cmd
FROM pg_policies
WHERE policyname LIKE 'sleepee_v18_%'
ORDER BY schemaname, tablename, policyname;

SELECT id, name, public AS is_public
FROM storage.buckets
WHERE id='product-designs';

SELECT 'REQUIRED_ROLE' AS section, role_name,
       EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) AS present
FROM (VALUES ('anon'),('authenticated')) AS roles(role_name)
ORDER BY role_name;

-- 007 dependencies and deployment collision/status check.
SELECT name, to_regclass('public.'||name) IS NOT NULL AS present
FROM (VALUES ('purchase_requisitions'),('purchase_requisition_lines'),('purchase_orders'),('purchase_order_lines'),('goods_receipts'),('goods_receipt_lines'),('planning_scenarios'),('planning_scenario_lines'),('planning_scenario_machine_loads'),('machine_capacity_rates'),('machine_calendar_shifts'),('machine_downtime_windows')) v(name)
ORDER BY name;
SELECT proname, oid::regprocedure AS signature
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND proname LIKE 'sleepee_v18_%'
ORDER BY proname;

-- 007 quotation objects: absence is required before first 007 deployment.
SELECT name,to_regclass('public.'||name) IS NOT NULL AS already_exists FROM (VALUES ('purchase_supplier_quotes'),('purchase_supplier_quote_lines')) x(name);
SELECT fn,to_regprocedure(signature) IS NOT NULL AS already_exists FROM (VALUES ('create_order_from_plan','public.sleepee_v18_create_order_from_plan(uuid)'),('create_requisition','public.sleepee_v18_create_requisition(uuid,text,date,text)'),('run_capacity_simulation','public.sleepee_v18_run_capacity_simulation(uuid)')) x(fn,signature);
