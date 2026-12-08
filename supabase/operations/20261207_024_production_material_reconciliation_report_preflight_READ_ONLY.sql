-- Read-only preflight. No schema or data changes.
SELECT object_name, object_exists FROM (VALUES
 ('production_order_lines',to_regclass('public.production_order_lines') IS NOT NULL),
 ('production_versions',to_regclass('public.production_versions') IS NOT NULL),
 ('product_bom_components',to_regclass('public.product_bom_components') IS NOT NULL),
 ('inventory_reservations',to_regclass('public.inventory_reservations') IS NOT NULL),
 ('inventory_transactions',to_regclass('public.inventory_transactions') IS NOT NULL),
 ('production_material_waste',to_regclass('public.production_material_waste') IS NOT NULL),
 ('production_material_returns',to_regclass('public.production_material_returns') IS NOT NULL),
 ('role_helper',to_regprocedure('public.get_current_user_role()') IS NOT NULL)
) AS checks(object_name,object_exists);

SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND (table_name,column_name) IN (('product_bom_components','material_id'),('product_bom_components','scrap_percent'),('inventory_transactions','production_order_line_id'),('inventory_transactions','routing_step_id'),('inventory_reservations','production_order_line_id')) ORDER BY table_name,column_name;
