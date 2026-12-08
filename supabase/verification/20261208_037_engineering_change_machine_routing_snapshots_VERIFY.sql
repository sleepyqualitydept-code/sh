-- READ_ONLY verification for migration 037. Run after a reviewed Staging deployment.
SELECT 'production_version_snapshot_columns' AS check_name,
       (SELECT count(*) = 3 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='production_versions'
          AND column_name IN ('engineering_snapshot','engineering_snapshot_fingerprint','engineering_snapshot_captured_at')) AS passed
UNION ALL
SELECT 'engineering_change_tables',
       to_regclass('public.engineering_change_requests') IS NOT NULL
       AND to_regclass('public.engineering_change_events') IS NOT NULL
UNION ALL
SELECT 'operational_defaults_removed',
       (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='factory_machines' AND column_name='production_line_type')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='factory_machines' AND column_name='status')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_capabilities' AND column_name='production_line_type')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_capacity_rates' AND column_name='setup_minutes')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_capacity_rates' AND column_name='efficiency_factor')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_calendar_shifts' AND column_name='break_minutes')
       AND (SELECT column_default IS NULL FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_calendar_shifts' AND column_name='is_active')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='machine_capability_source_required_v37')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='machine_downtime_reason_required_v37')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='routing_machine_option_reason_required_v37')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='machine_capacity_value_required_v37')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='machine_capacity_source_required_v37')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname='factory_machine_active_source_required_v37')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='factory_machines' AND column_name='source_reference')
UNION ALL
SELECT 'machine_routing_triggers',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_validate_routing_step_machine' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_validate_machine_capacity_rate' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_require_machine_routing_on_approval' AND NOT tgisinternal)
UNION ALL
SELECT 'routing_machine_option_controls',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_validate_routing_machine_option' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_normalize_preferred_machine_option' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='uq_sleepee_v37_routing_step_single_preferred_option')
UNION ALL
SELECT 'snapshot_capture_triggers',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_capture_production_version_snapshot' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_apply_order_line_snapshot' AND NOT tgisinternal)
UNION ALL
SELECT 'engineering_change_event_triggers',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_log_engineering_change_create' AND NOT tgisinternal)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v37_log_engineering_change_draft_update' AND NOT tgisinternal)
UNION ALL
SELECT 'engineering_change_rpc',
       to_regprocedure('public.sleepee_v23_transition_engineering_change(uuid,text,text,date,uuid)') IS NOT NULL
UNION ALL
SELECT 'engineering_change_rls',
       (SELECT relrowsecurity FROM pg_class WHERE oid='public.engineering_change_requests'::regclass)
       AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.engineering_change_events'::regclass);

SELECT 'approved_versions_missing_snapshot' AS check_name, count(*) AS affected_rows
FROM public.production_versions
WHERE status='approved' AND (engineering_snapshot IS NULL OR engineering_snapshot='{}'::jsonb);

SELECT 'active_machine_without_source_reference' AS check_name, count(*) AS affected_rows
FROM public.factory_machines
WHERE status='active' AND (source_reference IS NULL OR length(btrim(source_reference)) < 3);

SELECT 'approved_routing_missing_machine_or_source_or_capability' AS check_name, count(*) AS affected_rows
FROM public.manufacturing_routing_versions rv
JOIN public.manufacturing_routing_steps rs ON rs.routing_version_id=rv.id
LEFT JOIN public.factory_machines fm ON fm.id=rs.machine_id
WHERE rv.status='approved' AND NOT rs.is_optional
  AND (rs.machine_id IS NULL OR nullif(btrim(rs.operation_code),'') IS NULL OR nullif(btrim(rs.source_reference),'') IS NULL
    OR fm.id IS NULL OR fm.status <> 'active' OR fm.source_reference IS NULL OR length(btrim(fm.source_reference)) < 3
    OR fm.department_code <> rs.department_code
    OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc WHERE mc.machine_id=rs.machine_id AND mc.operation_code=rs.operation_code AND mc.is_active));

SELECT 'machine_capabilities_missing_source_reference' AS check_name, count(*) AS affected_rows
FROM public.machine_capabilities
WHERE source_reference IS NULL OR length(btrim(source_reference)) < 3;

SELECT 'machine_capacity_rates_missing_source_or_value' AS check_name, count(*) AS affected_rows
FROM public.machine_capacity_rates
WHERE source_reference IS NULL OR length(btrim(source_reference)) < 3
   OR (output_per_hour IS NULL AND output_per_cycle IS NULL AND cycle_minutes IS NULL);

SELECT 'machine_downtime_missing_reason' AS check_name, count(*) AS affected_rows
FROM public.machine_downtime_windows
WHERE reason IS NULL OR length(btrim(reason)) < 4;

SELECT 'routing_machine_options_missing_reason' AS check_name, count(*) AS affected_rows
FROM public.routing_step_machine_options
WHERE selection_reason IS NULL OR length(btrim(selection_reason)) < 4;
