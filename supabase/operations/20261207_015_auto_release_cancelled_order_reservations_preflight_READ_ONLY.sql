-- Read-only preflight for v1.9.0 migration 015. Does not mutate the database.
WITH required_relations AS (
  SELECT unnest(ARRAY['production_orders','production_order_lines','production_plans','production_plan_lines','production_versions','product_bom_components','manufacturing_routing_steps','product_design_layers','inventory_reservations','audit_logs']) AS relation_name
), relation_check AS (
  SELECT r.relation_name, to_regclass('public.' || r.relation_name) IS NOT NULL AS passed
  FROM required_relations r
), required_columns AS (
  SELECT * FROM (VALUES
    ('production_orders','id'),('production_orders','status'),('production_orders','order_number'),
    ('production_order_lines','production_order_id'),('production_order_lines','production_plan_line_id'),
    ('production_order_lines','product_type_id'),('production_order_lines','category_id'),('production_order_lines','brand_id'),
    ('production_order_lines','model_id'),('production_order_lines','mattress_size_id'),('production_order_lines','width_cm'),
    ('production_order_lines','length_cm'),('production_order_lines','height_cm'),('production_order_lines','quantity'),
    ('production_order_lines','notes'),('production_order_lines','production_version_id'),('production_order_lines','engineering_snapshot'),
    ('production_plans','id'),('production_plans','status'),('production_plans','plan_number'),
    ('production_plan_lines','id'),('production_plan_lines','plan_id'),('production_plan_lines','line_no'),('production_plan_lines','status'),
    ('production_plan_lines','updated_at'),('production_plan_lines','priority'),('production_plan_lines','production_version_id'),
    ('production_plan_lines','width_cm'),('production_plan_lines','length_cm'),('production_plan_lines','height_cm'),
    ('production_plan_lines','planned_quantity'),('production_plan_lines','product_type_id'),('production_plan_lines','category_id'),
    ('production_plan_lines','brand_id'),('production_plan_lines','model_id'),('production_plan_lines','mattress_size_id'),('production_plan_lines','notes'),
    ('production_versions','id'),('production_versions','status'),('production_versions','model_id'),('production_versions','bom_version_id'),
    ('production_versions','routing_version_id'),('production_versions','design_version_id'),('production_versions','version_code'),('production_versions','production_line_type'),
    ('product_bom_components','bom_version_id'),('product_bom_components','sequence_no'),
    ('manufacturing_routing_steps','routing_version_id'),('manufacturing_routing_steps','step_sequence'),
    ('product_design_layers','design_version_id'),('product_design_layers','display_order'),
    ('inventory_reservations','id'),('inventory_reservations','production_order_id'),('inventory_reservations','plan_line_id'),
    ('inventory_reservations','material_id'),('inventory_reservations','warehouse_id'),
    ('inventory_reservations','quantity_reserved'),('inventory_reservations','quantity_issued'),
    ('inventory_reservations','quantity_released'),('inventory_reservations','status'),
    ('inventory_reservations','released_at'),('inventory_reservations','notes'),
    ('audit_logs','table_name'),('audit_logs','record_id'),('audit_logs','action_type'),
    ('audit_logs','new_data'),('audit_logs','performed_by')
  ) AS c(table_name,column_name)
), column_check AS (
  SELECT c.table_name,c.column_name,
    EXISTS(SELECT 1 FROM information_schema.columns i WHERE i.table_schema='public' AND i.table_name=c.table_name AND i.column_name=c.column_name) AS passed
  FROM required_columns c
)
SELECT 'relation' AS check_type, relation_name AS object_name, passed FROM relation_check
UNION ALL
SELECT 'column', table_name || '.' || column_name, passed FROM column_check
UNION ALL
SELECT 'rpc', 'sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text)', to_regprocedure('public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text)') IS NOT NULL
UNION ALL
SELECT 'rpc', 'sleepee_v18_create_order_from_plan(uuid)', to_regprocedure('public.sleepee_v18_create_order_from_plan(uuid)') IS NOT NULL
UNION ALL
SELECT 'rpc', 'get_current_user_role()', to_regprocedure('public.get_current_user_role()') IS NOT NULL
UNION ALL
SELECT 'rpc', 'update_production_order_status_v1(uuid,text)', to_regprocedure('public.update_production_order_status_v1(uuid,text)') IS NOT NULL
UNION ALL
SELECT 'rpc', 'sleepee_v25_transition_plan_line_status(uuid,text,text)', to_regprocedure('public.sleepee_v25_transition_plan_line_status(uuid,text,text)') IS NULL
UNION ALL
SELECT 'existing_object', 'migration_015_order_trigger_absent', NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v25_auto_release_cancelled_order_reservations' AND NOT tgisinternal)
UNION ALL
SELECT 'existing_object', 'migration_015_order_function_absent', to_regprocedure('public.sleepee_v25_auto_release_cancelled_order_reservations()') IS NULL
UNION ALL
SELECT 'existing_object', 'migration_015_plan_line_trigger_absent', NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations' AND NOT tgisinternal)
UNION ALL
SELECT 'existing_object', 'migration_015_plan_line_trigger_function_absent', to_regprocedure('public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()') IS NULL
ORDER BY check_type, object_name;
