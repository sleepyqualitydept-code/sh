-- READ_ONLY preflight for proposed Migration 037. No schema or data changes are performed.
SELECT 'required_objects' AS check_name, required.object_name,
       to_regclass('public.' || required.object_name) IS NOT NULL AS present
FROM (VALUES
  ('factory_machines'),('machine_capabilities'),('machine_capacity_rates'),
  ('machine_calendar_shifts'),('machine_downtime_windows'),('routing_step_machine_options'),
  ('manufacturing_routing_versions'),('manufacturing_routing_steps'),('production_versions'),
  ('production_order_lines'),('product_bom_versions'),('product_bom_components'),
  ('product_design_versions'),('product_design_assets'),('product_design_layers'),('model_engineering_specs'),('raw_materials'),('profiles'),('models'),('audit_logs')
) AS required(object_name)
ORDER BY required.object_name;

SELECT 'duplicate_preferred_alternatives' AS issue, routing_step_id::text AS record_id, count(*)::text AS detail
FROM public.routing_step_machine_options
WHERE is_preferred
GROUP BY routing_step_id
HAVING count(*) > 1;

SELECT 'approved_routing_missing_machine_or_capability' AS issue,
       rv.id::text AS record_id,
       rv.version_code || ' / ' || rs.step_sequence || ' / ' || rs.operation_name_ar AS detail
FROM public.manufacturing_routing_versions rv
JOIN public.manufacturing_routing_steps rs ON rs.routing_version_id = rv.id
LEFT JOIN public.factory_machines fm ON fm.id = rs.machine_id
WHERE rv.status = 'approved' AND NOT rs.is_optional
  AND (rs.machine_id IS NULL OR nullif(btrim(rs.operation_code), '') IS NULL
    OR fm.id IS NULL OR fm.status <> 'active' OR fm.department_code <> rs.department_code
    OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc
      WHERE mc.machine_id = rs.machine_id AND mc.operation_code = rs.operation_code AND mc.is_active));

SELECT 'production_version_snapshot_column' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='production_versions' AND column_name='engineering_snapshot') AS already_present;

SELECT 'machine_step_department_mismatch' AS issue,
       rs.id::text AS record_id,
       rs.department_code || ' / ' || fm.department_code AS detail
FROM public.manufacturing_routing_steps rs
JOIN public.factory_machines fm ON fm.id = rs.machine_id
WHERE rs.department_code <> fm.department_code;

SELECT 'capacity_rate_date_overlap_candidates' AS issue,
       a.machine_id::text AS record_id,
       coalesce(a.operation_code,'*') || ' / ' || a.capacity_unit || ' overlaps another effective rate' AS detail
FROM public.machine_capacity_rates a
JOIN public.machine_capacity_rates b
  ON b.machine_id = a.machine_id AND b.id > a.id
 AND coalesce(b.operation_code,'') = coalesce(a.operation_code,'')
 AND b.capacity_unit = a.capacity_unit
 AND a.effective_from <= coalesce(b.effective_to, 'infinity'::date)
     AND b.effective_from <= coalesce(a.effective_to, 'infinity'::date);

SELECT 'machine_source_reference_column' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='factory_machines' AND column_name='source_reference') AS already_present;

SELECT 'machine_master_requires_manual_review' AS issue, id::text AS record_id,
       machine_code || ' / ' || department_code || ' / ' || production_line_type || ' / ' || status AS detail
FROM public.factory_machines
ORDER BY department_code, machine_code;

SELECT 'machine_capabilities_missing_source_reference' AS issue, id::text AS record_id,
       machine_id::text || ' / ' || operation_code AS detail
FROM public.machine_capabilities
WHERE source_reference IS NULL OR length(btrim(source_reference)) < 3;

SELECT 'machine_capacity_rates_missing_source_or_value' AS issue, id::text AS record_id,
       machine_id::text || ' / ' || capacity_unit AS detail
FROM public.machine_capacity_rates
WHERE source_reference IS NULL OR length(btrim(source_reference)) < 3
   OR (output_per_hour IS NULL AND output_per_cycle IS NULL AND cycle_minutes IS NULL);

SELECT 'machine_downtime_missing_reason' AS issue, id::text AS record_id,
       machine_id::text || ' / ' || downtime_type AS detail
FROM public.machine_downtime_windows
WHERE reason IS NULL OR length(btrim(reason)) < 4;

SELECT 'routing_machine_option_missing_reason' AS issue, id::text AS record_id,
       routing_step_id::text || ' / ' || machine_id::text AS detail
FROM public.routing_step_machine_options
WHERE selection_reason IS NULL OR length(btrim(selection_reason)) < 4;
