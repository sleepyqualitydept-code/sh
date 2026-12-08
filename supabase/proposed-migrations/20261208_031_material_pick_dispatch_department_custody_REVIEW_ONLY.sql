-- Sleepee v2.0.4: controlled material picking, warehouse dispatch and department custody.
-- Additive only. REVIEW_ONLY: apply to Staging only after schema/role preflight and owner approval.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.inventory_transactions') IS NULL OR to_regclass('public.inventory_reservations') IS NULL
 OR to_regclass('public.inventory_lots') IS NULL OR to_regclass('public.warehouse_locations') IS NULL
 OR to_regclass('public.warehouses') IS NULL OR to_regclass('public.raw_materials') IS NULL
 OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.production_orders') IS NULL OR to_regclass('public.production_versions') IS NULL
 OR to_regclass('public.manufacturing_routing_steps') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regclass('public.profiles') IS NULL
 OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V202_031_PREFLIGHT_FAILED: required inventory, order, routing or authorization objects are missing';
 END IF;
 IF to_regclass('public.material_pick_tickets') IS NOT NULL OR to_regclass('public.material_pick_ticket_lines') IS NOT NULL
 OR to_regclass('public.material_department_custody_events') IS NOT NULL
 OR to_regprocedure('public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text)') IS NOT NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V202_031_ALREADY_PRESENT';
 END IF;
END $$;
CREATE TABLE public.material_pick_tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_number text NOT NULL UNIQUE,
 reservation_id uuid NOT NULL REFERENCES public.inventory_reservations(id) ON DELETE RESTRICT,
 production_order_id uuid REFERENCES public.production_orders(id) ON DELETE RESTRICT,
 production_order_line_id uuid REFERENCES public.production_order_lines(id) ON DELETE RESTRICT,
 warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
 material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
 routing_step_id uuid REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
 department_code text NOT NULL CHECK(department_code IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')),
 quantity_requested numeric(16,5) NOT NULL CHECK(quantity_requested>0), quantity_picked numeric(16,5) NOT NULL DEFAULT 0 CHECK(quantity_picked>=0),
 quantity_dispatched numeric(16,5) NOT NULL DEFAULT 0 CHECK(quantity_dispatched>=0), quantity_received numeric(16,5) NOT NULL DEFAULT 0 CHECK(quantity_received>=0),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','picked','dispatched','partially_received','received','cancelled')),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500), created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(), picked_by uuid REFERENCES public.profiles(id), picked_at timestamptz,
 dispatched_by uuid REFERENCES public.profiles(id), dispatched_at timestamptz, received_at timestamptz,
 CHECK(quantity_received<=quantity_dispatched AND quantity_dispatched<=quantity_picked AND quantity_picked<=quantity_requested)
);
CREATE TABLE public.material_pick_ticket_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES public.material_pick_tickets(id) ON DELETE RESTRICT,
 location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT,
 lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
 quantity_picked numeric(16,5) NOT NULL DEFAULT 0 CHECK(quantity_picked>=0), inventory_transaction_id uuid REFERENCES public.inventory_transactions(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 UNIQUE(ticket_id)
);
CREATE TABLE public.material_department_custody_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES public.material_pick_tickets(id) ON DELETE RESTRICT,
 event_type text NOT NULL CHECK(event_type IN ('dispatched','received','shortage_reported','returned_to_warehouse')),
 department_code text NOT NULL CHECK(department_code IN ('wire_chassis','quilting_tailoring','upholstery_assembly','tape_edge','packaging')),
 quantity numeric(16,5) NOT NULL CHECK(quantity>0), notes text NOT NULL CHECK(length(trim(notes)) BETWEEN 3 AND 500),
 performed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(), occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_material_pick_ticket_status ON public.material_pick_tickets(status,created_at DESC);
CREATE INDEX idx_material_pick_ticket_order ON public.material_pick_tickets(production_order_id,production_order_line_id);
CREATE INDEX idx_material_custody_ticket ON public.material_department_custody_events(ticket_id,occurred_at);
CREATE OR REPLACE FUNCTION public.sleepee_v202_reject_custody_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'MATERIAL_CUSTODY_EVENT_IMMUTABLE: append-only custody history'; END; $$;
CREATE TRIGGER trg_sleepee_v202_custody_event_immutable BEFORE UPDATE OR DELETE ON public.material_department_custody_events FOR EACH ROW EXECUTE FUNCTION public.sleepee_v202_reject_custody_event_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v202_reject_custody_event_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.material_pick_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_pick_ticket_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_department_custody_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v202_pick_ticket_read ON public.material_pick_tickets FOR SELECT TO authenticated USING(public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
CREATE POLICY sleepee_v202_pick_line_read ON public.material_pick_ticket_lines FOR SELECT TO authenticated USING(public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
CREATE POLICY sleepee_v202_custody_read ON public.material_department_custody_events FOR SELECT TO authenticated USING(public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.material_pick_tickets,public.material_pick_ticket_lines,public.material_department_custody_events TO authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.material_pick_tickets,public.material_pick_ticket_lines,public.material_department_custody_events FROM authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v202_create_material_pick_ticket(p_reservation_id uuid,p_quantity numeric,p_location_id uuid,p_lot_id uuid,p_routing_step_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_res public.inventory_reservations%ROWTYPE; v_line public.production_order_lines%ROWTYPE; v_routing uuid; v_dept text; v_id uuid; v_ticket text; v_outstanding numeric; v_order_status text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_reservation_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity::text IN ('NaN','Infinity','-Infinity') OR p_quantity<>round(p_quantity,5) OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PICK_TICKET_INPUT_INVALID: quantity must be positive, finite and limited to five decimals'; END IF;
 SELECT * INTO v_res FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
 IF NOT FOUND OR v_res.status NOT IN ('reserved','partially_issued') THEN RAISE EXCEPTION 'RESERVATION_NOT_OPEN'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.raw_materials WHERE id=v_res.material_id AND is_active=true) THEN RAISE EXCEPTION 'PICK_MATERIAL_NOT_ACTIVE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.warehouses WHERE id=v_res.warehouse_id AND is_active=true) THEN RAISE EXCEPTION 'PICK_WAREHOUSE_NOT_ACTIVE'; END IF;
 v_outstanding:=v_res.quantity_reserved-v_res.quantity_issued-v_res.quantity_released;
 SELECT v_outstanding-coalesce(sum(quantity_requested-quantity_dispatched),0) INTO v_outstanding FROM public.material_pick_tickets WHERE reservation_id=v_res.id AND status IN ('draft','picked');
 IF p_quantity>v_outstanding THEN RAISE EXCEPTION 'PICK_EXCEEDS_RESERVATION_OUTSTANDING_OR_OPEN_TICKETS'; END IF;
 IF p_location_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=p_location_id AND warehouse_id=v_res.warehouse_id AND is_active) THEN RAISE EXCEPTION 'PICK_LOCATION_MISMATCH'; END IF;
 IF p_lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=v_res.material_id AND quality_status='accepted') THEN RAISE EXCEPTION 'PICK_LOT_NOT_ACCEPTED_OR_MISMATCHED'; END IF;
 IF p_location_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND location_id IS NOT NULL) THEN RAISE EXCEPTION 'PICK_LOCATION_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 IF p_lot_id IS NULL AND EXISTS(SELECT 1 FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND lot_id IS NOT NULL) THEN RAISE EXCEPTION 'PICK_LOT_REQUIRED_FOR_TRACKED_STOCK'; END IF;
 IF v_res.production_order_line_id IS NULL OR v_res.production_order_id IS NULL OR p_routing_step_id IS NULL THEN RAISE EXCEPTION 'PICK_REQUIRES_PRODUCTION_ORDER_LINE_AND_ROUTING_STEP'; END IF;
 SELECT pol.* INTO v_line FROM public.production_order_lines pol WHERE pol.id=v_res.production_order_line_id AND pol.production_order_id=v_res.production_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PICK_ORDER_LINE_NOT_FOUND'; END IF;
 SELECT po.status INTO v_order_status FROM public.production_orders po WHERE po.id=v_res.production_order_id AND po.deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR v_order_status NOT IN ('approved','in_production','partially_completed') THEN RAISE EXCEPTION 'PICK_ORDER_NOT_RELEASED_FOR_MATERIAL_HANDOFF'; END IF;
 SELECT pv.routing_version_id INTO v_routing FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.status='approved';
 SELECT rs.department_code INTO v_dept FROM public.manufacturing_routing_steps rs WHERE rs.id=p_routing_step_id AND rs.routing_version_id=v_routing AND rs.is_optional=false;
 IF v_dept IS NULL THEN RAISE EXCEPTION 'PICK_ROUTING_STEP_NOT_IN_APPROVED_VERSION'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_res.material_id::text||':'||v_res.warehouse_id::text,0));
 IF (SELECT coalesce(sum(quantity_delta),0) FROM public.inventory_transactions WHERE material_id=v_res.material_id AND warehouse_id=v_res.warehouse_id AND (p_location_id IS NULL OR location_id=p_location_id) AND (p_lot_id IS NULL OR lot_id=p_lot_id)) < p_quantity THEN RAISE EXCEPTION 'PICK_BUCKET_STOCK_INSUFFICIENT'; END IF;
 v_ticket:='PICK-'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSMS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 INSERT INTO public.material_pick_tickets(ticket_number,reservation_id,production_order_id,production_order_line_id,warehouse_id,material_id,routing_step_id,department_code,quantity_requested,reason)
 VALUES(v_ticket,v_res.id,v_res.production_order_id,v_res.production_order_line_id,v_res.warehouse_id,v_res.material_id,p_routing_step_id,v_dept,p_quantity,trim(p_reason)) RETURNING id INTO v_id;
 INSERT INTO public.material_pick_ticket_lines(ticket_id,location_id,lot_id) VALUES(v_id,p_location_id,p_lot_id);
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('material_pick_tickets',v_id,'INSERT',jsonb_build_object('ticket_number',v_ticket,'reservation_id',v_res.id,'quantity',p_quantity,'department_code',v_dept,'routing_step_id',p_routing_step_id),auth.uid());
 RETURN v_id;
END; $$;
CREATE OR REPLACE FUNCTION public.sleepee_v202_confirm_material_pick(p_ticket_id uuid,p_quantity numeric,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_t public.material_pick_tickets%ROWTYPE; v_l public.material_pick_ticket_lines%ROWTYPE; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_t FROM public.material_pick_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR v_t.status<>'draft' THEN RAISE EXCEPTION 'PICK_TICKET_NOT_DRAFT'; END IF;
 IF p_ticket_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity::text IN ('NaN','Infinity','-Infinity') OR p_quantity<>round(p_quantity,5) OR p_quantity>v_t.quantity_requested OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PICK_CONFIRM_INPUT_INVALID'; END IF;
 SELECT * INTO v_l FROM public.material_pick_ticket_lines WHERE ticket_id=v_t.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PICK_TICKET_LINE_MISSING'; END IF;
 UPDATE public.material_pick_ticket_lines SET quantity_picked=p_quantity WHERE id=v_l.id;
 UPDATE public.material_pick_tickets SET quantity_picked=p_quantity,status='picked',picked_by=auth.uid(),picked_at=now(),reason=left(reason||' | Pick: '||trim(p_notes),500) WHERE id=v_t.id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by) VALUES('material_pick_tickets',v_t.id,'UPDATE',jsonb_build_object('status','draft'),jsonb_build_object('status','picked','quantity_picked',p_quantity),auth.uid());
 RETURN v_t.id;
END; $$;
CREATE OR REPLACE FUNCTION public.sleepee_v202_dispatch_material_to_department(p_ticket_id uuid,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_t public.material_pick_tickets%ROWTYPE; v_l public.material_pick_ticket_lines%ROWTYPE; v_r public.inventory_reservations%ROWTYPE; v_onhand numeric; v_other numeric; v_tx uuid; v_order_status text; v_routing uuid; v_department text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_t FROM public.material_pick_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR v_t.status<>'picked' OR v_t.quantity_picked<=0 THEN RAISE EXCEPTION 'PICK_TICKET_NOT_READY_TO_DISPATCH'; END IF;
 IF p_ticket_id IS NULL OR length(trim(coalesce(p_notes,'')))>500 THEN RAISE EXCEPTION 'MATERIAL_DISPATCH_NOTES_INVALID'; END IF;
 SELECT * INTO v_l FROM public.material_pick_ticket_lines WHERE ticket_id=v_t.id FOR UPDATE;
 IF NOT FOUND OR v_l.quantity_picked IS DISTINCT FROM v_t.quantity_picked OR v_l.quantity_picked<=0 THEN RAISE EXCEPTION 'PICK_TICKET_LINE_MISSING_OR_QUANTITY_MISMATCH'; END IF;
 IF v_l.location_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.warehouse_locations WHERE id=v_l.location_id AND warehouse_id=v_t.warehouse_id AND is_active) THEN RAISE EXCEPTION 'DISPATCH_LOCATION_INACTIVE_OR_MISMATCHED'; END IF;
 IF v_l.lot_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_lots WHERE id=v_l.lot_id AND material_id=v_t.material_id AND quality_status='accepted') THEN RAISE EXCEPTION 'DISPATCH_LOT_NOT_ACCEPTED'; END IF;
 SELECT * INTO v_r FROM public.inventory_reservations WHERE id=v_t.reservation_id FOR UPDATE;
 IF NOT FOUND OR v_r.status NOT IN ('reserved','partially_issued') THEN RAISE EXCEPTION 'DISPATCH_RESERVATION_NOT_OPEN'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.raw_materials WHERE id=v_t.material_id AND is_active=true) THEN RAISE EXCEPTION 'DISPATCH_MATERIAL_NOT_ACTIVE'; END IF;
 SELECT po.status INTO v_order_status FROM public.production_orders po WHERE po.id=v_t.production_order_id AND po.deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR v_order_status NOT IN ('approved','in_production','partially_completed') THEN RAISE EXCEPTION 'DISPATCH_ORDER_NOT_RELEASED'; END IF;
 SELECT pv.routing_version_id INTO v_routing FROM public.production_order_lines pol JOIN public.production_versions pv ON pv.id=pol.production_version_id AND pv.status='approved' WHERE pol.id=v_t.production_order_line_id AND pol.production_order_id=v_t.production_order_id;
 SELECT rs.department_code INTO v_department FROM public.manufacturing_routing_steps rs WHERE rs.id=v_t.routing_step_id AND rs.routing_version_id=v_routing AND rs.is_optional=false;
 IF v_department IS NULL OR v_department<>v_t.department_code THEN RAISE EXCEPTION 'DISPATCH_ROUTING_STEP_NO_LONGER_VALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_r.material_id::text||':'||v_r.warehouse_id::text,0));
 IF v_t.quantity_picked>v_r.quantity_reserved-v_r.quantity_issued-v_r.quantity_released THEN RAISE EXCEPTION 'DISPATCH_EXCEEDS_RESERVATION_OUTSTANDING'; END IF;
 SELECT coalesce(sum(quantity_delta),0) INTO v_onhand FROM public.inventory_transactions WHERE material_id=v_t.material_id AND warehouse_id=v_t.warehouse_id AND (v_l.location_id IS NULL OR location_id=v_l.location_id) AND (v_l.lot_id IS NULL OR lot_id=v_l.lot_id);
 SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_other FROM public.inventory_reservations WHERE material_id=v_t.material_id AND warehouse_id=v_t.warehouse_id AND id<>v_r.id AND status IN ('reserved','partially_issued');
 IF v_onhand<v_t.quantity_picked OR ((SELECT coalesce(sum(quantity_delta),0) FROM public.inventory_transactions WHERE material_id=v_t.material_id AND warehouse_id=v_t.warehouse_id)-v_t.quantity_picked)<v_other THEN RAISE EXCEPTION 'DISPATCH_STOCK_OR_OTHER_RESERVATION_GUARD'; END IF;
 INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by,production_order_line_id,routing_step_id)
 SELECT v_t.material_id,v_t.warehouse_id,v_l.location_id,v_l.lot_id,'reservation_issue',-v_t.quantity_picked,rm.base_uom,'material_pick_ticket',v_t.id,coalesce(nullif(trim(p_notes),''),'Department dispatch: '||v_t.department_code),auth.uid(),v_t.production_order_line_id,v_t.routing_step_id FROM public.raw_materials rm WHERE rm.id=v_t.material_id RETURNING id INTO v_tx;
 IF v_tx IS NULL THEN RAISE EXCEPTION 'DISPATCH_INVENTORY_TRANSACTION_NOT_POSTED'; END IF;
 UPDATE public.material_pick_ticket_lines SET inventory_transaction_id=v_tx WHERE id=v_l.id;
 UPDATE public.inventory_reservations SET quantity_issued=quantity_issued+v_t.quantity_picked,status=CASE WHEN quantity_issued+v_t.quantity_picked+quantity_released>=quantity_reserved THEN 'issued' ELSE 'partially_issued' END WHERE id=v_r.id;
 UPDATE public.material_pick_tickets SET quantity_dispatched=quantity_picked,status='dispatched',dispatched_by=auth.uid(),dispatched_at=now() WHERE id=v_t.id;
 INSERT INTO public.material_department_custody_events(ticket_id,event_type,department_code,quantity,notes) VALUES(v_t.id,'dispatched',v_t.department_code,v_t.quantity_picked,coalesce(nullif(trim(p_notes),''),'Dispatched from warehouse'));
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('material_pick_tickets',v_t.id,'DISPATCH',jsonb_build_object('transaction_id',v_tx,'quantity',v_t.quantity_picked,'department_code',v_t.department_code),auth.uid());
 RETURN v_tx;
END; $$;
CREATE OR REPLACE FUNCTION public.sleepee_v202_receive_material_at_department(p_ticket_id uuid,p_quantity numeric,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_t public.material_pick_tickets%ROWTYPE; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_t FROM public.material_pick_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR v_t.status NOT IN ('dispatched','partially_received') THEN RAISE EXCEPTION 'DEPARTMENT_RECEIPT_NOT_OPEN'; END IF;
 IF p_ticket_id IS NULL OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'DEPARTMENT_RECEIPT_NOTES_INVALID'; END IF;
 IF p_quantity IS NULL OR p_quantity<=0 OR p_quantity::text IN ('NaN','Infinity','-Infinity') OR p_quantity<>round(p_quantity,5) OR p_quantity>v_t.quantity_dispatched-v_t.quantity_received THEN RAISE EXCEPTION 'DEPARTMENT_RECEIPT_INPUT_INVALID'; END IF;
 INSERT INTO public.material_department_custody_events(ticket_id,event_type,department_code,quantity,notes) VALUES(v_t.id,'received',v_t.department_code,p_quantity,trim(p_notes)) RETURNING id INTO v_id;
 UPDATE public.material_pick_tickets SET quantity_received=quantity_received+p_quantity,status=CASE WHEN quantity_received+p_quantity>=quantity_dispatched THEN 'received' ELSE 'partially_received' END,received_at=CASE WHEN quantity_received+p_quantity>=quantity_dispatched THEN now() ELSE received_at END WHERE id=v_t.id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('material_pick_tickets',v_t.id,'RECEIVE',jsonb_build_object('receipt_event_id',v_id,'quantity',p_quantity,'department_code',v_t.department_code),auth.uid());
 RETURN v_id;
END; $$;
CREATE OR REPLACE FUNCTION public.sleepee_v204_cancel_draft_material_pick_ticket(p_ticket_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_t public.material_pick_tickets%ROWTYPE; v_l public.material_pick_ticket_lines%ROWTYPE; v_reason text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 v_reason:=trim(coalesce(p_reason,''));
 IF p_ticket_id IS NULL OR length(v_reason) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PICK_TICKET_CANCEL_INPUT_INVALID'; END IF;
 SELECT * INTO v_t FROM public.material_pick_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR v_t.status<>'draft' OR v_t.quantity_picked<>0 THEN RAISE EXCEPTION 'ONLY_UNPICKED_DRAFT_TICKETS_CAN_BE_CANCELLED'; END IF;
 SELECT * INTO v_l FROM public.material_pick_ticket_lines WHERE ticket_id=v_t.id FOR UPDATE;
 IF NOT FOUND OR v_l.quantity_picked<>0 OR v_l.inventory_transaction_id IS NOT NULL THEN RAISE EXCEPTION 'PICK_TICKET_HAS_PHYSICAL_PICK_TRACE'; END IF;
 UPDATE public.material_pick_tickets SET status='cancelled',reason=left(reason||' | Cancelled: '||v_reason,500) WHERE id=v_t.id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
 VALUES('material_pick_tickets',v_t.id,'CANCEL',jsonb_build_object('status',v_t.status),jsonb_build_object('status','cancelled','reason',v_reason),auth.uid());
 RETURN v_t.id;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v202_create_material_pick_ticket(uuid,numeric,uuid,uuid,uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v202_confirm_material_pick(uuid,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v202_dispatch_material_to_department(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v202_receive_material_at_department(uuid,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v202_create_material_pick_ticket(uuid,numeric,uuid,uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v202_confirm_material_pick(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v202_dispatch_material_to_department(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v202_receive_material_at_department(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text) TO authenticated;
COMMIT;
