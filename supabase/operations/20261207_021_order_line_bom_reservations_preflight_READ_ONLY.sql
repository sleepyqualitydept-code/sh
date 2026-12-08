-- Read-only preflight. Run against the target Supabase project before reviewing migration 021.
SELECT 'inventory_reservations' AS object_name, to_regclass('public.inventory_reservations') IS NOT NULL AS exists
UNION ALL SELECT 'production_order_lines', to_regclass('public.production_order_lines') IS NOT NULL
UNION ALL SELECT 'production_versions', to_regclass('public.production_versions') IS NOT NULL
UNION ALL SELECT 'product_bom_versions', to_regclass('public.product_bom_versions') IS NOT NULL
UNION ALL SELECT 'product_bom_components', to_regclass('public.product_bom_components') IS NOT NULL
UNION ALL SELECT 'raw_materials', to_regclass('public.raw_materials') IS NOT NULL
UNION ALL SELECT 'inventory_transactions', to_regclass('public.inventory_transactions') IS NOT NULL
UNION ALL SELECT 'warehouses', to_regclass('public.warehouses') IS NOT NULL
UNION ALL SELECT 'audit_logs', to_regclass('public.audit_logs') IS NOT NULL;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('production_order_lines','product_bom_components','inventory_reservations','inventory_transactions')
ORDER BY table_name, ordinal_position;

SELECT proname, pg_get_function_identity_arguments(p.oid) AS arguments
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND proname IN ('get_current_user_role','sleepee_v20_reserve_inventory','sleepee_v26_reserve_order_line_bom');
