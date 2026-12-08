-- Sleepee v1.8.3 additive scenario-line management RPC.
-- Review only: run after the existing 005-008 contracts have been verified on staging.
-- Adds scenario lines atomically and keeps every write inside the authenticated RPC.
BEGIN;

CREATE OR REPLACE FUNCTION public.sleepee_v19_add_scenario_line(
  p_scenario_id uuid,
  p_line jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scenario record;
  v_model_id uuid;
  v_product_type_id uuid;
  v_production_version_id uuid;
  v_mattress_size_id uuid;
  v_quantity integer;
  v_priority integer;
  v_line_no integer;
  v_due_date date;
  v_line_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;

  IF p_line IS NULL OR jsonb_typeof(p_line) <> 'object' THEN
    RAISE EXCEPTION 'SCENARIO_LINE_PAYLOAD_INVALID';
  END IF;

  SELECT id, status, horizon_start, horizon_end
    INTO v_scenario
    FROM public.planning_scenarios
   WHERE id = p_scenario_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SCENARIO_NOT_FOUND'; END IF;
  IF v_scenario.status <> 'draft' THEN RAISE EXCEPTION 'SCENARIO_NOT_EDITABLE'; END IF;

  BEGIN
    v_model_id := NULLIF(p_line->>'model_id','')::uuid;
    v_product_type_id := NULLIF(p_line->>'product_type_id','')::uuid;
    v_production_version_id := NULLIF(p_line->>'production_version_id','')::uuid;
    v_mattress_size_id := NULLIF(p_line->>'mattress_size_id','')::uuid;
    v_quantity := NULLIF(p_line->>'planned_quantity','')::integer;
    v_priority := coalesce(NULLIF(p_line->>'priority','')::integer,100);
    v_due_date := coalesce(NULLIF(p_line->>'due_date','')::date,v_scenario.horizon_end);
  EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow THEN
    RAISE EXCEPTION 'SCENARIO_LINE_PAYLOAD_INVALID';
  END;

  IF v_model_id IS NULL OR v_product_type_id IS NULL OR v_production_version_id IS NULL OR coalesce(v_quantity,0) <= 0 OR v_priority <= 0 THEN
    RAISE EXCEPTION 'SCENARIO_LINE_REQUIRED_FIELDS_MISSING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.product_types WHERE id=v_product_type_id) THEN
    RAISE EXCEPTION 'SCENARIO_PRODUCT_TYPE_NOT_FOUND';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.production_versions
     WHERE id=v_production_version_id AND model_id=v_model_id AND status='approved'
  ) THEN
    RAISE EXCEPTION 'SCENARIO_PRODUCTION_VERSION_MODEL_OR_STATUS_MISMATCH';
  END IF;
  IF v_mattress_size_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mattress_sizes WHERE id=v_mattress_size_id) THEN
    RAISE EXCEPTION 'SCENARIO_MATTRESS_SIZE_NOT_FOUND';
  END IF;
  IF v_due_date < v_scenario.horizon_start OR v_due_date > v_scenario.horizon_end THEN
    RAISE EXCEPTION 'SCENARIO_DUE_DATE_OUTSIDE_HORIZON';
  END IF;

  SELECT coalesce(max(line_no),0)+1 INTO v_line_no
    FROM public.planning_scenario_lines
   WHERE scenario_id=p_scenario_id;

  INSERT INTO public.planning_scenario_lines(
    scenario_id,line_no,model_id,production_version_id,product_type_id,mattress_size_id,
    planned_quantity,priority,due_date,target_unit_price,currency_code,notes
  ) VALUES (
    p_scenario_id,v_line_no,v_model_id,v_production_version_id,v_product_type_id,v_mattress_size_id,
    v_quantity,v_priority,v_due_date,
    NULLIF(p_line->>'target_unit_price','')::numeric,
    NULLIF(p_line->>'currency_code',''),
    NULLIF(trim(p_line->>'notes'),'')
  ) RETURNING id INTO v_line_id;

  UPDATE public.planning_scenarios SET updated_at=now() WHERE id=p_scenario_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES(
    'planning_scenario_lines',v_line_id,'INSERT',
    jsonb_build_object('scenario_id',p_scenario_id,'line_no',v_line_no,'model_id',v_model_id,
      'production_version_id',v_production_version_id,'planned_quantity',v_quantity,'due_date',v_due_date),
    auth.uid()
  );

  RETURN v_line_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v19_analyze_scenario_machine_options(p_scenario_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scenario record;
  v_line record;
  v_step record;
  v_candidate record;
  v_rate record;
  v_lines jsonb := '[]'::jsonb;
  v_steps jsonb;
  v_candidates jsonb;
  v_step_result jsonb;
  v_best jsonb;
  v_blockers jsonb := '[]'::jsonb;
  v_required numeric;
  v_available numeric;
  v_utilization numeric;
  v_best_utilization numeric;
  v_best_feasible boolean;
  v_is_feasible boolean;
  v_rate_basis text;
  v_complete_candidates integer;
  v_target_line_type text;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;

  SELECT id, horizon_start, horizon_end, status
    INTO v_scenario
    FROM public.planning_scenarios
   WHERE id=p_scenario_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'SCENARIO_NOT_FOUND'; END IF;
  IF v_scenario.status NOT IN ('draft','calculated','under_review','approved_for_plan') THEN
    RAISE EXCEPTION 'SCENARIO_NOT_ANALYZABLE';
  END IF;

  FOR v_line IN
    SELECT sl.*, pv.routing_version_id, pv.production_line_type AS pv_line_type,
           rv.source_output_quantity
      FROM public.planning_scenario_lines sl
      LEFT JOIN public.production_versions pv ON pv.id=sl.production_version_id
      LEFT JOIN public.manufacturing_routing_versions rv ON rv.id=pv.routing_version_id
     WHERE sl.scenario_id=p_scenario_id
     ORDER BY sl.priority, sl.line_no
  LOOP
    v_steps := '[]'::jsonb;
    IF v_line.production_version_id IS NULL OR v_line.routing_version_id IS NULL OR v_line.source_output_quantity IS NULL OR v_line.source_output_quantity<=0 THEN
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'line_no',v_line.line_no,'reason','approved_production_version_or_routing_source_quantity_missing'));
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('line_no',v_line.line_no,'steps',v_steps));
      CONTINUE;
    END IF;

    FOR v_step IN
      SELECT rs.*
        FROM public.manufacturing_routing_steps rs
       WHERE rs.routing_version_id=v_line.routing_version_id AND NOT rs.is_optional
       ORDER BY rs.step_sequence
    LOOP
      v_candidates := '[]'::jsonb;
      v_best := NULL;
      v_best_utilization := NULL;
      v_best_feasible := false;
      v_complete_candidates := 0;
      v_target_line_type := coalesce(nullif(v_step.production_line_type,'both'),v_line.pv_line_type,'both');

      FOR v_candidate IN
        SELECT fm.id AS machine_id, fm.machine_code, fm.name_ar,
               min(c.candidate_priority) AS candidate_priority
          FROM (
            SELECT v_step.machine_id AS machine_id, 0::integer AS candidate_priority
             WHERE v_step.machine_id IS NOT NULL
            UNION ALL
            SELECT rmo.machine_id, 100 + rmo.priority::integer
              FROM public.routing_step_machine_options rmo
             WHERE rmo.routing_step_id=v_step.id
               AND (rmo.allowed_line_type='both' OR v_target_line_type='both' OR rmo.allowed_line_type=v_target_line_type)
            UNION ALL
            SELECT mc.machine_id, 1000::integer
              FROM public.machine_capabilities mc
             WHERE v_step.operation_code IS NOT NULL
               AND mc.operation_code=v_step.operation_code
               AND mc.is_active
               AND (mc.production_line_type='both' OR v_target_line_type='both' OR mc.production_line_type=v_target_line_type)
          ) c
          JOIN public.factory_machines fm ON fm.id=c.machine_id
         WHERE fm.department_code=v_step.department_code
           AND fm.status='active'
           AND (fm.production_line_type='both' OR v_target_line_type='both' OR fm.production_line_type=v_target_line_type)
         GROUP BY fm.id,fm.machine_code,fm.name_ar
         ORDER BY min(c.candidate_priority),fm.machine_code
      LOOP
        SELECT * INTO v_rate
          FROM public.machine_capacity_rates r
         WHERE r.machine_id=v_candidate.machine_id
           AND (r.operation_code IS NULL OR r.operation_code=v_step.operation_code)
           AND r.effective_from<=v_scenario.horizon_start
           AND (r.effective_to IS NULL OR r.effective_to>=v_scenario.horizon_start)
         ORDER BY (r.operation_code IS NOT NULL) DESC,r.effective_from DESC
         LIMIT 1;

        IF NOT FOUND THEN
          v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
            'machine_id',v_candidate.machine_id,'machine_code',v_candidate.machine_code,
            'machine_name',v_candidate.name_ar,'candidate_priority',v_candidate.candidate_priority,
            'capacity_data_complete',false,'reason','effective_capacity_rate_missing'));
          CONTINUE;
        END IF;

        IF v_rate.output_per_hour IS NOT NULL THEN
          v_required := (v_line.planned_quantity/v_rate.output_per_hour)*60/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes;
          v_rate_basis := 'output_per_hour';
        ELSIF v_rate.cycle_minutes IS NOT NULL AND v_rate.output_per_cycle IS NOT NULL THEN
          v_required := ceil(v_line.planned_quantity/v_rate.output_per_cycle)*v_rate.cycle_minutes/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes;
          v_rate_basis := 'cycle_minutes';
        ELSIF coalesce(v_step.measured_minutes,v_step.estimated_minutes) IS NOT NULL THEN
          v_required := (coalesce(v_step.measured_minutes,v_step.estimated_minutes)/v_line.source_output_quantity)*v_line.planned_quantity/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes;
          v_rate_basis := 'routing_source_time';
        ELSE
          v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
            'machine_id',v_candidate.machine_id,'machine_code',v_candidate.machine_code,
            'machine_name',v_candidate.name_ar,'candidate_priority',v_candidate.candidate_priority,
            'capacity_data_complete',false,'reason','routing_time_and_machine_rate_missing'));
          CONTINUE;
        END IF;

        SELECT coalesce(sum(greatest(
          extract(epoch FROM (b.shift_end_at-b.shift_start_at))/60
          - s.break_minutes - coalesce(down.down_minutes,0),0)),0)
          INTO v_available
          FROM public.machine_calendar_shifts s
          JOIN LATERAL generate_series(v_scenario.horizon_start,v_scenario.horizon_end,interval '1 day') d(day)
            ON extract(dow FROM d.day)::integer=s.weekday
          CROSS JOIN LATERAL (
            SELECT (d.day::date+s.shift_start) AS shift_start_at,
                   ((d.day::date+s.shift_end)+CASE WHEN s.shift_end<=s.shift_start THEN interval '1 day' ELSE interval '0 day' END) AS shift_end_at
          ) b
          LEFT JOIN LATERAL (
            SELECT sum(greatest(extract(epoch FROM (least(dw.ends_at,b.shift_end_at)-greatest(dw.starts_at,b.shift_start_at)))/60,0)) AS down_minutes
              FROM public.machine_downtime_windows dw
             WHERE dw.machine_id=v_candidate.machine_id
               AND dw.status IN ('scheduled','in_progress')
               AND dw.starts_at<b.shift_end_at AND dw.ends_at>b.shift_start_at
          ) down ON true
         WHERE s.machine_id=v_candidate.machine_id
           AND s.is_active
           AND s.effective_from<=d.day::date
           AND (s.effective_to IS NULL OR s.effective_to>=d.day::date);

        IF v_available<=0 THEN
          v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
            'machine_id',v_candidate.machine_id,'machine_code',v_candidate.machine_code,
            'machine_name',v_candidate.name_ar,'candidate_priority',v_candidate.candidate_priority,
            'capacity_data_complete',false,'required_minutes',round(v_required,3),
            'reason','shift_calendar_missing_or_fully_blocked'));
          CONTINUE;
        END IF;

        v_complete_candidates := v_complete_candidates+1;
        v_utilization := round(v_required/nullif(v_available,0)*100,3);
        v_is_feasible := v_required<=v_available;
        v_candidates := v_candidates || jsonb_build_array(jsonb_build_object(
          'machine_id',v_candidate.machine_id,'machine_code',v_candidate.machine_code,
          'machine_name',v_candidate.name_ar,'candidate_priority',v_candidate.candidate_priority,
          'capacity_data_complete',true,'required_minutes',round(v_required,3),
          'available_minutes',round(v_available,3),'utilization_percent',v_utilization,
          'feasible',v_is_feasible,'rate_basis',v_rate_basis,'capacity_rate_id',v_rate.id));

        IF v_best IS NULL
           OR (v_is_feasible AND NOT v_best_feasible)
           OR (v_is_feasible=v_best_feasible AND v_utilization<v_best_utilization) THEN
          v_best := jsonb_build_object(
            'machine_id',v_candidate.machine_id,'machine_code',v_candidate.machine_code,
            'machine_name',v_candidate.name_ar,'required_minutes',round(v_required,3),
            'available_minutes',round(v_available,3),'utilization_percent',v_utilization,
            'feasible',v_is_feasible,'rate_basis',v_rate_basis,'capacity_rate_id',v_rate.id);
          v_best_utilization := v_utilization;
          v_best_feasible := v_is_feasible;
        END IF;
      END LOOP;

      IF v_complete_candidates=0 THEN
        v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
          'line_no',v_line.line_no,'step_sequence',v_step.step_sequence,
          'operation_code',v_step.operation_code,'department_code',v_step.department_code,
          'reason',CASE WHEN jsonb_array_length(v_candidates)=0 THEN 'no_qualified_machine_options' ELSE 'no_candidate_with_complete_capacity_data' END));
      END IF;

      v_step_result := jsonb_build_object(
        'line_no',v_line.line_no,'step_sequence',v_step.step_sequence,
        'operation_code',v_step.operation_code,'operation_name_ar',v_step.operation_name_ar,
        'department_code',v_step.department_code,'candidate_count',jsonb_array_length(v_candidates),
        'complete_candidate_count',v_complete_candidates,
        'recommendation_status',CASE WHEN v_best IS NULL THEN 'blocked' WHEN v_best_feasible THEN 'feasible' ELSE 'least_overloaded' END,
        'recommended_machine',v_best,'candidates',v_candidates);
      v_steps := v_steps || jsonb_build_array(v_step_result);
    END LOOP;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'line_no',v_line.line_no,'model_id',v_line.model_id,
      'planned_quantity',v_line.planned_quantity,'steps',v_steps));
  END LOOP;

  RETURN jsonb_build_object(
    'scenario_id',p_scenario_id,'horizon_start',v_scenario.horizon_start,
    'horizon_end',v_scenario.horizon_end,'lines',v_lines,'blockers',v_blockers,
    'selection_policy','Choose the feasible candidate with the lowest utilization; if none is feasible, show the least overloaded candidate. No routing assignment is changed.');
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v19_add_scenario_line(uuid,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v19_analyze_scenario_machine_options(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v19_add_scenario_line(uuid,jsonb),public.sleepee_v19_analyze_scenario_machine_options(uuid) TO authenticated;

COMMIT;
