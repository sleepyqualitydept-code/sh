-- READ ONLY preflight for Migration 033. All checks must pass before a human reviews execution.
SELECT 'bom_versions_table_exists' AS check_name, to_regclass('public.product_bom_versions') IS NOT NULL AS passed
UNION ALL SELECT 'bom_components_table_exists', to_regclass('public.product_bom_components') IS NOT NULL
UNION ALL SELECT 'routing_versions_table_exists', to_regclass('public.manufacturing_routing_versions') IS NOT NULL
UNION ALL SELECT 'routing_steps_table_exists', to_regclass('public.manufacturing_routing_steps') IS NOT NULL
UNION ALL SELECT 'raw_materials_table_exists', to_regclass('public.raw_materials') IS NOT NULL
UNION ALL SELECT 'bom_required_columns_exist',
  (SELECT count(*)=7 FROM information_schema.columns WHERE table_schema='public' AND table_name='product_bom_components' AND column_name IN ('bom_version_id','quantity','unit_of_measure','component_name_ar','is_required','material_id','length_cm'))
UNION ALL SELECT 'routing_required_columns_exist',
  (SELECT count(*)=6 FROM information_schema.columns WHERE table_schema='public' AND table_name='manufacturing_routing_steps' AND column_name IN ('routing_version_id','step_sequence','department_code','operation_name_ar','estimated_minutes','measured_minutes'))
UNION ALL SELECT 'migration_033_not_already_partially_installed',
  to_regprocedure('public.sleepee_v033_validate_engineering_release()') IS NULL
  AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('trg_sleepee_v033_bom_release_guard','trg_sleepee_v033_routing_release_guard'));
