-- Sleepee v1.8.4 source-data quality review RPCs.
-- REVIEW_ONLY: read-only access to private source staging; never writes operational masters.
BEGIN;
DO $$
BEGIN
  IF to_regnamespace('sleepee_import_staging') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_SOURCE_QUALITY_PREFLIGHT: staging schema (migration 008) is missing';
  END IF;
  IF to_regclass('sleepee_import_staging.raw_materials_source') IS NULL
     OR to_regclass('sleepee_import_staging.bom_components_source') IS NULL
     OR to_regclass('sleepee_import_staging.operating_times_source') IS NULL
     OR to_regclass('sleepee_import_staging.model_review_source') IS NULL
     OR to_regclass('sleepee_import_staging.construction_sections_source') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_SOURCE_QUALITY_PREFLIGHT: one or more staging source tables are missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_SOURCE_QUALITY_PREFLIGHT: role helper is missing';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sleepee_v21_get_source_quality_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text;
  v_result jsonb;
BEGIN
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SOURCE_QUALITY_FORBIDDEN';
  END IF;

  SELECT jsonb_build_object(
    'raw_materials', jsonb_build_object(
      'total', (SELECT count(*) FROM sleepee_import_staging.raw_materials_source),
      'missing_arabic', (SELECT count(*) FROM sleepee_import_staging.raw_materials_source WHERE arabic_description_candidate IS NULL OR btrim(arabic_description_candidate) = ''),
      'duplicate_old_codes', (SELECT count(*) FROM sleepee_import_staging.raw_materials_source WHERE old_code_duplicate_flag),
      'mapping_unresolved', (SELECT count(*) FROM sleepee_import_staging.raw_materials_source WHERE arabic_name_mapping_status <> 'matched_from_SAP_mapping')
    ),
    'bom_components', jsonb_build_object(
      'total', (SELECT count(*) FROM sleepee_import_staging.bom_components_source),
      'unique_sap_candidate', (SELECT count(*) FROM sleepee_import_staging.bom_components_source WHERE mapping_status = 'unique_sap_candidate'),
      'needs_review', (SELECT count(*) FROM sleepee_import_staging.bom_components_source WHERE mapping_status <> 'unique_sap_candidate'),
      'models', (SELECT count(DISTINCT source_model_title) FROM sleepee_import_staging.bom_components_source WHERE source_model_title IS NOT NULL)
    ),
    'operating_times', jsonb_build_object(
      'total', (SELECT count(*) FROM sleepee_import_staging.operating_times_source),
      'product_rows', (SELECT count(*) FROM sleepee_import_staging.operating_times_source WHERE mapping_status = 'product_row'),
      'unmapped_rows', (SELECT count(*) FROM sleepee_import_staging.operating_times_source WHERE mapping_status = 'unmapped_source_row_do_not_assign'),
      'aggregate_rows', (SELECT count(*) FROM sleepee_import_staging.operating_times_source WHERE mapping_status = 'aggregate_total_do_not_import_as_model')
    ),
    'model_review', jsonb_build_object(
      'total', (SELECT count(*) FROM sleepee_import_staging.model_review_source),
      'bom_open', (SELECT count(*) FROM sleepee_import_staging.model_review_source WHERE bom_material_review_status <> 'صحيح'),
      'routing_open', (SELECT count(*) FROM sleepee_import_staging.model_review_source WHERE routing_review_status <> 'صحيح'),
      'owner_review_open', (SELECT count(*) FROM sleepee_import_staging.model_review_source WHERE owner_review_status <> 'مكتملة')
    ),
    'construction_sections', jsonb_build_object(
      'total', (SELECT count(*) FROM sleepee_import_staging.construction_sections_source),
      'models', (SELECT count(DISTINCT source_model_name) FROM sleepee_import_staging.construction_sections_source)
    ),
    'read_only', true,
    'operational_import_performed', false
  ) INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v21_get_source_quality_rows(
  p_dataset text,
  p_filter text DEFAULT 'review',
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text;
  v_result jsonb := '[]'::jsonb;
  v_limit integer := least(greatest(coalesce(p_limit,25),1),100);
  v_offset integer := greatest(coalesce(p_offset,0),0);
  v_search text := nullif(btrim(coalesce(p_search,'')),'');
BEGIN
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SOURCE_QUALITY_FORBIDDEN';
  END IF;

  IF p_dataset = 'raw_materials' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result FROM (
      SELECT * FROM sleepee_import_staging.raw_materials_source r
      WHERE (p_filter = 'all'
        OR (p_filter = 'missing_arabic' AND (r.arabic_description_candidate IS NULL OR btrim(r.arabic_description_candidate) = ''))
        OR (p_filter = 'duplicates' AND r.old_code_duplicate_flag)
        OR (p_filter = 'review' AND (r.arabic_name_mapping_status <> 'matched_from_SAP_mapping' OR r.old_code_duplicate_flag OR r.arabic_description_candidate IS NULL)))
        AND (v_search IS NULL OR r.sap_material_code ILIKE '%'||v_search||'%' OR coalesce(r.old_material_code,'') ILIKE '%'||v_search||'%' OR coalesce(r.source_english_description,'') ILIKE '%'||v_search||'%' OR coalesce(r.arabic_description_candidate,'') ILIKE '%'||v_search||'%')
      ORDER BY r.source_row LIMIT v_limit OFFSET v_offset
    ) q;
  ELSIF p_dataset = 'bom_components' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result FROM (
      SELECT * FROM sleepee_import_staging.bom_components_source b
      WHERE (p_filter = 'all' OR (p_filter = 'review' AND b.mapping_status <> 'unique_sap_candidate') OR (p_filter = 'unmapped' AND b.sap_material_candidate IS NULL))
        AND (v_search IS NULL OR coalesce(b.source_model_title,'') ILIKE '%'||v_search||'%' OR b.source_component_code ILIKE '%'||v_search||'%' OR coalesce(b.source_component_description,'') ILIKE '%'||v_search||'%')
      ORDER BY b.source_model_title, b.source_row LIMIT v_limit OFFSET v_offset
    ) q;
  ELSIF p_dataset = 'operating_times' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result FROM (
      SELECT * FROM sleepee_import_staging.operating_times_source t
      WHERE (p_filter = 'all' OR (p_filter IN ('unmapped','review') AND t.mapping_status = 'unmapped_source_row_do_not_assign'))
        AND (v_search IS NULL OR coalesce(t.source_item_name,'') ILIKE '%'||v_search||'%')
      ORDER BY t.source_row LIMIT v_limit OFFSET v_offset
    ) q;
  ELSIF p_dataset = 'model_review' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result FROM (
      SELECT * FROM sleepee_import_staging.model_review_source m
      WHERE (p_filter = 'all'
        OR (p_filter = 'bom_open' AND m.bom_material_review_status <> 'صحيح')
        OR (p_filter = 'routing_open' AND m.routing_review_status <> 'صحيح')
        OR (p_filter = 'review' AND (m.bom_material_review_status <> 'صحيح' OR m.routing_review_status <> 'صحيح' OR m.owner_review_status <> 'مكتملة')))
        AND (v_search IS NULL OR m.source_model_name ILIKE '%'||v_search||'%' OR coalesce(m.source_product_type,'') ILIKE '%'||v_search||'%')
      ORDER BY m.source_row LIMIT v_limit OFFSET v_offset
    ) q;
  ELSIF p_dataset = 'construction_sections' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result FROM (
      SELECT * FROM sleepee_import_staging.construction_sections_source c
      WHERE (p_filter = 'all' OR p_filter = 'review')
        AND (v_search IS NULL OR c.source_model_name ILIKE '%'||v_search||'%' OR c.source_description ILIKE '%'||v_search||'%' OR coalesce(c.detail_descriptions,'') ILIKE '%'||v_search||'%')
      ORDER BY c.source_model_name, c.source_sequence LIMIT v_limit OFFSET v_offset
    ) q;
  ELSE
    RAISE EXCEPTION 'SOURCE_QUALITY_DATASET_INVALID';
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v21_get_source_quality_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v21_get_source_quality_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer) TO authenticated;
COMMIT;
