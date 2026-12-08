-- ============================================================================
-- SLEEPEE v1.8 MIGRATION 005 — READ-ONLY VERIFICATION
-- Does not modify schema or data.
-- ============================================================================
WITH expected_tables(table_name) AS (
  VALUES
    ('raw_materials'),('raw_material_alternatives'),('warehouses'),('warehouse_locations'),('suppliers'),('supplier_materials'),
    ('factory_machines'),('machine_capabilities'),('machine_capacity_rates'),('machine_calendar_shifts'),('machine_downtime_windows'),
    ('product_design_versions'),('product_design_assets'),('product_design_layers'),('routing_step_machine_options'),('production_versions'),
    ('production_plans'),('production_plan_lines'),('production_schedule_slots'),('inventory_lots'),('inventory_transactions'),('inventory_reservations'),
    ('material_plan_runs'),('material_plan_requirements'),('purchase_requisitions'),('purchase_requisition_lines'),('purchase_orders'),('purchase_order_lines'),
    ('goods_receipts'),('goods_receipt_lines'),('material_cost_rates'),('machine_cost_rates'),('labor_cost_rates'),('planning_scenarios'),
    ('planning_scenario_lines'),('planning_scenario_machine_loads'),('planning_scenario_costs')
), table_status AS (
  SELECT e.table_name,
         to_regclass('public.' || e.table_name) IS NOT NULL AS table_exists,
         COALESCE(c.relrowsecurity,false) AS rls_enabled,
         (SELECT count(*) FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=e.table_name) AS policy_count
  FROM expected_tables e
  LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || e.table_name)
), checks AS (
  SELECT '01_NEW_TABLES' AS check_name,
         count(*) FILTER (WHERE table_exists) AS actual,
         count(*) AS expected,
         CASE WHEN count(*) FILTER (WHERE table_exists)=count(*) THEN 'PASS' ELSE 'FAIL' END AS result
  FROM table_status
  UNION ALL
  SELECT '02_RLS_ENABLED_TABLES', count(*) FILTER (WHERE table_exists AND rls_enabled), count(*),
         CASE WHEN count(*) FILTER (WHERE table_exists AND rls_enabled)=count(*) THEN 'PASS' ELSE 'FAIL' END
  FROM table_status
  UNION ALL
  SELECT '03_TABLE_POLICY_COVERAGE', count(*) FILTER (WHERE table_exists AND policy_count > 0), count(*),
         CASE WHEN count(*) FILTER (WHERE table_exists AND policy_count > 0)=count(*) THEN 'PASS' ELSE 'FAIL' END
  FROM table_status
  UNION ALL
  SELECT '04_ENGINEERING_COLUMNS',
         (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='model_engineering_specs' AND column_name IN ('width_cm','length_cm','height_cm','dimension_source_status'))
         + (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='product_bom_components' AND column_name IN ('material_id','scrap_percent','dimension_review_status'))
         + (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='manufacturing_routing_steps' AND column_name IN ('machine_id','operation_code','setup_minutes','production_line_type')),
         11,
         CASE WHEN (
           (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='model_engineering_specs' AND column_name IN ('width_cm','length_cm','height_cm','dimension_source_status'))
           + (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='product_bom_components' AND column_name IN ('material_id','scrap_percent','dimension_review_status'))
           + (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='manufacturing_routing_steps' AND column_name IN ('machine_id','operation_code','setup_minutes','production_line_type'))
         ) = 11 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '05_PRODUCTION_LINE_SNAPSHOT_COLUMNS',
         (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='production_order_lines' AND column_name IN ('production_plan_line_id','production_version_id','engineering_snapshot')),
         3,
         CASE WHEN (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='production_order_lines' AND column_name IN ('production_plan_line_id','production_version_id','engineering_snapshot'))=3 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '06_OPERATIONAL_VIEWS',
         (SELECT count(*) FROM information_schema.views WHERE table_schema='public' AND table_name IN ('vw_inventory_position','vw_purchase_open_supply','vw_production_batch_progress','vw_production_plan_line_progress')),
         4,
         CASE WHEN (SELECT count(*) FROM information_schema.views WHERE table_schema='public' AND table_name IN ('vw_inventory_position','vw_purchase_open_supply','vw_production_batch_progress','vw_production_plan_line_progress'))=4 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '07_PRODUCTION_VERSION_VALIDATION_TRIGGER',
         (SELECT count(*) FROM pg_trigger WHERE tgname='trg_sleepee_v18_validate_production_version_refs' AND NOT tgisinternal),
         1,
         CASE WHEN (SELECT count(*) FROM pg_trigger WHERE tgname='trg_sleepee_v18_validate_production_version_refs' AND NOT tgisinternal)=1 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '08_INVENTORY_LEDGER_IMMUTABILITY_TRIGGER',
         (SELECT count(*) FROM pg_trigger WHERE tgname='trg_sleepee_v18_inventory_ledger_no_update' AND NOT tgisinternal),
         1,
         CASE WHEN (SELECT count(*) FROM pg_trigger WHERE tgname='trg_sleepee_v18_inventory_ledger_no_update' AND NOT tgisinternal)=1 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '09_PRIVATE_PRODUCT_DESIGN_BUCKET',
         (SELECT count(*) FROM storage.buckets WHERE id='product-designs' AND public=false),
         1,
         CASE WHEN (SELECT count(*) FROM storage.buckets WHERE id='product-designs' AND public=false)=1 THEN 'PASS' ELSE 'FAIL' END
  UNION ALL
  SELECT '10_ANON_NO_RAW_MATERIAL_READ',
         CASE WHEN has_table_privilege('anon','public.raw_materials','SELECT') THEN 1 ELSE 0 END,
         0,
         CASE WHEN has_table_privilege('anon','public.raw_materials','SELECT') THEN 'FAIL' ELSE 'PASS' END
)
SELECT check_name, actual, expected, result
FROM checks
ORDER BY check_name;

-- Detailed object map for failures / review.
SELECT table_name, table_exists, rls_enabled, policy_count
FROM (
  SELECT e.table_name,
         to_regclass('public.' || e.table_name) IS NOT NULL AS table_exists,
         COALESCE(c.relrowsecurity,false) AS rls_enabled,
         (SELECT count(*) FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=e.table_name) AS policy_count
  FROM (VALUES
    ('raw_materials'),('raw_material_alternatives'),('warehouses'),('warehouse_locations'),('suppliers'),('supplier_materials'),
    ('factory_machines'),('machine_capabilities'),('machine_capacity_rates'),('machine_calendar_shifts'),('machine_downtime_windows'),
    ('product_design_versions'),('product_design_assets'),('product_design_layers'),('routing_step_machine_options'),('production_versions'),
    ('production_plans'),('production_plan_lines'),('production_schedule_slots'),('inventory_lots'),('inventory_transactions'),('inventory_reservations'),
    ('material_plan_runs'),('material_plan_requirements'),('purchase_requisitions'),('purchase_requisition_lines'),('purchase_orders'),('purchase_order_lines'),
    ('goods_receipts'),('goods_receipt_lines'),('material_cost_rates'),('machine_cost_rates'),('labor_cost_rates'),('planning_scenarios'),
    ('planning_scenario_lines'),('planning_scenario_machine_loads'),('planning_scenario_costs')
  ) e(table_name)
  LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || e.table_name)
) d
ORDER BY table_name;
