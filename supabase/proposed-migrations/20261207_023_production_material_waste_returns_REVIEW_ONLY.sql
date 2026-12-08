-- Sleepee v1.12.3: production material waste and unused-material return controls.
-- REVIEW_ONLY. Compare live schema/history, backup and rehearse on Staging before approval.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.inventory_transactions') IS NULL OR to_regclass('public.inventory_reservations') IS NULL OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.manufacturing_routing_steps') IS NULL OR to_regclass('public.audit_logs') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V28_023_PREFLIGHT_FAILED: required production and inventory relations missing';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_transactions' AND column_name='routing_step_id') THEN RAISE EXCEPTION 'SLEEPEE_V28_023_REQUIRES_MIGRATION_022'; END IF;
 IF to_regclass('public.production_material_waste') IS NOT NULL OR to_regclass('public.production_material_returns') IS NOT NULL THEN RAISE EXCEPTION 'SLEEPEE_V28_023_ALREADY_PRESENT'; END IF;
END $$;
CREATE TABLE public.production_material_waste (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid NOT NULL REFERENCES public.inventory_reservations(id) ON DELETE RESTRICT,
 production_order_line_id uuid NOT NULL REFERENCES public.production_order_lines(id) ON DELETE RESTRICT,
 routing_step_id uuid NOT NULL REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
 inventory_transaction_id uuid NOT NULL REFERENCES public.inventory_transactions(id) ON DELETE RESTRICT,
 location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT, lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
 quantity numeric(16,5) NOT NULL CHECK(quantity>0), reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.production_material_returns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid NOT NULL REFERENCES public.inventory_reservations(id) ON DELETE RESTRICT,
 production_order_line_id uuid NOT NULL REFERENCES public.production_order_lines(id) ON DELETE RESTRICT,
 routing_step_id uuid NOT NULL REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
 inventory_transaction_id uuid NOT NULL UNIQUE REFERENCES public.inventory_transactions(id) ON DELETE RESTRICT,
 location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT, lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
 quantity numeric(16,5) NOT NULL CHECK(quantity>0), reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_material_waste_reservation ON public.production_material_waste(reservation_id,created_at);
CREATE INDEX idx_material_returns_reservation ON public.production_material_returns(reservation_id,created_at);
ALTER TABLE public.production_material_waste ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_material_returns ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.production_material_waste, public.production_material_returns TO authenticated;
CREATE POLICY production_material_waste_read ON public.production_material_waste FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
CREATE POLICY production_material_returns_read ON public.production_material_returns FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));

CREATE OR REPLACE FUNCTION public.sleepee_v28_record_production_material_waste(
 p_reservation_id uuid,p_quantity numeric,p_routing_step_id uuid,p_reason text,p_location_id uuid DEFAULT NULL,p_lot_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_res public.inventory_reservations%ROWTYPE; v_line public.production_order_lines%ROWTYPE; v_routing_id uuid; v_txn uuid; v_issued numeric; v_wasted numeric; v_returned numeric; v_order_status text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_reservation_id IS NULL OR p_routing_step_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_reason,'')))<3 OR length(trim(p_reason))>500 THEN RAISE EXCEPTION 'MATERIAL_WASTE_INPUT_INVALID'; END IF;
 SELECT * INTO v_res FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND OR v_res.status NOT IN ('reserved','partially_issued','issued') OR v_res.production_order_line_id IS NULL OR v_res.production_order_id IS NULL THEN RAISE EXCEPTION 'ORDER_LINE_RESERVATION_REQUIRED'; END IF;
 SELECT pol.* INTO v_line FROM public.production_order_lines pol JOIN public.production_orders po ON po.id=pol.production_order_id AND po.deleted_at IS NULL WHERE pol.id=v_res.production_order_line_id AND pol.production_order_id=v_res.production_order_id FOR UPDATE OF pol,po;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORDER_LINE_NOT_FOUND'; END IF;
 SELECT status INTO v_order_status FROM public.production_orders WHERE id=v_res.production_order_id;
 SELECT pv.routing_version_id INTO v_routing_id FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.status='approved';
 IF v_routing_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.manufacturing_routing_steps WHERE id=p_routing_step_id AND routing_version_id=v_routing_id AND is_optional=false) THEN RAISE EXCEPTION 'APPROVED_ROUTING_STEP_REQUIRED'; END IF;
 IF v_order_status NOT IN ('approved','in_production','partially_completed') THEN RAISE EXCEPTION 'PRODUCTION_ORDER_NOT_ACTIVE'; END IF;
 SELECT coalesce(sum(-quantity_delta),0) INTO v_issued FROM public.inventory_transactions WHERE source_document_type='inventory_reservation' AND source_document_id=v_res.id AND transaction_type='reservation_issue' AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 SELECT coalesce(sum(quantity),0) INTO v_wasted FROM public.production_material_waste WHERE reservation_id=v_res.id AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 SELECT coalesce(sum(quantity),0) INTO v_returned FROM public.production_material_returns WHERE reservation_id=v_res.id AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 IF p_quantity>v_issued-v_wasted-v_returned THEN RAISE EXCEPTION 'WASTE_EXCEEDS_UNCLASSIFIED_ISSUED_QUANTITY'; END IF;
 IF p_location_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_location_id AND warehouse_id=v_res.warehouse_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_MISMATCH'; END IF;
 IF p_lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=v_res.material_id AND quality_status='accepted') THEN RAISE EXCEPTION 'INVENTORY_LOT_NOT_ACCEPTED_OR_MISMATCHED'; END IF;
 IF p_location_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND location_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 IF p_lot_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND lot_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 SELECT id INTO v_txn FROM public.inventory_transactions WHERE source_document_type='inventory_reservation' AND source_document_id=v_res.id AND transaction_type='reservation_issue' AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id ORDER BY occurred_at DESC LIMIT 1;
 IF v_txn IS NULL THEN RAISE EXCEPTION 'NO_ROUTING_ISSUE_TRANSACTION_TO_CLASSIFY'; END IF;
 INSERT INTO public.production_material_waste(reservation_id,production_order_line_id,routing_step_id,inventory_transaction_id,location_id,lot_id,quantity,reason) VALUES(v_res.id,v_res.production_order_line_id,p_routing_step_id,v_txn,p_location_id,p_lot_id,p_quantity,trim(p_reason));
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('production_material_waste',v_txn,'INSERT',jsonb_build_object('reservation_id',v_res.id,'quantity',p_quantity,'routing_step_id',p_routing_step_id,'source_issue_transaction_id',v_txn,'reason',trim(p_reason)),auth.uid());
 RETURN v_txn;
END; $$;

CREATE OR REPLACE FUNCTION public.sleepee_v28_return_unused_production_material(
 p_reservation_id uuid,p_quantity numeric,p_routing_step_id uuid,p_reason text,p_location_id uuid DEFAULT NULL,p_lot_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_res public.inventory_reservations%ROWTYPE; v_line public.production_order_lines%ROWTYPE; v_routing_id uuid; v_txn uuid; v_issued numeric; v_wasted numeric; v_returned numeric;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_reservation_id IS NULL OR p_routing_step_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_reason,'')))<3 OR length(trim(p_reason))>500 THEN RAISE EXCEPTION 'MATERIAL_RETURN_INPUT_INVALID'; END IF;
 SELECT * INTO v_res FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND OR v_res.production_order_line_id IS NULL OR v_res.production_order_id IS NULL THEN RAISE EXCEPTION 'ORDER_LINE_RESERVATION_REQUIRED'; END IF;
 SELECT pol.* INTO v_line FROM public.production_order_lines pol WHERE pol.id=v_res.production_order_line_id AND pol.production_order_id=v_res.production_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORDER_LINE_NOT_FOUND'; END IF;
 SELECT pv.routing_version_id INTO v_routing_id FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.status='approved';
 IF v_routing_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.manufacturing_routing_steps WHERE id=p_routing_step_id AND routing_version_id=v_routing_id AND is_optional=false) THEN RAISE EXCEPTION 'APPROVED_ROUTING_STEP_REQUIRED'; END IF;
 IF p_location_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_location_id AND warehouse_id=v_res.warehouse_id AND is_active) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_MISMATCH'; END IF;
 IF p_lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=v_res.material_id AND quality_status='accepted') THEN RAISE EXCEPTION 'INVENTORY_LOT_NOT_ACCEPTED_OR_MISMATCHED'; END IF;
 IF p_location_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND location_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOCATION_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 IF p_lot_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND lot_id IS NOT NULL) THEN RAISE EXCEPTION 'INVENTORY_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_res.material_id::text||':'||v_res.warehouse_id::text,0));
 SELECT coalesce(sum(-quantity_delta),0) INTO v_issued FROM public.inventory_transactions WHERE source_document_type='inventory_reservation' AND source_document_id=v_res.id AND transaction_type='reservation_issue' AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 SELECT coalesce(sum(quantity),0) INTO v_wasted FROM public.production_material_waste WHERE reservation_id=v_res.id AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 SELECT coalesce(sum(quantity),0) INTO v_returned FROM public.production_material_returns WHERE reservation_id=v_res.id AND routing_step_id=p_routing_step_id AND location_id IS NOT DISTINCT FROM p_location_id AND lot_id IS NOT DISTINCT FROM p_lot_id;
 IF p_quantity>v_issued-v_wasted-v_returned THEN RAISE EXCEPTION 'RETURN_EXCEEDS_UNWASTED_ISSUED_QUANTITY'; END IF;
 INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by,production_order_line_id,routing_step_id)
 SELECT v_res.material_id,v_res.warehouse_id,p_location_id,p_lot_id,'return_in',p_quantity,rm.base_uom,'production_material_return',v_res.id,trim(p_reason),auth.uid(),v_res.production_order_line_id,p_routing_step_id FROM public.raw_materials rm WHERE rm.id=v_res.material_id RETURNING id INTO v_txn;
 INSERT INTO public.production_material_returns(reservation_id,production_order_line_id,routing_step_id,inventory_transaction_id,location_id,lot_id,quantity,reason) VALUES(v_res.id,v_res.production_order_line_id,p_routing_step_id,v_txn,p_location_id,p_lot_id,p_quantity,trim(p_reason));
 UPDATE public.inventory_reservations SET quantity_issued=greatest(quantity_issued-p_quantity,0),quantity_released=quantity_released+p_quantity,status=CASE WHEN quantity_issued-p_quantity+quantity_released+p_quantity>=quantity_reserved THEN 'released' ELSE 'partially_issued' END,released_at=CASE WHEN quantity_issued-p_quantity+quantity_released+p_quantity>=quantity_reserved THEN now() ELSE released_at END WHERE id=v_res.id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('production_material_returns',v_txn,'INSERT',jsonb_build_object('reservation_id',v_res.id,'quantity',p_quantity,'routing_step_id',p_routing_step_id,'reason',trim(p_reason)),auth.uid());
 RETURN v_txn;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v28_record_production_material_waste(uuid,numeric,uuid,text,uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v28_return_unused_production_material(uuid,numeric,uuid,text,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v28_record_production_material_waste(uuid,numeric,uuid,text,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v28_return_unused_production_material(uuid,numeric,uuid,text,uuid,uuid) TO authenticated;
COMMIT;
