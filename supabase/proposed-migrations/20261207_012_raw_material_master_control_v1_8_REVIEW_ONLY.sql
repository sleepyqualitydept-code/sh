-- Sleepee v1.8.6 controlled Raw Material Master write path.
-- REVIEW_ONLY: staging remains separate; no workbook rows are auto-promoted.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.raw_materials') IS NULL OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_RAW_MATERIAL_MASTER_PREFLIGHT: required master/audit tables are missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_RAW_MATERIAL_MASTER_PREFLIGHT: role helper is missing';
  END IF;
  IF to_regclass('public.product_bom_components') IS NULL
     OR to_regclass('public.inventory_transactions') IS NULL
     OR to_regclass('public.inventory_reservations') IS NULL
     OR to_regclass('public.purchase_requisition_lines') IS NULL
     OR to_regclass('public.purchase_order_lines') IS NULL
     OR to_regclass('public.goods_receipt_lines') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_RAW_MATERIAL_MASTER_PREFLIGHT: one or more engineering/inventory/procurement history tables are missing';
  END IF;
END $$;

-- Raw material edits are now written only through the audited, validated RPC below.
DROP POLICY IF EXISTS sleepee_v18_raw_materials_manage ON public.raw_materials;
REVOKE INSERT, UPDATE, DELETE ON public.raw_materials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.raw_materials TO authenticated;

CREATE OR REPLACE FUNCTION public.sleepee_v22_save_raw_material(
  p_material_id uuid,
  p_material_code text,
  p_old_material_code text,
  p_name_ar text,
  p_name_en text,
  p_material_group text,
  p_base_uom text,
  p_description text,
  p_source_reference text,
  p_safety_stock numeric,
  p_reorder_point numeric,
  p_minimum_order_qty numeric,
  p_purchase_pack_qty numeric,
  p_lead_time_days integer,
  p_is_active boolean,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text;
  v_id uuid;
  v_old_code text;
  v_action text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'RAW_MATERIAL_MASTER_FORBIDDEN';
  END IF;

  IF nullif(btrim(p_material_code),'') IS NULL
     OR nullif(btrim(p_name_ar),'') IS NULL
     OR nullif(btrim(p_base_uom),'') IS NULL THEN
    RAISE EXCEPTION 'RAW_MATERIAL_REQUIRED_FIELDS: material code, Arabic name and base UOM are required';
  END IF;
  IF coalesce(p_safety_stock,0) < 0 OR coalesce(p_reorder_point,0) < 0
     OR (p_minimum_order_qty IS NOT NULL AND p_minimum_order_qty <= 0)
     OR (p_purchase_pack_qty IS NOT NULL AND p_purchase_pack_qty <= 0)
     OR (p_lead_time_days IS NOT NULL AND p_lead_time_days < 0) THEN
    RAISE EXCEPTION 'RAW_MATERIAL_POLICY_VALUES_INVALID';
  END IF;

  IF p_material_id IS NULL THEN
    INSERT INTO public.raw_materials(
      material_code,old_material_code,name_ar,name_en,material_group,base_uom,description,
      source_reference,safety_stock,reorder_point,minimum_order_qty,purchase_pack_qty,
      lead_time_days,is_active,notes,created_by
    ) VALUES (
      btrim(p_material_code),nullif(btrim(p_old_material_code),''),btrim(p_name_ar),nullif(btrim(p_name_en),''),
      nullif(btrim(p_material_group),''),upper(btrim(p_base_uom)),nullif(btrim(p_description),''),
      nullif(btrim(p_source_reference),''),coalesce(p_safety_stock,0),coalesce(p_reorder_point,0),
      p_minimum_order_qty,p_purchase_pack_qty,p_lead_time_days,coalesce(p_is_active,true),
      nullif(btrim(p_notes),''),auth.uid()
    ) RETURNING id INTO v_id;
    v_action := 'INSERT';
  ELSE
    SELECT id, material_code INTO v_id, v_old_code
    FROM public.raw_materials WHERE id=p_material_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'RAW_MATERIAL_NOT_FOUND'; END IF;
    IF v_old_code IS DISTINCT FROM btrim(p_material_code) AND (
      EXISTS(SELECT 1 FROM public.product_bom_components WHERE material_id=p_material_id)
      OR EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=p_material_id)
      OR EXISTS(SELECT 1 FROM public.inventory_reservations WHERE material_id=p_material_id)
      OR EXISTS(SELECT 1 FROM public.purchase_requisition_lines WHERE material_id=p_material_id)
      OR EXISTS(SELECT 1 FROM public.purchase_order_lines WHERE material_id=p_material_id)
      OR EXISTS(SELECT 1 FROM public.goods_receipt_lines WHERE material_id=p_material_id)
    ) THEN
      RAISE EXCEPTION 'RAW_MATERIAL_CODE_LOCKED_BY_HISTORY: the material code is linked to engineering or stock/procurement history';
    END IF;
    IF coalesce(p_is_active,true)=false AND EXISTS(
      SELECT 1 FROM public.inventory_reservations r
      WHERE r.material_id=p_material_id AND r.status IN ('reserved','partially_issued')
        AND r.quantity_reserved > r.quantity_issued + r.quantity_released
    ) THEN
      RAISE EXCEPTION 'RAW_MATERIAL_HAS_OPEN_RESERVATIONS: release or issue open reservations before deactivation';
    END IF;
    UPDATE public.raw_materials SET
      material_code=btrim(p_material_code),
      old_material_code=nullif(btrim(p_old_material_code),''),
      name_ar=btrim(p_name_ar),name_en=nullif(btrim(p_name_en),''),
      material_group=nullif(btrim(p_material_group),''),base_uom=upper(btrim(p_base_uom)),
      description=nullif(btrim(p_description),''),source_reference=nullif(btrim(p_source_reference),''),
      safety_stock=coalesce(p_safety_stock,0),reorder_point=coalesce(p_reorder_point,0),
      minimum_order_qty=p_minimum_order_qty,purchase_pack_qty=p_purchase_pack_qty,
      lead_time_days=p_lead_time_days,is_active=coalesce(p_is_active,true),notes=nullif(btrim(p_notes),''),updated_at=now()
    WHERE id=p_material_id;
    v_action := 'UPDATE';
  END IF;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('raw_materials',v_id,v_action,jsonb_build_object(
    'material_code',btrim(p_material_code),'old_material_code',nullif(btrim(p_old_material_code),''),
    'name_ar',btrim(p_name_ar),'name_en',nullif(btrim(p_name_en),''),'material_group',nullif(btrim(p_material_group),''),
    'base_uom',upper(btrim(p_base_uom)),'source_reference',nullif(btrim(p_source_reference),''),
    'is_active',coalesce(p_is_active,true)
  ),auth.uid());
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text) TO authenticated;
COMMIT;
