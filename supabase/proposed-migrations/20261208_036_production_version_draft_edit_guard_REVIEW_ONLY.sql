-- REVIEW_ONLY: protect Production Version engineering references and allow edits only on draft records.
-- DO NOT EXECUTE before reviewing the live schema, RLS policies, and Staging backup/preflight.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.production_versions') IS NULL
     OR to_regclass('public.product_bom_versions') IS NULL
     OR to_regclass('public.manufacturing_routing_versions') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V036_PREFLIGHT_FAILED: required engineering tables are missing';
  END IF;
  IF to_regprocedure('public.sleepee_v36_guard_production_version_draft_edit()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v36_production_version_draft_edit_guard' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'SLEEPEE_V036_PREFLIGHT_FAILED: guard already exists; inspect before applying';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v36_guard_production_version_draft_edit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_bom_model uuid;
  v_bom_status text;
  v_routing_model uuid;
  v_routing_status text;
  v_design_model uuid;
  v_design_status text;
BEGIN
  IF OLD.model_id IS DISTINCT FROM NEW.model_id THEN
    RAISE EXCEPTION 'SLEEPEE_PRODUCTION_VERSION_MODEL_IMMUTABLE: model_id cannot be changed';
  END IF;

  IF (OLD.version_code, OLD.bom_version_id, OLD.routing_version_id, OLD.design_version_id, OLD.production_line_type)
     IS DISTINCT FROM
     (NEW.version_code, NEW.bom_version_id, NEW.routing_version_id, NEW.design_version_id, NEW.production_line_type) THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'SLEEPEE_PRODUCTION_VERSION_IMMUTABLE: engineering references can be edited only while status is draft';
    END IF;

    SELECT model_id, status INTO v_bom_model, v_bom_status
    FROM public.product_bom_versions WHERE id = NEW.bom_version_id;
    SELECT model_id, status INTO v_routing_model, v_routing_status
    FROM public.manufacturing_routing_versions WHERE id = NEW.routing_version_id;

    IF v_bom_model IS DISTINCT FROM NEW.model_id OR v_bom_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'SLEEPEE_PRODUCTION_VERSION_INVALID_BOM: BOM must belong to the same model and be approved';
    END IF;
    IF v_routing_model IS DISTINCT FROM NEW.model_id OR v_routing_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'SLEEPEE_PRODUCTION_VERSION_INVALID_ROUTING: Routing must belong to the same model and be approved';
    END IF;
    IF NEW.design_version_id IS NOT NULL THEN
      SELECT model_id, status INTO v_design_model, v_design_status
      FROM public.product_design_versions WHERE id = NEW.design_version_id;
      IF v_design_model IS DISTINCT FROM NEW.model_id OR v_design_status IS DISTINCT FROM 'approved' THEN
        RAISE EXCEPTION 'SLEEPEE_PRODUCTION_VERSION_INVALID_DESIGN: CAD must belong to the same model and be approved';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sleepee_v36_production_version_draft_edit_guard
BEFORE UPDATE ON public.production_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v36_guard_production_version_draft_edit();

CREATE OR REPLACE FUNCTION public.sleepee_v36_update_production_version_draft(
  p_version_id uuid, p_version_code text, p_bom_version_id uuid, p_routing_version_id uuid,
  p_design_version_id uuid, p_production_line_type text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text; v_model uuid; v_status text; v_ref_model uuid; v_design_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'ENGINEERING_APPROVAL_FORBIDDEN';
  END IF;
  IF nullif(btrim(p_version_code),'') IS NULL OR p_production_line_type NOT IN ('manual','automatic') THEN
    RAISE EXCEPTION 'PRODUCTION_VERSION_REQUIRED_FIELDS';
  END IF;
  SELECT model_id,status INTO v_model,v_status
  FROM public.production_versions WHERE id=p_version_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_FOUND'; END IF;
  IF v_status <> 'draft' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_EDIT_DRAFT_ONLY'; END IF;
  SELECT model_id INTO v_ref_model FROM public.product_bom_versions WHERE id=p_bom_version_id AND status='approved';
  IF v_ref_model IS DISTINCT FROM v_model THEN RAISE EXCEPTION 'PRODUCTION_VERSION_BOM_NOT_APPROVED_FOR_MODEL'; END IF;
  SELECT model_id INTO v_ref_model FROM public.manufacturing_routing_versions WHERE id=p_routing_version_id AND status='approved';
  IF v_ref_model IS DISTINCT FROM v_model THEN RAISE EXCEPTION 'PRODUCTION_VERSION_ROUTING_NOT_APPROVED_FOR_MODEL'; END IF;
  IF p_design_version_id IS NOT NULL THEN
    SELECT model_id,status INTO v_ref_model,v_design_status FROM public.product_design_versions WHERE id=p_design_version_id;
    IF v_ref_model IS DISTINCT FROM v_model OR v_design_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'PRODUCTION_VERSION_DESIGN_NOT_APPROVED_FOR_MODEL';
    END IF;
  END IF;
  UPDATE public.production_versions SET version_code=btrim(p_version_code), bom_version_id=p_bom_version_id,
    routing_version_id=p_routing_version_id, design_version_id=p_design_version_id,
    production_line_type=p_production_line_type
  WHERE id=p_version_id AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_VERSION_EDIT_DRAFT_ONLY'; END IF;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('production_versions',p_version_id,'UPDATE_DRAFT',jsonb_build_object('version_code',btrim(p_version_code),
    'bom_version_id',p_bom_version_id,'routing_version_id',p_routing_version_id,
    'design_version_id',p_design_version_id,'production_line_type',p_production_line_type),auth.uid());
  RETURN p_version_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v36_update_production_version_draft(uuid,text,uuid,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v36_update_production_version_draft(uuid,text,uuid,uuid,uuid,text) TO authenticated;


COMMENT ON FUNCTION public.sleepee_v36_guard_production_version_draft_edit() IS
'Sleepee v2.1.9 candidate: limits Production Version engineering reference edits to draft rows and validates same-model approved references.';

COMMIT;
