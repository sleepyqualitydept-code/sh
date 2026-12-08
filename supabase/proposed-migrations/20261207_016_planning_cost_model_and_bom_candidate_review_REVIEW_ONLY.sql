-- Sleepee v1.10 additive planning-cost assumptions and source-candidate review.
-- REVIEW_ONLY: do not run on production. Validate the live schema and execute on isolated Staging first.
-- No financial ledger entries are created; cost data remains planning-only JSON on scenario lines.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.planning_scenario_lines') IS NULL
     OR to_regclass('public.planning_scenarios') IS NULL
     OR to_regclass('public.audit_logs') IS NULL
     OR to_regclass('sleepee_import_staging.bom_components_source') IS NULL
     OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V110_PREFLIGHT_FAILED: required scenario, audit, staging or role objects are missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='planning_scenario_lines' AND column_name='assumptions' AND data_type='jsonb') THEN
    RAISE EXCEPTION 'SLEEPEE_V110_PREFLIGHT_FAILED: planning_scenario_lines.assumptions jsonb column is missing';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sleepee_v110_save_scenario_line_cost_model(
  p_scenario_line_id uuid,
  p_cost_model jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_line record;
  v_material numeric;
  v_packaging numeric;
  v_machine_minutes numeric;
  v_machine_rate numeric;
  v_labor_minutes numeric;
  v_labor_rate numeric;
  v_scrap_pct numeric;
  v_overhead_pct numeric;
  v_currency text;
  v_source text;
  v_material_scrap numeric;
  v_machine numeric;
  v_labor numeric;
  v_direct numeric;
  v_overhead numeric;
  v_unit numeric;
  v_total numeric;
  v_saved jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  IF p_cost_model IS NULL OR jsonb_typeof(p_cost_model) <> 'object' THEN
    RAISE EXCEPTION 'PLANNING_COST_MODEL_INVALID';
  END IF;

  SELECT sl.id, sl.scenario_id, sl.planned_quantity, sl.assumptions, ps.status AS scenario_status
    INTO v_line
    FROM public.planning_scenario_lines sl
    JOIN public.planning_scenarios ps ON ps.id = sl.scenario_id
   WHERE sl.id = p_scenario_line_id
   FOR UPDATE OF sl, ps;
  IF NOT FOUND THEN RAISE EXCEPTION 'PLANNING_SCENARIO_LINE_NOT_FOUND'; END IF;
  IF v_line.scenario_status <> 'draft' THEN RAISE EXCEPTION 'PLANNING_SCENARIO_NOT_EDITABLE'; END IF;

  BEGIN
    v_material := (p_cost_model->>'material_cost_per_unit')::numeric;
    v_packaging := (p_cost_model->>'packaging_cost_per_unit')::numeric;
    v_machine_minutes := (p_cost_model->>'machine_minutes_per_unit')::numeric;
    v_machine_rate := (p_cost_model->>'machine_cost_per_minute')::numeric;
    v_labor_minutes := (p_cost_model->>'labor_minutes_per_unit')::numeric;
    v_labor_rate := (p_cost_model->>'labor_cost_per_minute')::numeric;
    v_scrap_pct := (p_cost_model->>'scrap_percent')::numeric;
    v_overhead_pct := (p_cost_model->>'overhead_percent')::numeric;
  EXCEPTION WHEN invalid_text_representation OR null_value_not_allowed THEN
    RAISE EXCEPTION 'PLANNING_COST_MODEL_NUMERIC_FIELDS_INVALID';
  END;

  v_currency := upper(nullif(btrim(p_cost_model->>'currency_code'),''));
  v_source := nullif(btrim(p_cost_model->>'source_reference'),'');
  IF v_material IS NULL OR v_packaging IS NULL OR v_machine_minutes IS NULL OR v_machine_rate IS NULL
     OR v_labor_minutes IS NULL OR v_labor_rate IS NULL OR v_scrap_pct IS NULL OR v_overhead_pct IS NULL
     OR v_currency IS NULL OR v_source IS NULL THEN
    RAISE EXCEPTION 'PLANNING_COST_MODEL_REQUIRED_FIELDS_MISSING';
  END IF;
  IF v_material < 0 OR v_packaging < 0 OR v_machine_minutes < 0 OR v_machine_rate < 0
     OR v_labor_minutes < 0 OR v_labor_rate < 0 OR v_scrap_pct < 0 OR v_scrap_pct > 100
     OR v_overhead_pct < 0 OR v_overhead_pct > 100 OR v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'PLANNING_COST_MODEL_VALUE_OUT_OF_RANGE';
  END IF;

  v_material_scrap := v_material * (v_scrap_pct / 100);
  v_machine := v_machine_minutes * v_machine_rate;
  v_labor := v_labor_minutes * v_labor_rate;
  v_direct := v_material + v_material_scrap + v_packaging + v_machine + v_labor;
  v_overhead := v_direct * (v_overhead_pct / 100);
  v_unit := v_direct + v_overhead;
  v_total := v_unit * v_line.planned_quantity;

  v_saved := jsonb_build_object(
    'material_cost_per_unit',v_material,
    'packaging_cost_per_unit',v_packaging,
    'machine_minutes_per_unit',v_machine_minutes,
    'machine_cost_per_minute',v_machine_rate,
    'labor_minutes_per_unit',v_labor_minutes,
    'labor_cost_per_minute',v_labor_rate,
    'scrap_percent',v_scrap_pct,
    'overhead_percent',v_overhead_pct,
    'currency_code',v_currency,
    'source_reference',v_source,
    'material_scrap_cost_per_unit',v_material_scrap,
    'machine_cost_per_unit',v_machine,
    'labor_cost_per_unit',v_labor,
    'direct_cost_per_unit',v_direct,
    'overhead_cost_per_unit',v_overhead,
    'estimated_unit_cost',v_unit,
    'estimated_total_cost',v_total,
    'cost_scope','planning_estimate_only',
    'saved_at',now()
  );

  UPDATE public.planning_scenario_lines
     SET assumptions = coalesce(assumptions,'{}'::jsonb) || jsonb_build_object('cost_model',v_saved)
   WHERE id = p_scenario_line_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('planning_scenario_lines',p_scenario_line_id,'UPDATE',jsonb_build_object('scenario_id',v_line.scenario_id,'cost_model',v_saved),auth.uid());

  RETURN v_saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v110_get_bom_mapping_candidates(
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
  SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) INTO v_result
  FROM (
    SELECT b.*
      FROM sleepee_import_staging.bom_components_source b
     WHERE b.mapping_status = 'unique_sap_candidate'
       AND (v_search IS NULL OR coalesce(b.source_model_title,'') ILIKE '%'||v_search||'%'
         OR b.source_component_code ILIKE '%'||v_search||'%'
         OR coalesce(b.source_component_description,'') ILIKE '%'||v_search||'%'
         OR coalesce(b.sap_material_candidate,'') ILIKE '%'||v_search||'%')
     ORDER BY b.source_model_title, b.source_row
     LIMIT v_limit OFFSET v_offset
  ) q;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer) TO authenticated;

COMMIT;
