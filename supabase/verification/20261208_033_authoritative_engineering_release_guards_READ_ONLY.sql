-- READ ONLY verification for Migration 033. Every check must pass after application.
SELECT 'guard_function_exists' AS check_name,
       to_regprocedure('public.sleepee_v033_validate_engineering_release()') IS NOT NULL AS passed
UNION ALL
SELECT 'bom_trigger_exists',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.product_bom_versions'::regclass AND NOT tgisinternal AND tgname='trg_sleepee_v033_bom_release_guard')
UNION ALL
SELECT 'routing_trigger_exists',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.manufacturing_routing_versions'::regclass AND NOT tgisinternal AND tgname='trg_sleepee_v033_routing_release_guard')
UNION ALL
SELECT 'guard_function_not_client_executable',
       NOT has_function_privilege('anon','public.sleepee_v033_validate_engineering_release()','EXECUTE')
       AND NOT has_function_privilege('authenticated','public.sleepee_v033_validate_engineering_release()','EXECUTE')
UNION ALL
SELECT 'no_approved_bom_with_empty_components',
       NOT EXISTS (SELECT 1 FROM public.product_bom_versions b WHERE b.status='approved' AND NOT EXISTS (SELECT 1 FROM public.product_bom_components c WHERE c.bom_version_id=b.id))
UNION ALL
SELECT 'no_approved_routing_with_empty_steps',
       NOT EXISTS (SELECT 1 FROM public.manufacturing_routing_versions r WHERE r.status='approved' AND NOT EXISTS (SELECT 1 FROM public.manufacturing_routing_steps s WHERE s.routing_version_id=r.id));

-- Rows returned here indicate approved BOM components with missing/inactive required material mappings.
SELECT b.id AS bom_version_id, c.id AS component_id, c.component_code, c.component_name_ar
FROM public.product_bom_versions b
JOIN public.product_bom_components c ON c.bom_version_id=b.id
LEFT JOIN public.raw_materials rm ON rm.id=c.material_id
WHERE b.status='approved' AND c.is_required IS TRUE
  AND (c.material_id IS NULL OR rm.is_active IS DISTINCT FROM TRUE);

-- Rows returned here indicate invalid approved routing step data.
SELECT r.id AS routing_version_id, s.id AS routing_step_id, s.step_sequence, s.department_code, s.operation_name_ar
FROM public.manufacturing_routing_versions r
JOIN public.manufacturing_routing_steps s ON s.routing_version_id=r.id
WHERE r.status='approved'
  AND (s.step_sequence<=0 OR s.department_code NOT IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')
    OR length(btrim(s.operation_name_ar))=0
    OR (s.estimated_minutes IS NOT NULL AND s.estimated_minutes<=0)
    OR (s.measured_minutes IS NOT NULL AND s.measured_minutes<=0));
