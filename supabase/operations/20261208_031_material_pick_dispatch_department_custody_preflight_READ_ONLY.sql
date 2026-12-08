-- READ ONLY PREFLIGHT for Migration 031. No writes or DDL.
SELECT 'required_relation' AS check_type, rel AS object_name, to_regclass('public.'||rel) IS NOT NULL AS passed
FROM unnest(ARRAY['inventory_transactions','inventory_reservations','inventory_lots','warehouse_locations','warehouses','raw_materials','production_order_lines','production_orders','production_versions','manufacturing_routing_steps','audit_logs','profiles']) rel
UNION ALL
SELECT 'required_function','get_current_user_role()',to_regprocedure('public.get_current_user_role()') IS NOT NULL
UNION ALL
SELECT 'required_column','inventory_reservations.production_order_line_id',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='production_order_line_id')
UNION ALL
SELECT 'required_column','inventory_transactions.routing_step_id',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_transactions' AND column_name='routing_step_id')
UNION ALL
SELECT 'required_column','inventory_transactions.production_order_line_id',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_transactions' AND column_name='production_order_line_id')
UNION ALL
SELECT 'required_column','inventory_reservations.production_order_id',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='production_order_id')
UNION ALL
SELECT 'required_column','inventory_reservations.quantity_issued',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='quantity_issued')
UNION ALL
SELECT 'required_column','inventory_reservations.quantity_released',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='quantity_released')
UNION ALL
SELECT 'required_column','production_order_lines.production_version_id',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='production_order_lines' AND column_name='production_version_id')
UNION ALL
SELECT 'required_column','production_orders.deleted_at',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='production_orders' AND column_name='deleted_at')
UNION ALL
SELECT 'new_object_absent',x, to_regclass('public.'||x) IS NULL FROM unnest(ARRAY['material_pick_tickets','material_pick_ticket_lines','material_department_custody_events']) x;
