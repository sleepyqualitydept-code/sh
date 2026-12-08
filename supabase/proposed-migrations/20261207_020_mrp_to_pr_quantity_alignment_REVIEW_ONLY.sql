-- SLEEPEE v1.11.8 — MRP -> PR QUANTITY ALIGNMENT
-- REVIEW_ONLY: do not execute before schema-history review and Staging rehearsal.
-- Replaces the PR creation RPC so the persisted PR quantity honors Raw Material Master MOQ and purchase-pack rules.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public.material_plan_runs') IS NULL
     OR to_regclass('public.material_plan_requirements') IS NULL
     OR to_regclass('public.raw_materials') IS NULL
     OR to_regclass('public.purchase_requisitions') IS NULL
     OR to_regclass('public.purchase_requisition_lines') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V1118_020_PREFLIGHT_FAILED: required supply-chain tables are missing';
  END IF;
  IF to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V1118_020_PREFLIGHT_FAILED: expected PR RPC is missing';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sleepee_v18_create_requisition(
  p_run_id uuid, p_requisition_number text, p_required_by date DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_id uuid;
  v_count integer;
  v_run_status text;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  IF nullif(trim(p_requisition_number),'') IS NULL OR length(trim(p_requisition_number)) > 60 THEN
    RAISE EXCEPTION 'PR_NUMBER_INVALID';
  END IF;
  SELECT status INTO v_run_status FROM public.material_plan_runs WHERE id=p_run_id FOR UPDATE;
  IF NOT FOUND OR v_run_status <> 'calculated' THEN RAISE EXCEPTION 'MRP_RUN_NOT_CALCULATED'; END IF;
  IF EXISTS (SELECT 1 FROM public.purchase_requisitions WHERE source_mrp_run_id=p_run_id AND status NOT IN ('cancelled','rejected')) THEN
    RAISE EXCEPTION 'MRP_RUN_ALREADY_HAS_ACTIVE_PR';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.material_plan_requirements r
    JOIN public.raw_materials m ON m.id=r.material_id
    WHERE r.run_id=p_run_id AND r.mapping_status='mapped' AND r.net_requirement>0
      AND (m.is_active IS NOT TRUE OR r.base_uom IS DISTINCT FROM m.base_uom
        OR (m.minimum_order_qty IS NOT NULL AND m.minimum_order_qty<=0)
        OR (m.purchase_pack_qty IS NOT NULL AND m.purchase_pack_qty<=0))
  ) THEN RAISE EXCEPTION 'MRP_MATERIAL_MASTER_OR_UOM_INVALID'; END IF;
  INSERT INTO public.purchase_requisitions(requisition_number,status,required_by,source_mrp_run_id,reason)
  VALUES(trim(p_requisition_number),'draft',p_required_by,p_run_id,p_reason) RETURNING id INTO v_id;

  INSERT INTO public.purchase_requisition_lines(
    requisition_id,material_id,mrp_requirement_id,requested_quantity,base_uom,required_by,notes
  )
  SELECT v_id,r.material_id,r.id,
    CASE WHEN coalesce(m.purchase_pack_qty,0)>0
      THEN ceil(greatest(r.net_requirement,coalesce(m.minimum_order_qty,0))/m.purchase_pack_qty)*m.purchase_pack_qty
      ELSE greatest(r.net_requirement,coalesce(m.minimum_order_qty,0)) END,
    m.base_uom,coalesce(p_required_by,r.need_by_date),r.notes
  FROM public.material_plan_requirements r
  JOIN public.raw_materials m ON m.id=r.material_id
  WHERE r.run_id=p_run_id AND r.mapping_status='mapped' AND r.net_requirement>0 AND m.is_active=true
    AND r.base_uom=m.base_uom;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count=0 THEN RAISE EXCEPTION 'MRP_HAS_NO_ACTIONABLE_MAPPED_SHORTAGES'; END IF;

  UPDATE public.material_plan_requirements r
  SET linked_requisition_line_id=prl.id
  FROM public.purchase_requisition_lines prl
  WHERE prl.requisition_id=v_id AND prl.mrp_requirement_id=r.id;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('purchase_requisitions',v_id,'INSERT',jsonb_build_object(
    'source_mrp_run_id',p_run_id,'line_count',v_count,'quantity_policy','net_requirement -> MOQ -> purchase pack'
  ),auth.uid());
  RETURN v_id;
END; $$;

REVOKE ALL ON FUNCTION public.sleepee_v18_create_requisition(uuid,text,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_create_requisition(uuid,text,date,text) TO authenticated;
COMMIT;
