-- Sleepee v1.8.4 inventory execution controls.
-- Additive, append-only ledger operations. Depends on verified contracts 001-009.
-- Reserve / issue / transfer / count adjustment are atomic SECURITY DEFINER RPCs.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.get_current_user_role()') IS NULL
     OR to_regclass('public.inventory_transactions') IS NULL
     OR to_regclass('public.inventory_reservations') IS NULL
     OR to_regclass('public.inventory_lots') IS NULL
     OR to_regclass('public.warehouse_locations') IS NULL
     OR to_regclass('public.product_bom_components') IS NULL
     OR to_regclass('public.production_order_lines') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_CONTROL_PREFLIGHT_FAILED: required role helper or base tables are missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='product_bom_components' AND column_name='material_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='production_order_lines' AND column_name='production_version_id') THEN
    RAISE EXCEPTION 'INVENTORY_CONTROL_PREFLIGHT_FAILED: approved BOM-to-material links or order production-version links are missing';
  END IF;
END;
$$;

-- Close direct client write paths. All stock changes must pass through atomic RPCs.
REVOKE INSERT, UPDATE, DELETE ON public.inventory_transactions FROM authenticated;
DROP POLICY IF EXISTS sleepee_v18_inventory_transactions_insert ON public.inventory_transactions;
REVOKE INSERT, UPDATE, DELETE ON public.inventory_reservations FROM authenticated;
DROP POLICY IF EXISTS sleepee_v18_inventory_reservations_manage ON public.inventory_reservations;

CREATE OR REPLACE FUNCTION public.sleepee_v20_reserve_inventory(
  p_material_id uuid,
  p_warehouse_id uuid,
  p_quantity numeric,
  p_plan_line_id uuid DEFAULT NULL,
  p_production_order_id uuid DEFAULT NULL,
  p_reason text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_on_hand numeric;
  v_reserved numeric;
  v_available numeric;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 OR (p_plan_line_id IS NULL AND p_production_order_id IS NULL) THEN
    RAISE EXCEPTION 'INVENTORY_RESERVATION_INPUT_INVALID';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.raw_materials WHERE id=p_material_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_ACTIVE';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_WAREHOUSE_NOT_ACTIVE';
  END IF;
  IF p_plan_line_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.production_plan_lines
     WHERE id=p_plan_line_id AND status IN ('approved','scheduled','in_progress','partially_completed')
  ) THEN RAISE EXCEPTION 'INVENTORY_PLAN_LINE_NOT_RELEASED'; END IF;
  IF p_production_order_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.production_orders
     WHERE id=p_production_order_id AND status IN ('approved','in_production','partially_completed') AND deleted_at IS NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_PRODUCTION_ORDER_NOT_RELEASED'; END IF;
  IF p_plan_line_id IS NOT NULL AND p_production_order_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.production_order_lines
     WHERE production_order_id=p_production_order_id AND production_plan_line_id=p_plan_line_id
  ) THEN RAISE EXCEPTION 'INVENTORY_PLAN_LINE_ORDER_LINK_MISMATCH'; END IF;
  IF p_plan_line_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.production_plan_lines pl
    JOIN public.production_versions pv ON pv.id=pl.production_version_id AND pv.status='approved'
    JOIN public.product_bom_components bc ON bc.bom_version_id=pv.bom_version_id AND bc.material_id=p_material_id
    WHERE pl.id=p_plan_line_id
  ) THEN RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_MAPPED_IN_PLAN_BOM'; END IF;
  IF p_production_order_id IS NOT NULL AND p_plan_line_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.production_order_lines pol
    JOIN public.production_versions pv ON pv.id=pol.production_version_id AND pv.status='approved'
    JOIN public.product_bom_components bc ON bc.bom_version_id=pv.bom_version_id AND bc.material_id=p_material_id
    WHERE pol.production_order_id=p_production_order_id
  ) THEN RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_MAPPED_IN_ORDER_BOM'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text || ':' || p_warehouse_id::text, 0));

  SELECT coalesce(sum(quantity_delta),0) INTO v_on_hand
    FROM public.inventory_transactions
   WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id;
  SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_reserved
    FROM public.inventory_reservations
   WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id AND status IN ('reserved','partially_issued');
  v_available := v_on_hand-v_reserved;
  IF v_available < p_quantity THEN
    RAISE EXCEPTION 'INVENTORY_INSUFFICIENT_AVAILABLE: requested %, available %',p_quantity,v_available;
  END IF;

  INSERT INTO public.inventory_reservations(material_id,warehouse_id,plan_line_id,production_order_id,quantity_reserved,status,notes,created_by)
  VALUES(p_material_id,p_warehouse_id,p_plan_line_id,p_production_order_id,p_quantity,'reserved',nullif(trim(p_reason),''),auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('inventory_reservations',v_id,'INSERT',jsonb_build_object('material_id',p_material_id,'warehouse_id',p_warehouse_id,
    'quantity_reserved',p_quantity,'plan_line_id',p_plan_line_id,'production_order_id',p_production_order_id,'reason',nullif(trim(p_reason),'')),auth.uid());
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v20_issue_reserved_material(
  p_reservation_id uuid,
  p_quantity numeric,
  p_reason text,
  p_location_id uuid DEFAULT NULL,
  p_lot_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res public.inventory_reservations%ROWTYPE;
  v_on_hand numeric;
  v_other_reserved numeric;
  v_outstanding numeric;
  v_txn uuid;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 OR nullif(trim(p_reason),'') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_ISSUE_INPUT_INVALID';
  END IF;
  SELECT * INTO v_res FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
  IF NOT FOUND OR v_res.status NOT IN ('reserved','partially_issued') THEN RAISE EXCEPTION 'INVENTORY_RESERVATION_NOT_OPEN'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_res.material_id::text || ':' || v_res.warehouse_id::text, 0));
  v_outstanding := v_res.quantity_reserved-v_res.quantity_issued-v_res.quantity_released;
  IF p_quantity>v_outstanding THEN RAISE EXCEPTION 'INVENTORY_ISSUE_EXCEEDS_RESERVATION'; END IF;
  IF p_location_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.warehouse_locations WHERE id=p_location_id AND warehouse_id=v_res.warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_LOCATION_MISMATCH';
  END IF;
  IF p_lot_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=v_res.material_id AND quality_status='accepted') THEN
    RAISE EXCEPTION 'INVENTORY_LOT_NOT_ACCEPTED_OR_MISMATCHED';
  END IF;
  IF v_res.production_order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.production_orders WHERE id=v_res.production_order_id AND status IN ('approved','in_production','partially_completed') AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'INVENTORY_ORDER_NOT_RELEASED_FOR_ISSUE';
  END IF;
  IF v_res.plan_line_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.production_plan_lines WHERE id=v_res.plan_line_id AND status IN ('approved','scheduled','in_progress','partially_completed')) THEN
    RAISE EXCEPTION 'INVENTORY_PLAN_LINE_NOT_RELEASED_FOR_ISSUE';
  END IF;

  IF p_location_id IS NULL AND EXISTS (
    SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND location_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_REQUIRED_FOR_TRACKED_STOCK'; END IF;
  IF p_lot_id IS NULL AND EXISTS (
    SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND lot_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
  SELECT coalesce(sum(quantity_delta),0) INTO v_on_hand
    FROM public.inventory_transactions
   WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id
     AND (p_location_id IS NULL OR location_id=p_location_id)
     AND (p_lot_id IS NULL OR lot_id=p_lot_id);
  SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_other_reserved
    FROM public.inventory_reservations
   WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id
     AND id<>v_res.id AND status IN ('reserved','partially_issued');
  IF v_on_hand<p_quantity OR (coalesce((SELECT sum(quantity_delta) FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id),0)-p_quantity)<v_other_reserved THEN
    RAISE EXCEPTION 'INVENTORY_ISSUE_WOULD_CONSUME_OTHER_RESERVATIONS';
  END IF;

  INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by)
  SELECT v_res.material_id,v_res.warehouse_id,p_location_id,p_lot_id,'reservation_issue',-p_quantity,rm.base_uom,'inventory_reservation',v_res.id,
         trim(p_reason),auth.uid()
    FROM public.raw_materials rm WHERE rm.id=v_res.material_id
  RETURNING id INTO v_txn;
  UPDATE public.inventory_reservations
     SET quantity_issued=quantity_issued+p_quantity,
         status=CASE WHEN quantity_issued+p_quantity+quantity_released>=quantity_reserved THEN 'issued' ELSE 'partially_issued' END
   WHERE id=v_res.id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES('inventory_reservations',v_res.id,'UPDATE',jsonb_build_object('quantity_issued',v_res.quantity_issued,'status',v_res.status),
    jsonb_build_object('quantity_issued',v_res.quantity_issued+p_quantity,'transaction_id',v_txn,'reason',trim(p_reason)),auth.uid());
  RETURN v_txn;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v20_transfer_inventory(
  p_material_id uuid,
  p_source_warehouse_id uuid,
  p_destination_warehouse_id uuid,
  p_quantity numeric,
  p_source_location_id uuid,
  p_destination_location_id uuid,
  p_lot_id uuid,
  p_reference text,
  p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_on_hand numeric;
  v_reserved numeric;
  v_doc uuid := gen_random_uuid();
  v_uom text;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  IF p_quantity IS NULL OR p_quantity<=0 OR p_source_warehouse_id=p_destination_warehouse_id OR
     p_source_location_id IS NULL OR p_destination_location_id IS NULL OR nullif(trim(p_reason),'') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_INPUT_INVALID';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.raw_materials WHERE id=p_material_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_ACTIVE'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.warehouses WHERE id=p_source_warehouse_id AND is_active) OR
     NOT EXISTS(SELECT 1 FROM public.warehouses WHERE id=p_destination_warehouse_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_WAREHOUSE_NOT_ACTIVE'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_source_location_id AND warehouse_id=p_source_warehouse_id AND is_active) OR
     NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_destination_location_id AND warehouse_id=p_destination_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_TRANSFER_LOCATION_MISMATCH';
  END IF;
  IF p_lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=p_material_id AND quality_status='accepted') THEN
    RAISE EXCEPTION 'INVENTORY_LOT_NOT_ACCEPTED_OR_MISMATCHED';
  END IF;
  IF p_lot_id IS NULL AND EXISTS (
    SELECT 1 FROM public.inventory_transactions WHERE material_id=p_material_id AND warehouse_id=p_source_warehouse_id AND lot_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
  IF p_source_warehouse_id<p_destination_warehouse_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_source_warehouse_id::text,0));
    PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_destination_warehouse_id::text,0));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_destination_warehouse_id::text,0));
    PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_source_warehouse_id::text,0));
  END IF;
  SELECT coalesce(sum(quantity_delta),0) INTO v_on_hand FROM public.inventory_transactions
   WHERE material_id=p_material_id AND warehouse_id=p_source_warehouse_id
     AND location_id IS NOT DISTINCT FROM p_source_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
  SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_reserved
   FROM public.inventory_reservations WHERE material_id=p_material_id AND warehouse_id=p_source_warehouse_id AND status IN ('reserved','partially_issued');
  IF p_quantity>v_on_hand OR p_quantity>v_on_hand-v_reserved THEN RAISE EXCEPTION 'INVENTORY_TRANSFER_EXCEEDS_AVAILABLE_STOCK'; END IF;
  SELECT base_uom INTO v_uom FROM public.raw_materials WHERE id=p_material_id;
  INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by)
  VALUES(p_material_id,p_source_warehouse_id,p_source_location_id,p_lot_id,'transfer_out',-p_quantity,v_uom,'inventory_transfer',v_doc,
    concat_ws(' | ',nullif(trim(p_reference),''),trim(p_reason)),auth.uid());
  INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by)
  VALUES(p_material_id,p_destination_warehouse_id,p_destination_location_id,p_lot_id,'transfer_in',p_quantity,v_uom,'inventory_transfer',v_doc,
    concat_ws(' | ',nullif(trim(p_reference),''),trim(p_reason)),auth.uid());
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('inventory_transactions',v_doc,'INSERT',jsonb_build_object('material_id',p_material_id,'source_warehouse_id',p_source_warehouse_id,
    'destination_warehouse_id',p_destination_warehouse_id,'quantity',p_quantity,'lot_id',p_lot_id,'reason',trim(p_reason)),auth.uid());
  RETURN v_doc;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v20_record_inventory_count(
  p_material_id uuid,
  p_warehouse_id uuid,
  p_counted_quantity numeric,
  p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_book numeric;
  v_reserved numeric;
  v_delta numeric;
  v_txn uuid;
  v_uom text;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  IF p_counted_quantity IS NULL OR p_counted_quantity<0 OR nullif(trim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'INVENTORY_COUNT_INPUT_INVALID'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_WAREHOUSE_NOT_ACTIVE'; END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_transactions WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id AND (location_id IS NOT NULL OR lot_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'INVENTORY_COUNT_REQUIRES_LOCATION_AND_LOT_COUNT_WORKFLOW';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_warehouse_id::text,0));
  SELECT coalesce(sum(quantity_delta),0) INTO v_book FROM public.inventory_transactions WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id;
  SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_reserved
    FROM public.inventory_reservations WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id AND status IN ('reserved','partially_issued');
  IF p_counted_quantity<v_reserved THEN RAISE EXCEPTION 'INVENTORY_COUNT_BELOW_RESERVED_QUANTITY'; END IF;
  SELECT base_uom INTO v_uom FROM public.raw_materials WHERE id=p_material_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_ACTIVE'; END IF;
  v_delta:=p_counted_quantity-v_book;
  IF v_delta=0 THEN RAISE EXCEPTION 'INVENTORY_COUNT_NO_VARIANCE'; END IF;
  INSERT INTO public.inventory_transactions(material_id,warehouse_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by)
  VALUES(p_material_id,p_warehouse_id,CASE WHEN v_delta>0 THEN 'adjustment_in' ELSE 'adjustment_out' END,v_delta,v_uom,'cycle_count',gen_random_uuid(),
    concat_ws(' | ','Book='||v_book,'Counted='||p_counted_quantity,trim(p_reason)),auth.uid())
  RETURNING id INTO v_txn;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES('inventory_transactions',v_txn,'INSERT',jsonb_build_object('book_quantity',v_book),
    jsonb_build_object('counted_quantity',p_counted_quantity,'delta',v_delta,'reason',trim(p_reason)),auth.uid());
  RETURN v_txn;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v20_issue_reserved_material(uuid,numeric,text,uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v20_transfer_inventory(uuid,uuid,uuid,numeric,uuid,uuid,uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v20_record_inventory_count(uuid,uuid,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_issue_reserved_material(uuid,numeric,text,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_transfer_inventory(uuid,uuid,uuid,numeric,uuid,uuid,uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_record_inventory_count(uuid,uuid,numeric,text) TO authenticated;

COMMIT;
-- END REVIEW_ONLY. Requires 001-009 verified on staging; never auto-deploy this file.
