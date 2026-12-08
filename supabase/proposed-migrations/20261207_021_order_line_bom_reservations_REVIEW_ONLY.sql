-- Sleepee v1.12.1: atomic BOM-driven material reservations per production order line.
-- REVIEW_ONLY. Apply only after live schema/history comparison, backup and Staging rehearsal.
-- Additive only: preserves all existing reservations and inventory ledger history.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.inventory_reservations') IS NULL
     OR to_regclass('public.production_order_lines') IS NULL
     OR to_regclass('public.production_orders') IS NULL
     OR to_regclass('public.production_versions') IS NULL
     OR to_regclass('public.product_bom_versions') IS NULL
     OR to_regclass('public.product_bom_components') IS NULL
     OR to_regclass('public.raw_materials') IS NULL
     OR to_regclass('public.inventory_transactions') IS NULL
     OR to_regclass('public.warehouses') IS NULL
     OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V26_021_PREFLIGHT_FAILED: required production, BOM or inventory relation is missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V26_021_PREFLIGHT_FAILED: canonical role helper is missing';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='production_order_line_id') THEN
    RAISE EXCEPTION 'SLEEPEE_V26_021_ALREADY_PRESENT: inspect existing order-line reservation column before proceeding';
  END IF;
  IF to_regprocedure('public.sleepee_v26_reserve_order_line_bom(uuid,uuid,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V26_021_ALREADY_PRESENT: inspect existing RPC before proceeding';
  END IF;
END $$;

ALTER TABLE public.inventory_reservations
  ADD COLUMN production_order_line_id uuid REFERENCES public.production_order_lines(id) ON DELETE RESTRICT;

CREATE INDEX idx_sleepee_v26_reservations_order_line_material
  ON public.inventory_reservations(production_order_line_id, material_id, warehouse_id)
  WHERE production_order_line_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sleepee_v26_reserve_order_line_bom(
  p_production_order_line_id uuid,
  p_warehouse_id uuid,
  p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_line record;
  v_component record;
  v_on_hand numeric;
  v_reserved numeric;
  v_available numeric;
  v_required numeric;
  v_remaining numeric;
  v_reservation_id uuid;
  v_items jsonb := '[]'::jsonb;
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  IF p_production_order_line_id IS NULL OR p_warehouse_id IS NULL
     OR length(trim(coalesce(p_reason,''))) < 3 OR length(trim(p_reason)) > 500 THEN
    RAISE EXCEPTION 'BOM_RESERVATION_INPUT_INVALID';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active=true) THEN
    RAISE EXCEPTION 'INVENTORY_WAREHOUSE_NOT_ACTIVE';
  END IF;

  -- Serialize all requests for this order line, including retries from other warehouses.
  SELECT pol.*, po.status AS order_status, po.order_number,
         pv.status AS production_version_status, pv.bom_version_id,
         bv.status AS bom_status, bv.version_code AS bom_version_code
    INTO v_line
  FROM public.production_order_lines pol
  JOIN public.production_orders po ON po.id=pol.production_order_id AND po.deleted_at IS NULL
  JOIN public.production_versions pv ON pv.id=pol.production_version_id
  JOIN public.product_bom_versions bv ON bv.id=pv.bom_version_id
  WHERE pol.id=p_production_order_line_id
  FOR UPDATE OF pol, po;

  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORDER_LINE_NOT_FOUND_OR_NOT_LINKED'; END IF;
  IF v_line.order_status NOT IN ('approved','in_production','partially_completed') THEN
    RAISE EXCEPTION 'PRODUCTION_ORDER_NOT_RELEASED';
  END IF;
  IF v_line.production_version_status <> 'approved' OR v_line.bom_status <> 'approved' THEN
    RAISE EXCEPTION 'APPROVED_PRODUCTION_VERSION_AND_BOM_REQUIRED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.product_bom_components c WHERE c.bom_version_id=v_line.bom_version_id AND c.is_required=true) THEN
    RAISE EXCEPTION 'BOM_HAS_NO_REQUIRED_COMPONENTS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.product_bom_components c
    LEFT JOIN public.raw_materials rm ON rm.id=c.material_id
    WHERE c.bom_version_id=v_line.bom_version_id AND c.is_required=true
      AND (c.material_id IS NULL OR rm.id IS NULL OR rm.is_active IS DISTINCT FROM true
        OR lower(trim(c.unit_of_measure)) <> lower(trim(rm.base_uom)))
  ) THEN
    RAISE EXCEPTION 'BOM_COMPONENT_MAPPING_OR_UOM_INVALID: required components must map to active raw materials with matching base UOM';
  END IF;

  -- Lock materials in deterministic order to reduce deadlock risk.
  FOR v_component IN
    SELECT c.material_id, rm.material_code, rm.base_uom,
           sum(c.quantity * v_line.quantity * (1 + coalesce(c.scrap_percent,0)/100.0)) AS required_quantity
    FROM public.product_bom_components c
    JOIN public.raw_materials rm ON rm.id=c.material_id AND rm.is_active=true
    WHERE c.bom_version_id=v_line.bom_version_id AND c.is_required=true
    GROUP BY c.material_id, rm.material_code, rm.base_uom
    ORDER BY c.material_id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_component.material_id::text || ':' || p_warehouse_id::text, 0));
    v_required := round(v_component.required_quantity,5);
    IF EXISTS (
      SELECT 1 FROM public.inventory_reservations
      WHERE production_order_id=v_line.production_order_id
        AND production_order_line_id IS NULL AND plan_line_id IS NULL
        AND material_id=v_component.material_id
        AND status IN ('reserved','partially_issued')
    ) THEN
      RAISE EXCEPTION 'AMBIGUOUS_ORDER_LEVEL_RESERVATION_EXISTS: release or reconcile legacy order-level reservation before BOM line reservation';
    END IF;
    SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0)
      INTO v_reserved
    FROM public.inventory_reservations
    WHERE material_id=v_component.material_id
      AND status IN ('reserved','partially_issued')
      AND (production_order_line_id=p_production_order_line_id
        OR (v_line.production_plan_line_id IS NOT NULL AND plan_line_id=v_line.production_plan_line_id
            AND (production_order_id IS NULL OR production_order_id=v_line.production_order_id)));
    v_remaining := greatest(v_required-coalesce(v_reserved,0),0);

    IF v_remaining > 0 THEN
      SELECT coalesce(sum(quantity_delta),0) INTO v_on_hand
      FROM public.inventory_transactions
      WHERE material_id=v_component.material_id AND warehouse_id=p_warehouse_id;
      SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0)
        INTO v_available
      FROM public.inventory_reservations
      WHERE material_id=v_component.material_id AND warehouse_id=p_warehouse_id
        AND status IN ('reserved','partially_issued');
      v_available := v_on_hand-v_available;
      IF v_available < v_remaining THEN
        RAISE EXCEPTION 'BOM_RESERVATION_INSUFFICIENT_STOCK: material %, required remaining %, available %',
          v_component.material_code,v_remaining,v_available;
      END IF;
      INSERT INTO public.inventory_reservations(
        material_id,warehouse_id,production_order_id,production_order_line_id,
        quantity_reserved,status,notes,created_by
      ) VALUES (
        v_component.material_id,p_warehouse_id,v_line.production_order_id,p_production_order_line_id,
        v_remaining,'reserved',left(trim(p_reason)||' | BOM '||v_line.bom_version_code,500),auth.uid()
      ) RETURNING id INTO v_reservation_id;
      INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
      VALUES('inventory_reservations',v_reservation_id,'INSERT',jsonb_build_object(
        'production_order_id',v_line.production_order_id,'production_order_line_id',p_production_order_line_id,
        'material_id',v_component.material_id,'warehouse_id',p_warehouse_id,
        'quantity_reserved',v_remaining,'bom_version_id',v_line.bom_version_id,
        'bom_version_code',v_line.bom_version_code,'reason',trim(p_reason)
      ),auth.uid());
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'reservation_id',v_reservation_id,'material_id',v_component.material_id,
        'material_code',v_component.material_code,'quantity_reserved',v_remaining,'uom',v_component.base_uom
      ));
      v_count := v_count+1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'production_order_id',v_line.production_order_id,
    'production_order_line_id',p_production_order_line_id,
    'bom_version_id',v_line.bom_version_id,
    'warehouse_id',p_warehouse_id,
    'new_reservation_count',v_count,
    'reservations',v_items,
    'status',CASE WHEN v_count=0 THEN 'already_fully_reserved' ELSE 'reserved' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v26_reserve_order_line_bom(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v26_reserve_order_line_bom(uuid,uuid,text) TO authenticated;

COMMIT;
