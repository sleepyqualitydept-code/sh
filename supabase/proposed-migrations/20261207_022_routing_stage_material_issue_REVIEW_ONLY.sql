-- Sleepee v1.12.2: routing-stage-aware material issue traceability. REVIEW_ONLY; rehearse on Staging first.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.inventory_transactions') IS NULL OR to_regclass('public.inventory_reservations') IS NULL OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.production_versions') IS NULL OR to_regclass('public.manufacturing_routing_steps') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V27_022_PREFLIGHT_FAILED: required inventory, routing or role objects missing';
 END IF;
 IF to_regprocedure('public.sleepee_v27_issue_reserved_material_at_step(uuid,numeric,text,uuid,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'SLEEPEE_V27_022_ALREADY_PRESENT'; END IF;
END $$;
ALTER TABLE public.inventory_transactions ADD COLUMN production_order_line_id uuid REFERENCES public.production_order_lines(id) ON DELETE RESTRICT, ADD COLUMN routing_step_id uuid REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT;
CREATE INDEX idx_sleepee_v27_issue_order_step ON public.inventory_transactions(production_order_line_id,routing_step_id,material_id) WHERE production_order_line_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.sleepee_v27_issue_reserved_material_at_step(
 p_reservation_id uuid,p_quantity numeric,p_reason text,p_routing_step_id uuid,p_location_id uuid DEFAULT NULL,p_lot_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_res public.inventory_reservations%ROWTYPE; v_line public.production_order_lines%ROWTYPE; v_routing_id uuid; v_on_hand numeric; v_other_reserved numeric; v_outstanding numeric; v_txn uuid; v_order_status text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_reservation_id IS NULL OR p_routing_step_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_reason,'')))<3 OR length(trim(p_reason))>500 THEN RAISE EXCEPTION 'ROUTING_ISSUE_INPUT_INVALID'; END IF;
 SELECT * INTO v_res FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND OR v_res.status NOT IN ('reserved','partially_issued') THEN RAISE EXCEPTION 'INVENTORY_RESERVATION_NOT_OPEN'; END IF;
 IF v_res.production_order_line_id IS NULL OR v_res.production_order_id IS NULL THEN RAISE EXCEPTION 'ORDER_LINE_BOM_RESERVATION_REQUIRED_FOR_ROUTING_ISSUE'; END IF;
 SELECT pol.*,po.status INTO v_line,v_order_status FROM public.production_order_lines pol JOIN public.production_orders po ON po.id=pol.production_order_id AND po.deleted_at IS NULL WHERE pol.id=v_res.production_order_line_id AND pol.production_order_id=v_res.production_order_id FOR UPDATE OF pol,po;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORDER_LINE_NOT_FOUND'; END IF;
 SELECT pv.routing_version_id INTO v_routing_id FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.status='approved';
 IF v_routing_id IS NULL THEN RAISE EXCEPTION 'APPROVED_ROUTING_VERSION_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.manufacturing_routing_steps rs WHERE rs.id=p_routing_step_id AND rs.routing_version_id=v_routing_id AND rs.is_optional=false) THEN RAISE EXCEPTION 'ROUTING_STEP_NOT_IN_APPROVED_PRODUCTION_VERSION'; END IF;
 IF v_order_status NOT IN ('approved','in_production','partially_completed') THEN RAISE EXCEPTION 'INVENTORY_ORDER_NOT_RELEASED_FOR_ISSUE'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_res.material_id::text||':'||v_res.warehouse_id::text,0));
 v_outstanding:=v_res.quantity_reserved-v_res.quantity_issued-v_res.quantity_released;
 IF p_quantity>v_outstanding THEN RAISE EXCEPTION 'INVENTORY_ISSUE_EXCEEDS_RESERVATION'; END IF;
 IF p_location_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_location_id AND warehouse_id=v_res.warehouse_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_MISMATCH'; END IF;
 IF p_lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=v_res.material_id AND quality_status='accepted') THEN RAISE EXCEPTION 'INVENTORY_LOT_NOT_ACCEPTED_OR_MISMATCHED'; END IF;
 IF p_location_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND location_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 IF p_lot_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND lot_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 SELECT coalesce(sum(quantity_delta),0) INTO v_on_hand FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND (p_location_id IS NULL OR location_id=p_location_id) AND (p_lot_id IS NULL OR lot_id=p_lot_id);
 SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_other_reserved FROM public.inventory_reservations WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND id<>v_res.id AND status IN ('reserved','partially_issued');
 IF v_on_hand<p_quantity OR (coalesce((SELECT sum(quantity_delta) FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id),0)-p_quantity)<v_other_reserved THEN RAISE EXCEPTION 'INVENTORY_ISSUE_WOULD_CONSUME_OTHER_RESERVATIONS'; END IF;
 INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by,production_order_line_id,routing_step_id)
 SELECT v_res.material_id,v_res.warehouse_id,p_location_id,p_lot_id,'reservation_issue',-p_quantity,rm.base_uom,'inventory_reservation',v_res.id,trim(p_reason),auth.uid(),v_res.production_order_line_id,p_routing_step_id FROM public.raw_materials rm WHERE rm.id=v_res.material_id RETURNING id INTO v_txn;
 UPDATE public.inventory_reservations SET quantity_issued=quantity_issued+p_quantity,status=CASE WHEN quantity_issued+p_quantity+quantity_released>=quantity_reserved THEN 'issued' ELSE 'partially_issued' END WHERE id=v_res.id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by) VALUES('inventory_reservations',v_res.id,'UPDATE',jsonb_build_object('quantity_issued',v_res.quantity_issued,'status',v_res.status),jsonb_build_object('quantity_issued',v_res.quantity_issued+p_quantity,'transaction_id',v_txn,'production_order_line_id',v_res.production_order_line_id,'routing_step_id',p_routing_step_id,'reason',trim(p_reason)),auth.uid());
 RETURN v_txn;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v27_issue_reserved_material_at_step(uuid,numeric,text,uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v27_issue_reserved_material_at_step(uuid,numeric,text,uuid,uuid,uuid) TO authenticated;
COMMIT;
