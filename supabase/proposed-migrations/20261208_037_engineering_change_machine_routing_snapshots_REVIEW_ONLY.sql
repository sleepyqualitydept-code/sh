-- REVIEW_ONLY: machine-aware routing release, immutable engineering snapshots, and controlled Engineering Change lifecycle.
-- DO NOT RUN before reviewing the live schema, RLS policies, Staging backup, and factory master-data decisions.
BEGIN;

DO $$
DECLARE v_missing text[] := ARRAY[]::text[]; v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'factory_machines','machine_capabilities','machine_capacity_rates','machine_calendar_shifts','machine_downtime_windows','routing_step_machine_options',
    'manufacturing_routing_versions','manufacturing_routing_steps','production_versions',
    'production_order_lines','product_bom_versions','product_bom_components','product_design_versions','product_design_assets','product_design_layers','model_engineering_specs','raw_materials','profiles','models','audit_logs'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN v_missing := array_append(v_missing, v_table); END IF;
  END LOOP;
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'SLEEPEE_V037_PREFLIGHT_FAILED: missing required tables: %', array_to_string(v_missing, ', ');
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V037_PREFLIGHT_FAILED: canonical role helper is missing';
  END IF;
  IF to_regclass('public.uq_sleepee_v37_routing_step_single_preferred_option') IS NOT NULL
     OR to_regprocedure('public.sleepee_v23_transition_engineering_change(uuid,text,text,date,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V037_PREFLIGHT_FAILED: v2.2.1 database objects already exist; inspect deployment state';
  END IF;
  IF to_regclass('public.engineering_change_requests') IS NOT NULL
     OR to_regclass('public.engineering_change_events') IS NOT NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V037_PREFLIGHT_FAILED: Engineering Change objects already exist; inspect deployment state';
  END IF;
END $$;

-- Remove operational defaults that could silently invent factory facts.
ALTER TABLE public.factory_machines
  ALTER COLUMN production_line_type DROP DEFAULT,
  ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.factory_machines ADD COLUMN IF NOT EXISTS source_reference text;
ALTER TABLE public.factory_machines ADD CONSTRAINT factory_machine_active_source_required_v37 CHECK (status <> 'active' OR (source_reference IS NOT NULL AND length(btrim(source_reference)) >= 3)) NOT VALID;
ALTER TABLE public.machine_capabilities
  ALTER COLUMN production_line_type DROP DEFAULT;
ALTER TABLE public.machine_capacity_rates
  ALTER COLUMN setup_minutes DROP DEFAULT,
  ALTER COLUMN efficiency_factor DROP DEFAULT;
ALTER TABLE public.machine_calendar_shifts
  ALTER COLUMN break_minutes DROP DEFAULT,
  ALTER COLUMN is_active DROP DEFAULT;

ALTER TABLE public.machine_capabilities
  ADD CONSTRAINT machine_capability_source_required_v37
    CHECK (length(btrim(operation_code)) > 0 AND length(btrim(operation_name_ar)) > 0 AND source_reference IS NOT NULL AND length(btrim(source_reference)) >= 3) NOT VALID;
ALTER TABLE public.machine_capacity_rates
  ADD CONSTRAINT machine_capacity_source_required_v37
    CHECK (source_reference IS NOT NULL AND length(btrim(source_reference)) >= 3) NOT VALID,
  ADD CONSTRAINT machine_capacity_value_required_v37
    CHECK (output_per_hour IS NOT NULL OR output_per_cycle IS NOT NULL OR cycle_minutes IS NOT NULL) NOT VALID;
ALTER TABLE public.machine_downtime_windows
  ADD CONSTRAINT machine_downtime_reason_required_v37
    CHECK (reason IS NOT NULL AND length(btrim(reason)) >= 4) NOT VALID;
ALTER TABLE public.routing_step_machine_options
  ADD CONSTRAINT routing_machine_option_reason_required_v37
    CHECK (selection_reason IS NOT NULL AND length(btrim(selection_reason)) >= 4) NOT VALID;

-- 1. Capture the complete approved engineering definition once on Production Version approval.
ALTER TABLE public.production_versions
  ADD COLUMN IF NOT EXISTS engineering_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS engineering_snapshot_fingerprint text,
  ADD COLUMN IF NOT EXISTS engineering_snapshot_captured_at timestamptz;

CREATE OR REPLACE FUNCTION public.sleepee_v37_capture_production_version_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_snapshot jsonb; v_missing integer; v_step_count integer; v_capture boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.engineering_snapshot <> '{}'::jsonb THEN
      IF (NEW.engineering_snapshot, NEW.engineering_snapshot_fingerprint, NEW.engineering_snapshot_captured_at)
         IS DISTINCT FROM
         (OLD.engineering_snapshot, OLD.engineering_snapshot_fingerprint, OLD.engineering_snapshot_captured_at) THEN
        RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_SNAPSHOT_IMMUTABLE: approved engineering snapshot cannot be changed';
      END IF;
      RETURN NEW;
    END IF;
    v_capture := NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved';
  ELSIF TG_OP = 'INSERT' THEN
    v_capture := NEW.status = 'approved';
  END IF;

  IF v_capture THEN
    SELECT count(*) INTO v_step_count FROM public.manufacturing_routing_steps WHERE routing_version_id = NEW.routing_version_id;
    IF v_step_count = 0 THEN RAISE EXCEPTION 'SLEEPEE_V037_PRODUCTION_VERSION_ROUTING_EMPTY'; END IF;
    SELECT count(*) INTO v_missing FROM public.manufacturing_routing_steps rs
    LEFT JOIN public.factory_machines fm ON fm.id = rs.machine_id
    WHERE rs.routing_version_id = NEW.routing_version_id AND NOT rs.is_optional
      AND (rs.machine_id IS NULL OR nullif(btrim(rs.operation_code), '') IS NULL OR nullif(btrim(rs.source_reference), '') IS NULL
        OR fm.id IS NULL OR fm.status <> 'active' OR fm.department_code <> rs.department_code OR fm.source_reference IS NULL OR length(btrim(fm.source_reference)) < 3
        OR (fm.production_line_type <> 'both' AND fm.production_line_type <> NEW.production_line_type)
        OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc WHERE mc.machine_id = rs.machine_id
          AND mc.operation_code = rs.operation_code AND mc.is_active
          AND (mc.production_line_type = 'both' OR mc.production_line_type = NEW.production_line_type))
        OR EXISTS (SELECT 1 FROM public.routing_step_machine_options rmo
          JOIN public.factory_machines afm ON afm.id = rmo.machine_id
          WHERE rmo.routing_step_id = rs.id
            AND (afm.status <> 'active' OR afm.department_code <> rs.department_code OR afm.source_reference IS NULL OR length(btrim(afm.source_reference)) < 3
              OR (afm.production_line_type <> 'both' AND afm.production_line_type <> NEW.production_line_type)
              OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities amc WHERE amc.machine_id = afm.id
                AND amc.operation_code = rs.operation_code AND amc.is_active
                AND (amc.production_line_type = 'both' OR amc.production_line_type = NEW.production_line_type)))));
    IF v_missing > 0 THEN RAISE EXCEPTION 'SLEEPEE_V037_PRODUCTION_VERSION_APPROVAL_BLOCKED_MACHINE_COMPATIBILITY: % required operations are not compatible with the selected production line', v_missing; END IF;
    SELECT jsonb_build_object(
      'snapshot_schema', 'sleepee-engineering-snapshot-v1',
      'captured_at', now(),
      'model_id', NEW.model_id,
      'production_version', to_jsonb(NEW) - 'engineering_snapshot' - 'engineering_snapshot_fingerprint' - 'engineering_snapshot_captured_at',
      'model_spec', (SELECT to_jsonb(ms) FROM public.model_engineering_specs ms WHERE ms.model_id = NEW.model_id),
      'bom', jsonb_build_object(
        'version', (SELECT to_jsonb(bv) FROM public.product_bom_versions bv WHERE bv.id = NEW.bom_version_id),
        'components', (SELECT coalesce(jsonb_agg(to_jsonb(bc) || jsonb_build_object('material', CASE WHEN rm.id IS NULL THEN NULL ELSE to_jsonb(rm) END) ORDER BY bc.sequence_no), '[]'::jsonb) FROM public.product_bom_components bc LEFT JOIN public.raw_materials rm ON rm.id = bc.material_id WHERE bc.bom_version_id = NEW.bom_version_id)
      ),
      'routing', jsonb_build_object(
        'version', (SELECT to_jsonb(rv) FROM public.manufacturing_routing_versions rv WHERE rv.id = NEW.routing_version_id),
        'steps', (SELECT coalesce(jsonb_agg(
          to_jsonb(rs) || jsonb_build_object(
            'machine', CASE WHEN fm.id IS NULL THEN NULL ELSE to_jsonb(fm) END,
            'machine_capabilities', coalesce((SELECT jsonb_agg(to_jsonb(mc) ORDER BY mc.operation_code) FROM public.machine_capabilities mc WHERE mc.machine_id = fm.id AND mc.is_active), '[]'::jsonb),
            'machine_capacity_rates', coalesce((SELECT jsonb_agg(to_jsonb(mcr) ORDER BY mcr.effective_from) FROM public.machine_capacity_rates mcr WHERE mcr.machine_id = fm.id AND mcr.effective_from <= coalesce(NEW.effective_from, current_date) AND (mcr.effective_to IS NULL OR mcr.effective_to >= coalesce(NEW.effective_from, current_date))), '[]'::jsonb),
            'machine_shifts', coalesce((SELECT jsonb_agg(to_jsonb(ms) ORDER BY ms.weekday, ms.shift_start) FROM public.machine_calendar_shifts ms WHERE ms.machine_id = fm.id AND ms.is_active AND ms.effective_from <= coalesce(NEW.effective_from, current_date) AND (ms.effective_to IS NULL OR ms.effective_to >= coalesce(NEW.effective_from, current_date))), '[]'::jsonb),
            'machine_downtime', coalesce((SELECT jsonb_agg(to_jsonb(md) ORDER BY md.starts_at) FROM public.machine_downtime_windows md WHERE md.machine_id = fm.id AND md.status IN ('scheduled','in_progress') AND md.ends_at >= coalesce(NEW.effective_from::timestamptz, now())), '[]'::jsonb),
            'machine_options', coalesce((SELECT jsonb_agg(to_jsonb(rmo) || jsonb_build_object(
              'machine', to_jsonb(afm),
              'capabilities', coalesce((SELECT jsonb_agg(to_jsonb(amc) ORDER BY amc.operation_code) FROM public.machine_capabilities amc WHERE amc.machine_id = afm.id AND amc.is_active), '[]'::jsonb),
              'capacity_rates', coalesce((SELECT jsonb_agg(to_jsonb(amr) ORDER BY amr.effective_from) FROM public.machine_capacity_rates amr WHERE amr.machine_id = afm.id AND amr.effective_from <= coalesce(NEW.effective_from, current_date) AND (amr.effective_to IS NULL OR amr.effective_to >= coalesce(NEW.effective_from, current_date))), '[]'::jsonb),
              'shifts', coalesce((SELECT jsonb_agg(to_jsonb(ams) ORDER BY ams.weekday, ams.shift_start) FROM public.machine_calendar_shifts ams WHERE ams.machine_id = afm.id AND ams.is_active AND ams.effective_from <= coalesce(NEW.effective_from, current_date) AND (ams.effective_to IS NULL OR ams.effective_to >= coalesce(NEW.effective_from, current_date))), '[]'::jsonb),
              'downtime', coalesce((SELECT jsonb_agg(to_jsonb(amd) ORDER BY amd.starts_at) FROM public.machine_downtime_windows amd WHERE amd.machine_id = afm.id AND amd.status IN ('scheduled','in_progress') AND amd.ends_at >= coalesce(NEW.effective_from::timestamptz, now())), '[]'::jsonb)
            ) ORDER BY rmo.priority) FROM public.routing_step_machine_options rmo JOIN public.factory_machines afm ON afm.id = rmo.machine_id WHERE rmo.routing_step_id = rs.id), '[]'::jsonb)
          ) ORDER BY rs.step_sequence
        ), '[]'::jsonb) FROM public.manufacturing_routing_steps rs LEFT JOIN public.factory_machines fm ON fm.id = rs.machine_id WHERE rs.routing_version_id = NEW.routing_version_id)
      ),
      'design', CASE WHEN NEW.design_version_id IS NULL THEN NULL ELSE jsonb_build_object(
        'version', (SELECT to_jsonb(dv) FROM public.product_design_versions dv WHERE dv.id = NEW.design_version_id),
        'layers', (SELECT coalesce(jsonb_agg(to_jsonb(dl) ORDER BY dl.display_order), '[]'::jsonb) FROM public.product_design_layers dl WHERE dl.design_version_id = NEW.design_version_id),
        'assets', (SELECT coalesce(jsonb_agg(to_jsonb(da) ORDER BY da.uploaded_at), '[]'::jsonb) FROM public.product_design_assets da WHERE da.design_version_id = NEW.design_version_id)
      ) END
    ) INTO v_snapshot;
    NEW.engineering_snapshot := coalesce(v_snapshot, '{}'::jsonb);
    NEW.engineering_snapshot_fingerprint := md5(NEW.engineering_snapshot::text);
    NEW.engineering_snapshot_captured_at := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_capture_production_version_snapshot
BEFORE INSERT OR UPDATE ON public.production_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_capture_production_version_snapshot();

CREATE OR REPLACE FUNCTION public.sleepee_v37_apply_order_line_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_snapshot jsonb;
BEGIN
  IF NEW.production_version_id IS NOT NULL THEN
    SELECT engineering_snapshot INTO v_snapshot FROM public.production_versions
    WHERE id = NEW.production_version_id AND status = 'approved';
    IF v_snapshot IS NOT NULL AND v_snapshot <> '{}'::jsonb THEN
      NEW.engineering_snapshot := v_snapshot;
    ELSIF NEW.engineering_snapshot IS NULL OR NEW.engineering_snapshot = '{}'::jsonb THEN
      RAISE EXCEPTION 'SLEEPEE_V037_PRODUCTION_VERSION_SNAPSHOT_MISSING: approved Production Version has neither a captured snapshot nor an explicit legacy snapshot';
    ELSE
      NEW.engineering_snapshot := NEW.engineering_snapshot || jsonb_build_object('snapshot_schema','legacy-pre-v2.2.1','machine_master_included',false,'legacy_snapshot_warning','This Production Version was approved before machine-aware immutable snapshots were introduced.');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_apply_order_line_snapshot
BEFORE INSERT ON public.production_order_lines
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_apply_order_line_snapshot();

-- 2. Machine compatibility is checked by PostgreSQL, not only by the UI.
CREATE OR REPLACE FUNCTION public.sleepee_v37_validate_routing_step_machine()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_machine public.factory_machines%ROWTYPE;
BEGIN
  IF NEW.machine_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO v_machine FROM public.factory_machines WHERE id = NEW.machine_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_NOT_FOUND'; END IF;
  IF v_machine.status <> 'active' THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_NOT_ACTIVE'; END IF;
  IF v_machine.source_reference IS NULL OR length(btrim(v_machine.source_reference)) < 3 THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_SOURCE_REFERENCE_REQUIRED'; END IF;
  IF v_machine.department_code IS DISTINCT FROM NEW.department_code THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_DEPARTMENT_MISMATCH'; END IF;
  IF NEW.production_line_type IS NOT NULL AND NEW.production_line_type <> 'both'
     AND v_machine.production_line_type <> 'both' AND NEW.production_line_type <> v_machine.production_line_type THEN
    RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_LINE_TYPE_MISMATCH';
  END IF;
  IF NEW.operation_code IS NULL OR btrim(NEW.operation_code) = '' THEN
    RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPERATION_CODE_REQUIRED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc WHERE mc.machine_id = NEW.machine_id AND mc.operation_code = NEW.operation_code AND mc.is_active
    AND (mc.production_line_type = 'both' OR NEW.production_line_type = 'both' OR mc.production_line_type = NEW.production_line_type)) THEN
    RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_CAPABILITY_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_validate_routing_step_machine
BEFORE INSERT OR UPDATE OF machine_id, department_code, operation_code, production_line_type, routing_version_id
ON public.manufacturing_routing_steps
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_validate_routing_step_machine();

CREATE OR REPLACE FUNCTION public.sleepee_v37_validate_machine_capacity_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.output_per_hour IS NULL AND NEW.output_per_cycle IS NULL AND NEW.cycle_minutes IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V037_MACHINE_CAPACITY_VALUE_REQUIRED';
  END IF;
  IF NEW.operation_code IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.machine_capabilities mc
    WHERE mc.machine_id = NEW.machine_id AND mc.operation_code = NEW.operation_code AND mc.is_active
  ) THEN
    RAISE EXCEPTION 'SLEEPEE_V037_MACHINE_CAPACITY_OPERATION_NOT_SUPPORTED';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_validate_machine_capacity_rate
BEFORE INSERT OR UPDATE OF machine_id, operation_code, output_per_hour, output_per_cycle, cycle_minutes
ON public.machine_capacity_rates
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_validate_machine_capacity_rate();

CREATE OR REPLACE FUNCTION public.sleepee_v37_validate_routing_machine_option()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_step public.manufacturing_routing_steps%ROWTYPE; v_machine public.factory_machines%ROWTYPE;
BEGIN
  SELECT * INTO v_step FROM public.manufacturing_routing_steps WHERE id = NEW.routing_step_id;
  SELECT * INTO v_machine FROM public.factory_machines WHERE id = NEW.machine_id;
  IF v_step.id IS NULL OR v_machine.id IS NULL THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_REFERENCE_MISSING'; END IF;
  IF v_machine.status <> 'active' OR v_machine.department_code <> v_step.department_code THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_INCOMPATIBLE'; END IF;
  IF v_machine.source_reference IS NULL OR length(btrim(v_machine.source_reference)) < 3 THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_SOURCE_REQUIRED'; END IF;
  IF v_step.machine_id = NEW.machine_id THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_DUPLICATES_PRIMARY'; END IF;
  IF v_step.production_line_type IS NOT NULL AND v_step.production_line_type <> 'both' AND v_machine.production_line_type <> 'both' AND v_step.production_line_type <> v_machine.production_line_type THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_LINE_TYPE_MISMATCH'; END IF;
  IF v_step.operation_code IS NULL OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc WHERE mc.machine_id = NEW.machine_id AND mc.operation_code = v_step.operation_code AND mc.is_active
    AND (mc.production_line_type = 'both' OR NEW.allowed_line_type = 'both' OR mc.production_line_type = NEW.allowed_line_type)) THEN
    RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_MACHINE_OPTION_CAPABILITY_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_validate_routing_machine_option
BEFORE INSERT OR UPDATE ON public.routing_step_machine_options
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_validate_routing_machine_option();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.routing_step_machine_options WHERE is_preferred GROUP BY routing_step_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'SLEEPEE_V037_PREFLIGHT_FAILED: duplicate preferred alternative machines exist for a routing step';
  END IF;
END $$;
CREATE UNIQUE INDEX uq_sleepee_v37_routing_step_single_preferred_option
ON public.routing_step_machine_options(routing_step_id) WHERE is_preferred;

CREATE OR REPLACE FUNCTION public.sleepee_v37_normalize_preferred_machine_option()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.is_preferred THEN
    PERFORM 1 FROM public.manufacturing_routing_steps WHERE id = NEW.routing_step_id FOR UPDATE;
    UPDATE public.routing_step_machine_options
    SET is_preferred = false
    WHERE routing_step_id = NEW.routing_step_id AND id IS DISTINCT FROM NEW.id AND is_preferred;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_normalize_preferred_machine_option
BEFORE INSERT OR UPDATE OF is_preferred, routing_step_id ON public.routing_step_machine_options
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_normalize_preferred_machine_option();

CREATE OR REPLACE FUNCTION public.sleepee_v37_require_machine_routing_on_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_missing integer;
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    SELECT count(*) INTO v_missing FROM public.manufacturing_routing_steps rs
    LEFT JOIN public.factory_machines fm ON fm.id = rs.machine_id
    WHERE rs.routing_version_id = NEW.id AND NOT rs.is_optional
      AND (rs.machine_id IS NULL OR nullif(btrim(rs.operation_code), '') IS NULL OR nullif(btrim(rs.source_reference), '') IS NULL
        OR fm.id IS NULL OR fm.status <> 'active' OR fm.department_code <> rs.department_code OR fm.source_reference IS NULL OR length(btrim(fm.source_reference)) < 3
        OR (rs.production_line_type IS NOT NULL AND rs.production_line_type <> 'both' AND fm.production_line_type <> 'both' AND fm.production_line_type <> rs.production_line_type)
        OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities mc WHERE mc.machine_id = rs.machine_id
          AND mc.operation_code = rs.operation_code AND mc.is_active
          AND (mc.production_line_type = 'both' OR rs.production_line_type = 'both' OR mc.production_line_type = rs.production_line_type))
        OR EXISTS (SELECT 1 FROM public.routing_step_machine_options rmo
          JOIN public.factory_machines afm ON afm.id = rmo.machine_id
          WHERE rmo.routing_step_id = rs.id
            AND (afm.status <> 'active' OR afm.department_code <> rs.department_code
              OR (rs.production_line_type IS NOT NULL AND rs.production_line_type <> 'both' AND afm.production_line_type <> 'both' AND afm.production_line_type <> rs.production_line_type)
              OR NOT EXISTS (SELECT 1 FROM public.machine_capabilities amc WHERE amc.machine_id = afm.id
                AND amc.operation_code = rs.operation_code AND amc.is_active))));
    IF v_missing > 0 THEN RAISE EXCEPTION 'SLEEPEE_V037_ROUTING_APPROVAL_BLOCKED_MACHINE_ASSIGNMENT: % required operations need a registered compatible machine and capability code', v_missing; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_require_machine_routing_on_approval
BEFORE UPDATE OF status ON public.manufacturing_routing_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_require_machine_routing_on_approval();

-- 3. Controlled Engineering Change request and append-only event history.
CREATE TABLE public.engineering_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  change_number text NOT NULL UNIQUE DEFAULT ('ECR-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE RESTRICT,
  affected_production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  resulting_production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  change_type text NOT NULL CHECK (change_type IN ('material','dimension','construction','routing','machine','quality','label','other')),
  title text NOT NULL CHECK (length(btrim(title)) > 2),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 8),
  impact_assessment text,
  source_reference text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','in_review','approved','rejected','implemented','cancelled')),
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  effective_date date,
  implemented_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT engineering_change_result_version_model_check CHECK (resulting_production_version_id IS NULL OR affected_production_version_id IS NULL OR resulting_production_version_id <> affected_production_version_id)
);
CREATE OR REPLACE FUNCTION public.sleepee_v37_validate_engineering_change_model_refs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE v_version_model uuid;
BEGIN
  IF NEW.affected_production_version_id IS NOT NULL THEN
    SELECT model_id INTO v_version_model FROM public.production_versions WHERE id = NEW.affected_production_version_id;
    IF v_version_model IS DISTINCT FROM NEW.model_id THEN RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_CHANGE_AFFECTED_VERSION_MODEL_MISMATCH'; END IF;
  END IF;
  IF NEW.resulting_production_version_id IS NOT NULL THEN
    SELECT model_id INTO v_version_model FROM public.production_versions WHERE id = NEW.resulting_production_version_id;
    IF v_version_model IS DISTINCT FROM NEW.model_id THEN RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_CHANGE_RESULT_VERSION_MODEL_MISMATCH'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_validate_engineering_change_model_refs
BEFORE INSERT OR UPDATE OF model_id, affected_production_version_id, resulting_production_version_id
ON public.engineering_change_requests
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_validate_engineering_change_model_refs();

CREATE INDEX idx_engineering_change_model_status ON public.engineering_change_requests(model_id, status, created_at DESC);
CREATE INDEX idx_engineering_change_requested_by ON public.engineering_change_requests(requested_by, created_at DESC);

CREATE TABLE public.engineering_change_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.engineering_change_requests(id) ON DELETE RESTRICT,
  from_status text,
  to_status text NOT NULL,
  action text NOT NULL,
  rationale text NOT NULL CHECK (length(btrim(rationale)) >= 8),
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_role text NOT NULL,
  effective_date date,
  resulting_production_version_id uuid REFERENCES public.production_versions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_engineering_change_events_request ON public.engineering_change_events(request_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.sleepee_v37_guard_engineering_change_request()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IS DISTINCT FROM NEW.status AND current_setting('sleepee.engineering_change_transition', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_CHANGE_STATUS_RPC_ONLY';
    END IF;
    IF OLD.status <> 'draft' AND (OLD.model_id, OLD.affected_production_version_id, OLD.change_type, OLD.title, OLD.reason, OLD.impact_assessment, OLD.source_reference)
       IS DISTINCT FROM (NEW.model_id, NEW.affected_production_version_id, NEW.change_type, NEW.title, NEW.reason, NEW.impact_assessment, NEW.source_reference) THEN
      RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_CHANGE_EDIT_DRAFT_ONLY';
    END IF;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_guard_engineering_change_request
BEFORE UPDATE ON public.engineering_change_requests
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_guard_engineering_change_request();

CREATE OR REPLACE FUNCTION public.sleepee_v37_prevent_engineering_change_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SLEEPEE_V037_ENGINEERING_CHANGE_EVENTS_APPEND_ONLY';
END;
$$;
CREATE TRIGGER trg_sleepee_v37_engineering_change_events_immutable
BEFORE UPDATE OR DELETE ON public.engineering_change_events
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_prevent_engineering_change_event_mutation();

CREATE OR REPLACE FUNCTION public.sleepee_v37_log_engineering_change_create()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.engineering_change_events(request_id, from_status, to_status, action, rationale, actor_id, actor_role)
  VALUES(NEW.id, NULL, NEW.status, 'create', 'Engineering change request created as a draft.', auth.uid(), public.get_current_user_role());
  INSERT INTO public.audit_logs(table_name, record_id, action_type, new_data, performed_by)
  VALUES('engineering_change_requests', NEW.id, 'INSERT', jsonb_build_object('change_number',NEW.change_number,'model_id',NEW.model_id,'status',NEW.status), auth.uid());
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_log_engineering_change_create
AFTER INSERT ON public.engineering_change_requests
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_log_engineering_change_create();

CREATE OR REPLACE FUNCTION public.sleepee_v37_log_engineering_change_draft_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.status = 'draft' AND NEW.status = 'draft'
     AND (OLD.model_id, OLD.affected_production_version_id, OLD.change_type, OLD.title, OLD.reason, OLD.impact_assessment, OLD.source_reference)
         IS DISTINCT FROM
         (NEW.model_id, NEW.affected_production_version_id, NEW.change_type, NEW.title, NEW.reason, NEW.impact_assessment, NEW.source_reference) THEN
    INSERT INTO public.engineering_change_events(request_id, from_status, to_status, action, rationale, actor_id, actor_role)
    VALUES(NEW.id, OLD.status, NEW.status, 'draft_updated', 'Engineering change draft details updated.', auth.uid(), public.get_current_user_role());
    INSERT INTO public.audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
    VALUES('engineering_change_requests', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sleepee_v37_log_engineering_change_draft_update
AFTER UPDATE OF model_id, affected_production_version_id, change_type, title, reason, impact_assessment, source_reference
ON public.engineering_change_requests
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v37_log_engineering_change_draft_update();

CREATE OR REPLACE FUNCTION public.sleepee_v23_transition_engineering_change(
  p_request_id uuid,
  p_action text,
  p_rationale text,
  p_effective_date date DEFAULT NULL,
  p_resulting_production_version_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE v_request public.engineering_change_requests%ROWTYPE; v_role text; v_next text; v_actor uuid;
BEGIN
  v_actor := auth.uid();
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_FORBIDDEN'; END IF;
  IF length(btrim(coalesce(p_rationale,''))) < 8 THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_RATIONALE_REQUIRED'; END IF;
  SELECT * INTO v_request FROM public.engineering_change_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_NOT_FOUND'; END IF;
  v_next := CASE p_action
    WHEN 'submit' THEN 'submitted'
    WHEN 'start_review' THEN 'in_review'
    WHEN 'approve' THEN 'approved'
    WHEN 'reject' THEN 'rejected'
    WHEN 'implement' THEN 'implemented'
    WHEN 'cancel' THEN 'cancelled'
    ELSE NULL END;
  IF v_next IS NULL THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_ACTION_INVALID'; END IF;
  IF p_action = 'submit' AND length(btrim(coalesce(v_request.impact_assessment,''))) < 8 THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_IMPACT_ASSESSMENT_REQUIRED'; END IF;
  IF (p_action = 'submit' AND v_request.status <> 'draft')
    OR (p_action = 'start_review' AND v_request.status <> 'submitted')
    OR (p_action IN ('approve','reject') AND v_request.status <> 'in_review')
    OR (p_action = 'implement' AND v_request.status <> 'approved')
    OR (p_action = 'cancel' AND v_request.status NOT IN ('draft','submitted')) THEN
    RAISE EXCEPTION 'ENGINEERING_CHANGE_TRANSITION_INVALID: % -> %', v_request.status, p_action;
  END IF;
  IF p_action = 'implement' THEN
    IF p_effective_date IS NULL OR p_resulting_production_version_id IS NULL THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_IMPLEMENTATION_FIELDS_REQUIRED'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.production_versions pv WHERE pv.id = p_resulting_production_version_id AND pv.model_id = v_request.model_id AND pv.status = 'approved' AND pv.engineering_snapshot <> '{}'::jsonb) THEN
      RAISE EXCEPTION 'ENGINEERING_CHANGE_RESULT_VERSION_NOT_APPROVED_FOR_MODEL';
    END IF;
  END IF;
  IF p_action IN ('approve','reject','implement','start_review') AND v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_CHANGE_REVIEW_FORBIDDEN'; END IF;
  PERFORM set_config('sleepee.engineering_change_transition', 'on', true);
  UPDATE public.engineering_change_requests SET
    status = v_next,
    submitted_at = CASE WHEN p_action = 'submit' THEN now() ELSE submitted_at END,
    reviewed_by = CASE WHEN p_action IN ('start_review','approve','reject') THEN v_actor ELSE reviewed_by END,
    reviewed_at = CASE WHEN p_action IN ('approve','reject') THEN now() ELSE reviewed_at END,
    approved_by = CASE WHEN p_action = 'approve' THEN v_actor ELSE approved_by END,
    approved_at = CASE WHEN p_action = 'approve' THEN now() ELSE approved_at END,
    effective_date = CASE WHEN p_action = 'implement' THEN p_effective_date ELSE effective_date END,
    resulting_production_version_id = CASE WHEN p_action = 'implement' THEN p_resulting_production_version_id ELSE resulting_production_version_id END,
    implemented_at = CASE WHEN p_action = 'implement' THEN now() ELSE implemented_at END
  WHERE id = p_request_id;
  INSERT INTO public.engineering_change_events(request_id, from_status, to_status, action, rationale, actor_id, actor_role, effective_date, resulting_production_version_id)
  VALUES(p_request_id, v_request.status, v_next, p_action, btrim(p_rationale), v_actor, v_role, p_effective_date, p_resulting_production_version_id);
  INSERT INTO public.audit_logs(table_name, record_id, action_type, new_data, performed_by)
  VALUES('engineering_change_requests', p_request_id, 'UPDATE', jsonb_build_object('from_status',v_request.status,'to_status',v_next,'rationale',btrim(p_rationale)), v_actor);
  RETURN p_request_id;
END;
$$;

ALTER TABLE public.engineering_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engineering_change_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.engineering_change_requests TO authenticated;
GRANT SELECT ON public.engineering_change_events TO authenticated;
REVOKE ALL ON FUNCTION public.sleepee_v23_transition_engineering_change(uuid,text,text,date,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v23_transition_engineering_change(uuid,text,text,date,uuid) TO authenticated;
CREATE POLICY sleepee_v37_engineering_change_requests_select ON public.engineering_change_requests
FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Read Only User') OR requested_by = auth.uid());
CREATE POLICY sleepee_v37_engineering_change_requests_insert ON public.engineering_change_requests
FOR INSERT TO authenticated WITH CHECK (public.get_current_user_role() IN ('Administrator','Production Manager') AND requested_by = auth.uid());
CREATE POLICY sleepee_v37_engineering_change_requests_update ON public.engineering_change_requests
FOR UPDATE TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager') AND status = 'draft')
WITH CHECK (public.get_current_user_role() IN ('Administrator','Production Manager'));
CREATE POLICY sleepee_v37_engineering_change_events_select ON public.engineering_change_events
FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Read Only User'));

COMMENT ON TABLE public.engineering_change_requests IS 'Controlled engineering change lifecycle. Request records are draft-editable; status transitions require the guarded RPC and append-only event ledger.';
COMMENT ON TABLE public.engineering_change_events IS 'Append-only engineering change state-transition evidence.';
COMMENT ON COLUMN public.production_versions.engineering_snapshot IS 'Immutable engineering definition captured when the Production Version is approved; order lines inherit this snapshot.';

COMMIT;
