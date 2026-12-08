-- Sleepee v1.8.7 engineering version lifecycle.
-- REVIEW_ONLY: does not create/approve engineering source data or import workbook rows.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.product_bom_versions') IS NULL
     OR to_regclass('public.product_bom_components') IS NULL
     OR to_regclass('public.manufacturing_routing_versions') IS NULL
     OR to_regclass('public.manufacturing_routing_steps') IS NULL
     OR to_regclass('public.product_design_versions') IS NULL
     OR to_regclass('public.product_design_layers') IS NULL
     OR to_regclass('public.product_design_assets') IS NULL
     OR to_regclass('public.production_versions') IS NULL
     OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_ENGINEERING_LIFECYCLE_PREFLIGHT: required engineering tables are missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_ENGINEERING_LIFECYCLE_PREFLIGHT: role helper is missing';
  END IF;
END $$;

ALTER TABLE public.product_bom_versions
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS retirement_notes text;
ALTER TABLE public.manufacturing_routing_versions
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS retirement_notes text;
ALTER TABLE public.product_design_versions
  ADD COLUMN IF NOT EXISTS approval_notes text,
  ADD COLUMN IF NOT EXISTS retirement_notes text;
ALTER TABLE public.production_versions
  ADD COLUMN IF NOT EXISTS retirement_notes text;

-- BOM and Routing use their existing status values: draft -> approved -> retired.
-- Retirement can set only the end date/reason; all engineering content remains immutable.
CREATE OR REPLACE FUNCTION public.guard_sleepee_engineering_version_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'ENGINEERING_VERSION_IMMUTABLE: create a new version instead of deleting a non-draft version.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'draft' THEN
    IF NEW.status = 'retired' THEN
      RAISE EXCEPTION 'ENGINEERING_VERSION_TRANSITION_INVALID: approve a draft before retiring it.';
    END IF;
    IF NEW.status = 'approved' THEN
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
      IF NEW.effective_from IS NULL THEN
        NEW.effective_from := current_date;
      END IF;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'retired'
     AND OLD.effective_to IS NULL
     AND (to_jsonb(NEW) - 'status' - 'updated_at' - 'effective_to' - 'retirement_notes' - 'is_default')
       = (to_jsonb(OLD) - 'status' - 'updated_at' - 'effective_to' - 'retirement_notes' - 'is_default')
     AND NEW.effective_to IS NOT NULL
     AND (OLD.effective_from IS NULL OR NEW.effective_to >= OLD.effective_from) THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ENGINEERING_VERSION_IMMUTABLE: create a new version instead of changing approved/retired engineering content.';
END;
$$;

-- Design and Production Versions use draft -> under_review -> approved -> retired.
CREATE OR REPLACE FUNCTION public.sleepee_v23_guard_reviewable_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'ENGINEERING_VERSION_IMMUTABLE: only draft versions may be deleted.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft','under_review') THEN
      RAISE EXCEPTION 'ENGINEERING_VERSION_TRANSITION_INVALID: draft versions must enter review before approval.';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'under_review' AND NEW.status = 'approved' THEN
    NEW.approved_by := auth.uid();
    NEW.approved_at := now();
    IF NEW.effective_from IS NULL THEN NEW.effective_from := current_date; END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'approved'
     AND TG_TABLE_NAME = 'production_versions'
     AND (to_jsonb(NEW) - 'is_default' - 'updated_at') = (to_jsonb(OLD) - 'is_default' - 'updated_at') THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'retired'
     AND OLD.effective_to IS NULL
     AND (to_jsonb(NEW) - 'status' - 'updated_at' - 'effective_to' - 'retirement_notes' - 'is_default')
       = (to_jsonb(OLD) - 'status' - 'updated_at' - 'effective_to' - 'retirement_notes' - 'is_default')
     AND NEW.effective_to IS NOT NULL
     AND (OLD.effective_from IS NULL OR NEW.effective_to >= OLD.effective_from) THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ENGINEERING_VERSION_IMMUTABLE: transition through the controlled review/approval workflow; create a new version for content changes.';
END;
$$;

DROP TRIGGER IF EXISTS trg_sleepee_v23_design_version_lifecycle ON public.product_design_versions;
CREATE TRIGGER trg_sleepee_v23_design_version_lifecycle
BEFORE UPDATE OR DELETE ON public.product_design_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v23_guard_reviewable_version();
DROP TRIGGER IF EXISTS trg_sleepee_v23_production_version_lifecycle ON public.production_versions;
CREATE TRIGGER trg_sleepee_v23_production_version_lifecycle
BEFORE UPDATE OR DELETE ON public.production_versions
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v23_guard_reviewable_version();

-- Design assets/layers are mutable only while the owning design version is a draft.
CREATE OR REPLACE FUNCTION public.sleepee_v23_guard_design_child_draft_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE v_design_id uuid; v_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN v_design_id := OLD.design_version_id;
  ELSE v_design_id := NEW.design_version_id;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.design_version_id IS DISTINCT FROM NEW.design_version_id THEN
    RAISE EXCEPTION 'DESIGN_CHILD_PARENT_IMMUTABLE: recreate the child under a draft version rather than moving it.';
  END IF;
  SELECT status INTO v_status FROM public.product_design_versions WHERE id = v_design_id FOR UPDATE;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'DESIGN_PARENT_NOT_DRAFT: assets and layers may only be changed while the design version is draft.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sleepee_v23_design_layer_draft_only ON public.product_design_layers;
CREATE TRIGGER trg_sleepee_v23_design_layer_draft_only
BEFORE INSERT OR UPDATE OR DELETE ON public.product_design_layers
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v23_guard_design_child_draft_only();
DROP TRIGGER IF EXISTS trg_sleepee_v23_design_asset_draft_only ON public.product_design_assets;
CREATE TRIGGER trg_sleepee_v23_design_asset_draft_only
BEFORE INSERT OR UPDATE OR DELETE ON public.product_design_assets
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v23_guard_design_child_draft_only();

-- Version headers cannot be directly updated/deleted through PostgREST. Draft creation
-- remains available for BOM, Routing and CAD; Production Versions are created by RPC only.
DROP POLICY IF EXISTS sleepee_v16_bom_versions_write ON public.product_bom_versions;
DROP POLICY IF EXISTS sleepee_v16_routing_versions_write ON public.manufacturing_routing_versions;
DROP POLICY IF EXISTS sleepee_v18_product_design_versions_manage ON public.product_design_versions;
DROP POLICY IF EXISTS sleepee_v18_production_versions_manage ON public.production_versions;
REVOKE UPDATE, DELETE ON public.product_bom_versions, public.manufacturing_routing_versions,
  public.product_design_versions, public.production_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.product_bom_versions, public.manufacturing_routing_versions,
  public.product_design_versions TO authenticated;
GRANT SELECT ON public.production_versions TO authenticated;
DROP POLICY IF EXISTS sleepee_v23_bom_versions_insert_draft ON public.product_bom_versions;
CREATE POLICY sleepee_v23_bom_versions_insert_draft ON public.product_bom_versions
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() IN ('Administrator','Production Manager') AND status='draft'
);
DROP POLICY IF EXISTS sleepee_v23_routing_versions_insert_draft ON public.manufacturing_routing_versions;
CREATE POLICY sleepee_v23_routing_versions_insert_draft ON public.manufacturing_routing_versions
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() IN ('Administrator','Production Manager') AND status='draft'
);
DROP POLICY IF EXISTS sleepee_v23_design_versions_insert_draft ON public.product_design_versions;
CREATE POLICY sleepee_v23_design_versions_insert_draft ON public.product_design_versions
FOR INSERT TO authenticated WITH CHECK (
  public.get_current_user_role() IN ('Administrator','Production Manager') AND status='draft'
);

CREATE OR REPLACE FUNCTION public.sleepee_v23_transition_bom_routing(
  p_entity_type text,
  p_version_id uuid,
  p_action text,
  p_effective_from date DEFAULT NULL,
  p_effective_to date DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_role text; v_model_id uuid; v_status text; v_effective_from date; v_count integer; v_missing integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_APPROVAL_FORBIDDEN'; END IF;
  IF p_entity_type IS NULL OR p_entity_type NOT IN ('bom','routing') OR p_action IS NULL OR p_action NOT IN ('approve','retire') THEN
    RAISE EXCEPTION 'ENGINEERING_TRANSITION_INVALID_ACTION';
  END IF;
  IF p_action='approve' AND (p_effective_from IS NULL OR (p_effective_to IS NOT NULL AND p_effective_to < p_effective_from)) THEN
    RAISE EXCEPTION 'ENGINEERING_EFFECTIVE_FROM_REQUIRED_OR_DATE_RANGE_INVALID';
  END IF;
  IF p_action='retire' AND p_effective_to IS NULL THEN RAISE EXCEPTION 'ENGINEERING_RETIREMENT_DATE_REQUIRED'; END IF;

  IF p_entity_type='bom' THEN
    SELECT model_id,status,effective_from INTO v_model_id,v_status,v_effective_from
    FROM public.product_bom_versions WHERE id=p_version_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BOM_VERSION_NOT_FOUND'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext(v_model_id::text));
    IF p_action='approve' THEN
      IF v_status<>'draft' THEN RAISE EXCEPTION 'BOM_VERSION_NOT_DRAFT'; END IF;
      SELECT count(*) INTO v_count FROM public.product_bom_components WHERE bom_version_id=p_version_id;
      IF v_count=0 THEN RAISE EXCEPTION 'BOM_VERSION_EMPTY: add at least one component before approval'; END IF;
      SELECT count(*) INTO v_missing
      FROM public.product_bom_components c
      LEFT JOIN public.raw_materials rm ON rm.id=c.material_id
      WHERE c.bom_version_id=p_version_id AND c.is_required AND (c.material_id IS NULL OR rm.is_active IS DISTINCT FROM true);
      IF v_missing>0 THEN RAISE EXCEPTION 'BOM_REQUIRED_COMPONENT_UNMAPPED: map every required component to an active raw material before approval'; END IF;
      IF EXISTS(SELECT 1 FROM public.product_bom_versions x WHERE x.model_id=v_model_id AND x.status='approved'
        AND daterange(coalesce(x.effective_from,'-infinity'::date),coalesce(x.effective_to,'infinity'::date),'[]')
          && daterange(p_effective_from,coalesce(p_effective_to,'infinity'::date),'[]')) THEN
        RAISE EXCEPTION 'BOM_EFFECTIVITY_OVERLAP: retire or end the current version before approving an overlapping version';
      END IF;
      UPDATE public.product_bom_versions SET status='approved',effective_from=p_effective_from,effective_to=p_effective_to,
        approval_notes=nullif(btrim(p_notes),''),approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_version_id;
    ELSE
      IF v_status<>'approved' THEN RAISE EXCEPTION 'BOM_VERSION_NOT_APPROVED'; END IF;
      IF v_effective_from IS NOT NULL AND p_effective_to<v_effective_from THEN
        RAISE EXCEPTION 'BOM_RETIREMENT_DATE_BEFORE_EFFECTIVE_FROM';
      END IF;
      UPDATE public.product_bom_versions SET status='retired',effective_to=p_effective_to,retirement_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
    END IF;
  ELSE
    SELECT model_id,status,effective_from INTO v_model_id,v_status,v_effective_from FROM public.manufacturing_routing_versions WHERE id=p_version_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROUTING_VERSION_NOT_FOUND'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext(v_model_id::text));
    IF p_action='approve' THEN
      IF v_status<>'draft' THEN RAISE EXCEPTION 'ROUTING_VERSION_NOT_DRAFT'; END IF;
      SELECT count(*) INTO v_count FROM public.manufacturing_routing_steps WHERE routing_version_id=p_version_id;
      IF v_count=0 THEN RAISE EXCEPTION 'ROUTING_VERSION_EMPTY: add at least one actual operation before approval'; END IF;
      IF EXISTS(SELECT 1 FROM public.manufacturing_routing_versions x WHERE x.model_id=v_model_id AND x.status='approved'
        AND daterange(coalesce(x.effective_from,'-infinity'::date),coalesce(x.effective_to,'infinity'::date),'[]')
          && daterange(p_effective_from,coalesce(p_effective_to,'infinity'::date),'[]')) THEN
        RAISE EXCEPTION 'ROUTING_EFFECTIVITY_OVERLAP: retire or end the current version before approving an overlapping version';
      END IF;
      UPDATE public.manufacturing_routing_versions SET status='approved',effective_from=p_effective_from,effective_to=p_effective_to,
        approval_notes=nullif(btrim(p_notes),''),approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_version_id;
    ELSE
      IF v_status<>'approved' THEN RAISE EXCEPTION 'ROUTING_VERSION_NOT_APPROVED'; END IF;
      IF v_effective_from IS NOT NULL AND p_effective_to<v_effective_from THEN
        RAISE EXCEPTION 'ROUTING_RETIREMENT_DATE_BEFORE_EFFECTIVE_FROM';
      END IF;
      UPDATE public.manufacturing_routing_versions SET status='retired',effective_to=p_effective_to,retirement_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES(CASE WHEN p_entity_type='bom' THEN 'product_bom_versions' ELSE 'manufacturing_routing_versions' END,
    p_version_id,'UPDATE',jsonb_build_object('action',p_action,'effective_from',p_effective_from,'effective_to',p_effective_to,'notes',p_notes),auth.uid());
  RETURN p_version_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v23_transition_design_version(
  p_version_id uuid,p_action text,p_effective_from date DEFAULT NULL,p_effective_to date DEFAULT NULL,p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_role text; v_model uuid; v_status text; v_mode text; v_width numeric; v_length numeric; v_height numeric; v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role:=public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_APPROVAL_FORBIDDEN'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('submit','approve','retire') THEN RAISE EXCEPTION 'DESIGN_TRANSITION_INVALID_ACTION'; END IF;
  SELECT model_id,status,view_mode,canvas_width_mm,canvas_length_mm,canvas_height_mm
    INTO v_model,v_status,v_mode,v_width,v_length,v_height
    FROM public.product_design_versions WHERE id=p_version_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DESIGN_VERSION_NOT_FOUND'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_model::text));

  IF p_action='submit' THEN
    IF v_status<>'draft' THEN RAISE EXCEPTION 'DESIGN_VERSION_NOT_DRAFT'; END IF;
    SELECT (SELECT count(*) FROM public.product_design_layers WHERE design_version_id=p_version_id)
      + (SELECT count(*) FROM public.product_design_assets WHERE design_version_id=p_version_id) INTO v_count;
    IF v_count=0 THEN RAISE EXCEPTION 'DESIGN_REVIEW_REQUIRES_LAYER_OR_ASSET'; END IF;
    IF v_mode IN ('3d','hybrid') AND (v_width IS NULL OR v_length IS NULL OR v_height IS NULL) THEN
      RAISE EXCEPTION 'DESIGN_3D_DIMENSIONS_REQUIRED';
    END IF;
    UPDATE public.product_design_versions SET status='under_review',approval_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
  ELSIF p_action='approve' THEN
    IF v_status<>'under_review' THEN RAISE EXCEPTION 'DESIGN_VERSION_NOT_UNDER_REVIEW'; END IF;
    IF p_effective_from IS NULL OR (p_effective_to IS NOT NULL AND p_effective_to<p_effective_from) THEN RAISE EXCEPTION 'DESIGN_EFFECTIVE_DATE_RANGE_INVALID'; END IF;
    IF EXISTS(SELECT 1 FROM public.product_design_versions x WHERE x.model_id=v_model AND x.status='approved'
      AND daterange(coalesce(x.effective_from,'-infinity'::date),coalesce(x.effective_to,'infinity'::date),'[]')
        && daterange(p_effective_from,coalesce(p_effective_to,'infinity'::date),'[]')) THEN
      RAISE EXCEPTION 'DESIGN_EFFECTIVITY_OVERLAP';
    END IF;
    UPDATE public.product_design_versions SET status='approved',effective_from=p_effective_from,effective_to=p_effective_to,
      approval_notes=coalesce(nullif(btrim(p_notes),''),approval_notes),approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_version_id;
  ELSE
    IF v_status<>'approved' THEN RAISE EXCEPTION 'DESIGN_VERSION_NOT_APPROVED'; END IF;
    IF p_effective_to IS NULL THEN RAISE EXCEPTION 'DESIGN_RETIREMENT_DATE_REQUIRED'; END IF;
    IF EXISTS(SELECT 1 FROM public.product_design_versions WHERE id=p_version_id AND effective_from IS NOT NULL AND p_effective_to<effective_from) THEN RAISE EXCEPTION 'DESIGN_RETIREMENT_DATE_BEFORE_EFFECTIVE_FROM'; END IF;
    UPDATE public.product_design_versions SET status='retired',effective_to=p_effective_to,retirement_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
  END IF;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('product_design_versions',p_version_id,'UPDATE',jsonb_build_object('action',p_action,'effective_from',p_effective_from,'effective_to',p_effective_to,'notes',p_notes),auth.uid());
  RETURN p_version_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v23_create_production_version(
  p_model_id uuid,p_version_code text,p_bom_version_id uuid,p_routing_version_id uuid,
  p_design_version_id uuid,p_production_line_type text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_role text; v_id uuid; v_ref_model uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role:=public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_APPROVAL_FORBIDDEN'; END IF;
  IF nullif(btrim(p_version_code),'') IS NULL OR p_production_line_type IS NULL OR p_production_line_type NOT IN ('manual','automatic') THEN RAISE EXCEPTION 'PRODUCTION_VERSION_REQUIRED_FIELDS'; END IF;
  SELECT model_id INTO v_ref_model FROM public.product_bom_versions WHERE id=p_bom_version_id AND status='approved';
  IF v_ref_model IS DISTINCT FROM p_model_id THEN RAISE EXCEPTION 'PRODUCTION_VERSION_BOM_NOT_APPROVED_FOR_MODEL'; END IF;
  SELECT model_id INTO v_ref_model FROM public.manufacturing_routing_versions WHERE id=p_routing_version_id AND status='approved';
  IF v_ref_model IS DISTINCT FROM p_model_id THEN RAISE EXCEPTION 'PRODUCTION_VERSION_ROUTING_NOT_APPROVED_FOR_MODEL'; END IF;
  IF p_design_version_id IS NOT NULL THEN
    SELECT model_id INTO v_ref_model FROM public.product_design_versions WHERE id=p_design_version_id;
    IF v_ref_model IS DISTINCT FROM p_model_id THEN RAISE EXCEPTION 'PRODUCTION_VERSION_DESIGN_MODEL_MISMATCH'; END IF;
  END IF;
  INSERT INTO public.production_versions(model_id,version_code,bom_version_id,routing_version_id,design_version_id,production_line_type,status,is_default,created_by)
  VALUES(p_model_id,btrim(p_version_code),p_bom_version_id,p_routing_version_id,p_design_version_id,p_production_line_type,'draft',false,auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('production_versions',v_id,'INSERT',jsonb_build_object('version_code',p_version_code,'bom_version_id',p_bom_version_id,'routing_version_id',p_routing_version_id,'design_version_id',p_design_version_id,'production_line_type',p_production_line_type),auth.uid());
  RETURN v_id;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.production_versions
    WHERE status='approved' AND is_default=true
    GROUP BY model_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'PRODUCTION_VERSION_DEFAULT_CONFLICT: resolve multiple approved defaults per model before applying lifecycle controls';
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sleepee_v23_production_version_single_default
  ON public.production_versions(model_id) WHERE status='approved' AND is_default=true;

CREATE OR REPLACE FUNCTION public.sleepee_v23_transition_production_version(
  p_version_id uuid,p_action text,p_effective_from date DEFAULT NULL,p_effective_to date DEFAULT NULL,
  p_is_default boolean DEFAULT false,p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_role text; v_model uuid; v_status text; v_bom uuid; v_routing uuid; v_design uuid; v_design_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role:=public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'ENGINEERING_APPROVAL_FORBIDDEN'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('submit','approve','retire','set_default') THEN RAISE EXCEPTION 'PRODUCTION_VERSION_INVALID_ACTION'; END IF;
  SELECT model_id,status,bom_version_id,routing_version_id,design_version_id
    INTO v_model,v_status,v_bom,v_routing,v_design
    FROM public.production_versions WHERE id=p_version_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_FOUND'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_model::text));

  IF p_action='submit' THEN
    IF v_status<>'draft' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_DRAFT'; END IF;
    UPDATE public.production_versions SET status='under_review',approval_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
  ELSIF p_action='approve' THEN
    IF v_status<>'under_review' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_UNDER_REVIEW'; END IF;
    IF p_effective_from IS NULL OR (p_effective_to IS NOT NULL AND p_effective_to<p_effective_from) THEN RAISE EXCEPTION 'PRODUCTION_VERSION_EFFECTIVE_DATE_RANGE_INVALID'; END IF;
    IF NOT EXISTS(
      SELECT 1 FROM public.product_bom_versions b
      WHERE b.id=v_bom AND b.model_id=v_model AND b.status='approved'
        AND coalesce(b.effective_from,'-infinity'::date) <= p_effective_from
        AND ((p_effective_to IS NULL AND b.effective_to IS NULL) OR (p_effective_to IS NOT NULL AND (b.effective_to IS NULL OR b.effective_to >= p_effective_to)))
    ) THEN RAISE EXCEPTION 'PRODUCTION_VERSION_BOM_NOT_APPROVED_OR_EFFECTIVE_FOR_FULL_WINDOW'; END IF;
    IF NOT EXISTS(
      SELECT 1 FROM public.manufacturing_routing_versions r
      WHERE r.id=v_routing AND r.model_id=v_model AND r.status='approved'
        AND coalesce(r.effective_from,'-infinity'::date) <= p_effective_from
        AND ((p_effective_to IS NULL AND r.effective_to IS NULL) OR (p_effective_to IS NOT NULL AND (r.effective_to IS NULL OR r.effective_to >= p_effective_to)))
    ) THEN RAISE EXCEPTION 'PRODUCTION_VERSION_ROUTING_NOT_APPROVED_OR_EFFECTIVE_FOR_FULL_WINDOW'; END IF;
    IF v_design IS NOT NULL THEN
      SELECT status INTO v_design_status FROM public.product_design_versions d
      WHERE d.id=v_design AND d.model_id=v_model AND d.status='approved'
        AND coalesce(d.effective_from,'-infinity'::date) <= p_effective_from
        AND ((p_effective_to IS NULL AND d.effective_to IS NULL) OR (p_effective_to IS NOT NULL AND (d.effective_to IS NULL OR d.effective_to >= p_effective_to)));
      IF v_design_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_DESIGN_NOT_APPROVED_OR_EFFECTIVE_FOR_FULL_WINDOW'; END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM public.production_versions x WHERE x.model_id=v_model AND x.id<>p_version_id AND x.status='approved'
      AND daterange(coalesce(x.effective_from,'-infinity'::date),coalesce(x.effective_to,'infinity'::date),'[]')
        && daterange(p_effective_from,coalesce(p_effective_to,'infinity'::date),'[]')) THEN
      RAISE EXCEPTION 'PRODUCTION_VERSION_EFFECTIVITY_OVERLAP';
    END IF;
    IF p_is_default THEN
      UPDATE public.production_versions SET is_default=false,updated_at=now()
      WHERE model_id=v_model AND id<>p_version_id AND status='approved' AND is_default=true;
    END IF;
    UPDATE public.production_versions SET status='approved',effective_from=p_effective_from,effective_to=p_effective_to,
      is_default=p_is_default,approval_notes=coalesce(nullif(btrim(p_notes),''),approval_notes),
      approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_version_id;
  ELSIF p_action='set_default' THEN
    IF v_status<>'approved' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_APPROVED'; END IF;
    UPDATE public.production_versions SET is_default=false,updated_at=now()
      WHERE model_id=v_model AND id<>p_version_id AND status='approved' AND is_default=true;
    UPDATE public.production_versions SET is_default=true,updated_at=now() WHERE id=p_version_id;
  ELSE
    IF v_status<>'approved' THEN RAISE EXCEPTION 'PRODUCTION_VERSION_NOT_APPROVED'; END IF;
    IF p_effective_to IS NULL THEN RAISE EXCEPTION 'PRODUCTION_VERSION_RETIREMENT_DATE_REQUIRED'; END IF;
    IF EXISTS(SELECT 1 FROM public.production_versions WHERE id=p_version_id AND effective_from IS NOT NULL AND p_effective_to<effective_from) THEN RAISE EXCEPTION 'PRODUCTION_VERSION_RETIREMENT_DATE_BEFORE_EFFECTIVE_FROM'; END IF;
    UPDATE public.production_versions SET status='retired',effective_to=p_effective_to,is_default=false,retirement_notes=nullif(btrim(p_notes),''),updated_at=now() WHERE id=p_version_id;
  END IF;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('production_versions',p_version_id,'UPDATE',jsonb_build_object('action',p_action,'effective_from',p_effective_from,'effective_to',p_effective_to,'is_default',p_is_default,'notes',p_notes),auth.uid());
  RETURN p_version_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v23_transition_design_version(uuid,text,date,date,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v23_transition_design_version(uuid,text,date,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text) TO authenticated;
COMMIT;
