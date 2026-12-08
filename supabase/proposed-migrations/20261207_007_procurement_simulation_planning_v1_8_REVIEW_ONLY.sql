-- SLEEPEE v1.8.2 — PROCUREMENT WORKFLOW + CAPACITY SIMULATION
-- Additive, REVIEW_ONLY. Depends on 005 and 006. No source data is seeded.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public.purchase_requisitions') IS NULL OR to_regclass('public.goods_receipts') IS NULL
     OR to_regclass('public.planning_scenarios') IS NULL OR to_regclass('public.machine_capacity_rates') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_007_PREFLIGHT_FAILED: migration 005 is not present';
  END IF;
  IF to_regprocedure('public.sleepee_v18_post_goods_receipt(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_007_PREFLIGHT_FAILED: migration 006 is not present';
  END IF;
  IF to_regclass('public.purchase_supplier_quotes') IS NOT NULL OR to_regclass('public.purchase_supplier_quote_lines') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_create_order_from_plan(uuid)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_release_production_plan(uuid)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_submit_requisition(uuid)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_approve_requisition(uuid)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_create_purchase_order(uuid,uuid,uuid,text,date,character)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_approve_purchase_order(uuid)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_submit_supplier_quote(uuid,uuid,text,character,date,integer,jsonb)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_create_goods_receipt(uuid,uuid,text,jsonb)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_inspect_goods_receipt(uuid,jsonb)') IS NOT NULL
     OR to_regprocedure('public.sleepee_v18_run_capacity_simulation(uuid)') IS NOT NULL
     OR EXISTS(SELECT 1 FROM pg_policies WHERE policyname LIKE 'sleepee_v18_purchase_supplier_%') THEN
    RAISE EXCEPTION 'SLEEPEE_V18_007_BLOCKED: partial or prior 007 objects exist; inspect deployment state before proceeding';
  END IF;
END $$;

-- Convert released plan lines into one draft production order with immutable engineering snapshots.
CREATE OR REPLACE FUNCTION public.sleepee_v18_create_order_from_plan(p_plan_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_order uuid:=gen_random_uuid(); v_number text; v_seq integer; v_plan record; v_line record; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_plan FROM public.production_plans WHERE id=p_plan_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_FOUND'; END IF;
 IF v_plan.status NOT IN ('approved','scheduled','in_progress','partially_completed') THEN RAISE EXCEPTION 'PLAN_NOT_RELEASED'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_plan_lines pl WHERE pl.plan_id=p_plan_id AND pl.status IN ('approved','scheduled','in_progress','partially_completed')
   AND (pl.production_version_id IS NULL OR pl.width_cm IS NULL OR pl.length_cm IS NULL OR pl.height_cm IS NULL OR pl.width_cm<>trunc(pl.width_cm) OR pl.length_cm<>trunc(pl.length_cm) OR pl.height_cm<>trunc(pl.height_cm))) THEN
   RAISE EXCEPTION 'PLAN_LINE_ENGINEERING_OR_DIMENSIONS_INCOMPLETE: dimensions and approved Production Version are mandatory; no order was created';
 END IF;
 IF EXISTS(SELECT 1 FROM public.production_plan_lines pl JOIN public.production_versions pv ON pv.id=pl.production_version_id
   WHERE pl.plan_id=p_plan_id AND pl.status IN ('approved','scheduled','in_progress','partially_completed') AND pv.status<>'approved') THEN RAISE EXCEPTION 'PLAN_PRODUCTION_VERSION_NOT_APPROVED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.production_plan_lines WHERE plan_id=p_plan_id AND status IN ('approved','scheduled','in_progress','partially_completed')) THEN RAISE EXCEPTION 'PLAN_HAS_NO_RELEASED_LINES'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_order_lines pol JOIN public.production_plan_lines pl ON pl.id=pol.production_plan_line_id WHERE pl.plan_id=p_plan_id) THEN RAISE EXCEPTION 'PLAN_ALREADY_LINKED_TO_PRODUCTION_ORDER: avoid duplicate order creation'; END IF;
 LOOP v_seq:=floor(random()*900000)+100000; v_number:=format('ORD-%s-%s',to_char(current_date,'YYYY'),lpad(v_seq::text,6,'0')); EXIT WHEN NOT EXISTS(SELECT 1 FROM public.production_orders WHERE order_number=v_number); END LOOP;
 INSERT INTO public.production_orders(id,order_number,status,sales_channel,created_by) VALUES(v_order,v_number,'draft','Factory',auth.uid());
 FOR v_line IN SELECT pl.*,pv.bom_version_id,pv.routing_version_id,pv.design_version_id,pv.production_line_type,
   jsonb_build_object('production_version_id',pv.id,'version_code',pv.version_code,'bom_version_id',pv.bom_version_id,'bom_components',(SELECT coalesce(jsonb_agg(to_jsonb(bc) ORDER BY bc.sequence_no),'[]'::jsonb) FROM public.product_bom_components bc WHERE bc.bom_version_id=pv.bom_version_id),'routing_version_id',pv.routing_version_id,'routing_steps',(SELECT coalesce(jsonb_agg(to_jsonb(rs) ORDER BY rs.step_sequence),'[]'::jsonb) FROM public.manufacturing_routing_steps rs WHERE rs.routing_version_id=pv.routing_version_id),'design_version_id',pv.design_version_id,'design_layers',(SELECT coalesce(jsonb_agg(to_jsonb(dl) ORDER BY dl.display_order),'[]'::jsonb) FROM public.product_design_layers dl WHERE dl.design_version_id=pv.design_version_id),'production_line_type',pv.production_line_type) AS snapshot
   FROM public.production_plan_lines pl JOIN public.production_versions pv ON pv.id=pl.production_version_id AND pv.status='approved'
   WHERE pl.plan_id=p_plan_id AND pl.status IN ('approved','scheduled','in_progress','partially_completed') ORDER BY pl.priority,pl.line_no LOOP
   INSERT INTO public.production_order_lines(production_order_id,product_type_id,category_id,brand_id,model_id,mattress_size_id,width_cm,length_cm,height_cm,quantity,notes,production_plan_line_id,production_version_id,engineering_snapshot)
   VALUES(v_order,v_line.product_type_id,v_line.category_id,v_line.brand_id,v_line.model_id,v_line.mattress_size_id,v_line.width_cm::integer,v_line.length_cm::integer,v_line.height_cm::integer,v_line.planned_quantity,
     concat_ws(' | ','Generated from plan '||v_plan.plan_number,v_line.notes),v_line.id,v_line.production_version_id,v_line.snapshot);
   v_count:=v_count+1;
 END LOOP;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_orders',v_order,'INSERT',jsonb_build_object('order_number',v_number,'source_plan_id',p_plan_id,'line_count',v_count),auth.uid());
 RETURN v_order;
END; $$;

-- Release a draft production plan only after every line binds to an approved, model-matched Production Version.
CREATE OR REPLACE FUNCTION public.sleepee_v18_release_production_plan(p_plan_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_status text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT status INTO v_status FROM public.production_plans WHERE id=p_plan_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_FOUND'; END IF;
 IF v_status NOT IN ('draft','under_review') THEN RAISE EXCEPTION 'PLAN_NOT_RELEASABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.production_plan_lines WHERE plan_id=p_plan_id) THEN RAISE EXCEPTION 'PLAN_HAS_NO_LINES'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_plan_lines pl LEFT JOIN public.production_versions pv ON pv.id=pl.production_version_id
   WHERE pl.plan_id=p_plan_id AND (pv.id IS NULL OR pv.status<>'approved' OR pv.model_id<>pl.model_id)) THEN
   RAISE EXCEPTION 'PLAN_LINE_REQUIRES_APPROVED_MODEL_PRODUCTION_VERSION';
 END IF;
 UPDATE public.production_plan_lines SET status='approved',updated_at=now() WHERE plan_id=p_plan_id AND status='draft';
 UPDATE public.production_plans SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_plan_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_plans',p_plan_id,'UPDATE',jsonb_build_object('status','approved'),auth.uid());
END; $$;

-- Create a purchase requisition only from a calculated MRP run. One transaction.
CREATE OR REPLACE FUNCTION public.sleepee_v18_create_requisition(
  p_run_id uuid, p_requisition_number text, p_required_by date DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_id uuid; v_count integer;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  IF nullif(trim(p_requisition_number),'') IS NULL THEN RAISE EXCEPTION 'PR_NUMBER_REQUIRED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.material_plan_runs WHERE id=p_run_id AND status='calculated') THEN RAISE EXCEPTION 'MRP_RUN_NOT_CALCULATED'; END IF;
  IF EXISTS (SELECT 1 FROM public.purchase_requisitions WHERE source_mrp_run_id=p_run_id AND status NOT IN ('cancelled','rejected')) THEN RAISE EXCEPTION 'MRP_RUN_ALREADY_HAS_ACTIVE_PR'; END IF;
  INSERT INTO public.purchase_requisitions(requisition_number,status,required_by,source_mrp_run_id,reason)
  VALUES(trim(p_requisition_number),'draft',p_required_by,p_run_id,p_reason) RETURNING id INTO v_id;
  INSERT INTO public.purchase_requisition_lines(requisition_id,material_id,mrp_requirement_id,requested_quantity,base_uom,required_by,notes)
  SELECT v_id,r.material_id,r.id,r.suggested_purchase_quantity,r.base_uom,coalesce(p_required_by,r.need_by_date),r.notes
  FROM public.material_plan_requirements r
  WHERE r.run_id=p_run_id AND r.mapping_status='mapped' AND r.material_id IS NOT NULL AND r.suggested_purchase_quantity>0;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count=0 THEN RAISE EXCEPTION 'PR_HAS_NO_MAPPED_SHORTAGES'; END IF;
  UPDATE public.material_plan_requirements r SET linked_requisition_line_id=l.id
  FROM public.purchase_requisition_lines l WHERE l.requisition_id=v_id AND l.mrp_requirement_id=r.id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('purchase_requisitions',v_id,'INSERT',jsonb_build_object('source_mrp_run_id',p_run_id,'line_count',v_count),auth.uid());
  RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.sleepee_v18_submit_requisition(p_requisition_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  UPDATE public.purchase_requisitions SET status='submitted',updated_at=now()
  WHERE id=p_requisition_id AND status='draft' AND EXISTS(SELECT 1 FROM public.purchase_requisition_lines WHERE requisition_id=p_requisition_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'PR_NOT_DRAFT_OR_EMPTY'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.sleepee_v18_approve_requisition(p_requisition_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  UPDATE public.purchase_requisitions SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now()
  WHERE id=p_requisition_id AND status IN ('submitted','under_review');
  IF NOT FOUND THEN RAISE EXCEPTION 'PR_NOT_SUBMITTED'; END IF;
END; $$;

-- Create a supplier-specific PO from an approved PR; no unapproved proposal becomes an order.
CREATE OR REPLACE FUNCTION public.sleepee_v18_create_purchase_order(
 p_requisition_id uuid,p_supplier_id uuid,p_quote_id uuid,p_po_number text,p_expected_delivery date DEFAULT NULL,p_currency char(3) DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_po uuid; v_status text; v_count integer;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT status INTO v_status FROM public.purchase_requisitions WHERE id=p_requisition_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PR_NOT_FOUND'; END IF;
 IF v_status NOT IN ('approved','partially_ordered') THEN RAISE EXCEPTION 'PR_NOT_APPROVED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=p_supplier_id AND is_active AND quality_status='approved') THEN RAISE EXCEPTION 'SUPPLIER_NOT_APPROVED'; END IF;
 IF nullif(trim(p_po_number),'') IS NULL THEN RAISE EXCEPTION 'PO_NUMBER_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.purchase_supplier_quotes q WHERE q.id=p_quote_id AND q.requisition_id=p_requisition_id AND q.supplier_id=p_supplier_id AND q.status IN ('submitted','selected') AND (q.valid_until IS NULL OR q.valid_until>=current_date)) THEN RAISE EXCEPTION 'SELECTED_SUPPLIER_QUOTE_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.purchase_requisition_lines rl WHERE rl.requisition_id=p_requisition_id AND rl.requested_quantity>coalesce((SELECT sum(pol.ordered_quantity) FROM public.purchase_order_lines pol WHERE pol.requisition_line_id=rl.id),0) AND NOT EXISTS(SELECT 1 FROM public.purchase_supplier_quote_lines ql WHERE ql.quote_id=p_quote_id AND ql.requisition_line_id=rl.id)) THEN RAISE EXCEPTION 'QUOTE_MISSING_REQUISITION_LINES'; END IF;
 SELECT currency_code INTO p_currency FROM public.purchase_supplier_quotes WHERE id=p_quote_id;
 INSERT INTO public.purchase_orders(purchase_order_number,supplier_id,status,expected_delivery_date,currency_code)
 VALUES(trim(p_po_number),p_supplier_id,'draft',p_expected_delivery,p_currency) RETURNING id INTO v_po;
 INSERT INTO public.purchase_order_lines(purchase_order_id,requisition_line_id,material_id,ordered_quantity,order_uom,expected_delivery_date,unit_price,currency_code)
 SELECT v_po,l.id,l.material_id,least(l.requested_quantity-coalesce(prior.ordered_qty,0),ql.quoted_quantity),l.base_uom,p_expected_delivery,ql.unit_price,p_currency
 FROM public.purchase_requisition_lines l
 JOIN public.purchase_supplier_quote_lines ql ON ql.requisition_line_id=l.id AND ql.quote_id=p_quote_id
 LEFT JOIN (SELECT requisition_line_id,sum(ordered_quantity) ordered_qty FROM public.purchase_order_lines WHERE requisition_line_id IN (SELECT id FROM public.purchase_requisition_lines WHERE requisition_id=p_requisition_id) GROUP BY requisition_line_id) prior ON prior.requisition_line_id=l.id
 WHERE l.requisition_id=p_requisition_id AND l.requested_quantity>coalesce(prior.ordered_qty,0) AND ql.quoted_quantity>0;
 GET DIAGNOSTICS v_count=ROW_COUNT;
 IF v_count=0 THEN RAISE EXCEPTION 'PR_HAS_NO_LINES'; END IF;
 UPDATE public.purchase_supplier_quotes SET status='selected' WHERE id=p_quote_id;
 UPDATE public.purchase_requisitions SET status=CASE WHEN NOT EXISTS(SELECT 1 FROM public.purchase_requisition_lines rl LEFT JOIN (SELECT requisition_line_id,sum(ordered_quantity) q FROM public.purchase_order_lines WHERE requisition_line_id IN (SELECT id FROM public.purchase_requisition_lines WHERE requisition_id=p_requisition_id) GROUP BY requisition_line_id) x ON x.requisition_line_id=rl.id WHERE rl.requisition_id=p_requisition_id AND coalesce(x.q,0)<rl.requested_quantity) THEN 'ordered' ELSE 'partially_ordered' END,updated_at=now() WHERE id=p_requisition_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('purchase_orders',v_po,'INSERT',jsonb_build_object('requisition_id',p_requisition_id,'supplier_id',p_supplier_id,'line_count',v_count),auth.uid());
 RETURN v_po;
END; $$;

CREATE OR REPLACE FUNCTION public.sleepee_v18_approve_purchase_order(p_po_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 UPDATE public.purchase_orders SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now()
 WHERE id=p_po_id AND status='draft' AND EXISTS(SELECT 1 FROM public.purchase_order_lines WHERE purchase_order_id=p_po_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'PO_NOT_DRAFT_OR_EMPTY'; END IF;
END; $$;

-- Supplier quotations are retained for comparison; they do not create a PO.
CREATE TABLE public.purchase_supplier_quotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requisition_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE RESTRICT,
 supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
 quote_reference text NOT NULL,
 currency_code char(3) NOT NULL,
 valid_until date,
 lead_time_days integer CHECK (lead_time_days IS NULL OR lead_time_days>=0),
 status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','selected','rejected','expired')),
 notes text,
 submitted_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT supplier_quote_ref_unique UNIQUE(supplier_id,quote_reference)
);
CREATE TABLE public.purchase_supplier_quote_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 quote_id uuid NOT NULL REFERENCES public.purchase_supplier_quotes(id) ON DELETE RESTRICT,
 requisition_line_id uuid NOT NULL REFERENCES public.purchase_requisition_lines(id) ON DELETE RESTRICT,
 quoted_quantity numeric(16,5) NOT NULL CHECK (quoted_quantity>0),
 unit_price numeric(16,5) NOT NULL CHECK (unit_price>=0),
 currency_code char(3) NOT NULL,
 notes text,
 CONSTRAINT supplier_quote_line_unique UNIQUE(quote_id,requisition_line_id)
);
ALTER TABLE public.purchase_supplier_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_supplier_quote_lines ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.purchase_supplier_quotes,public.purchase_supplier_quote_lines TO authenticated;
CREATE POLICY sleepee_v18_purchase_supplier_quotes_manage ON public.purchase_supplier_quotes FOR ALL TO authenticated
 USING(public.get_current_user_role() IN ('Administrator','Production Manager')) WITH CHECK(public.get_current_user_role() IN ('Administrator','Production Manager'));
CREATE POLICY sleepee_v18_purchase_supplier_quote_lines_manage ON public.purchase_supplier_quote_lines FOR ALL TO authenticated
 USING(public.get_current_user_role() IN ('Administrator','Production Manager')) WITH CHECK(public.get_current_user_role() IN ('Administrator','Production Manager'));

CREATE OR REPLACE FUNCTION public.sleepee_v18_submit_supplier_quote(
 p_requisition_id uuid,p_supplier_id uuid,p_quote_reference text,p_currency char(3),p_valid_until date,p_lead_time_days integer,p_lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_quote uuid; v_line jsonb; v_pr_status text; v_rl uuid; v_qty numeric; v_price numeric; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT status INTO v_pr_status FROM public.purchase_requisitions WHERE id=p_requisition_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PR_NOT_FOUND'; END IF;
 IF v_pr_status NOT IN ('approved','partially_ordered','ordered') THEN RAISE EXCEPTION 'QUOTE_PR_NOT_APPROVED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=p_supplier_id AND is_active AND quality_status='approved') THEN RAISE EXCEPTION 'QUOTE_SUPPLIER_NOT_APPROVED'; END IF;
 IF nullif(trim(p_quote_reference),'') IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)=0 THEN RAISE EXCEPTION 'QUOTE_REFERENCE_OR_LINES_REQUIRED'; END IF;
 INSERT INTO public.purchase_supplier_quotes(requisition_id,supplier_id,quote_reference,currency_code,valid_until,lead_time_days,status)
 VALUES(p_requisition_id,p_supplier_id,trim(p_quote_reference),p_currency,p_valid_until,p_lead_time_days,'submitted') RETURNING id INTO v_quote;
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   v_rl:=(v_line->>'requisition_line_id')::uuid; v_qty:=(v_line->>'quoted_quantity')::numeric; v_price:=(v_line->>'unit_price')::numeric;
   IF NOT EXISTS(SELECT 1 FROM public.purchase_requisition_lines rl WHERE rl.id=v_rl AND rl.requisition_id=p_requisition_id AND rl.requested_quantity-coalesce((SELECT sum(pol.ordered_quantity) FROM public.purchase_order_lines pol WHERE pol.requisition_line_id=rl.id),0)>=v_qty) OR v_qty<=0 OR v_price<0 THEN RAISE EXCEPTION 'QUOTE_LINE_INVALID_OR_EXCEEDS_REMAINING_PR_QUANTITY'; END IF;
   INSERT INTO public.purchase_supplier_quote_lines(quote_id,requisition_line_id,quoted_quantity,unit_price,currency_code,notes)
   VALUES(v_quote,v_rl,v_qty,v_price,p_currency,nullif(v_line->>'notes',''));
   v_count:=v_count+1;
 END LOOP;
 IF v_count=0 THEN RAISE EXCEPTION 'QUOTE_HAS_NO_LINES'; END IF;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('purchase_supplier_quotes',v_quote,'INSERT',jsonb_build_object('requisition_id',p_requisition_id,'supplier_id',p_supplier_id,'line_count',v_count),auth.uid());
 RETURN v_quote;
END; $$;

-- Create a GRN header and its lines atomically from one approved/open PO.
CREATE OR REPLACE FUNCTION public.sleepee_v18_create_goods_receipt(
 p_po_id uuid,p_warehouse_id uuid,p_receipt_number text,p_lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_id uuid; v_status text; v_line jsonb; v_po_line uuid; v_material uuid; v_qty numeric; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT status INTO v_status FROM public.purchase_orders WHERE id=p_po_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PO_NOT_FOUND'; END IF;
 IF v_status NOT IN ('approved','sent','partially_received') THEN RAISE EXCEPTION 'PO_NOT_OPEN_FOR_RECEIPT'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active) THEN RAISE EXCEPTION 'WAREHOUSE_NOT_ACTIVE'; END IF;
 IF nullif(trim(p_receipt_number),'') IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)=0 THEN RAISE EXCEPTION 'GRN_HEADER_OR_LINES_REQUIRED'; END IF;
 INSERT INTO public.goods_receipts(receipt_number,purchase_order_id,warehouse_id,status) VALUES(trim(p_receipt_number),p_po_id,p_warehouse_id,'draft') RETURNING id INTO v_id;
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   v_po_line:=(v_line->>'purchase_order_line_id')::uuid; v_qty:=(v_line->>'received_quantity')::numeric;
   SELECT material_id INTO v_material FROM public.purchase_order_lines WHERE id=v_po_line AND purchase_order_id=p_po_id;
   IF NOT FOUND OR v_qty<=0 THEN RAISE EXCEPTION 'GRN_PO_LINE_OR_QUANTITY_INVALID'; END IF;
   INSERT INTO public.goods_receipt_lines(receipt_id,purchase_order_line_id,material_id,location_id,received_quantity,base_uom)
   SELECT v_id,pol.id,pol.material_id,nullif(v_line->>'location_id','')::uuid,v_qty,pol.order_uom
   FROM public.purchase_order_lines pol WHERE pol.id=v_po_line;
   v_count:=v_count+1;
 END LOOP;
 IF v_count=0 THEN RAISE EXCEPTION 'GRN_HAS_NO_LINES'; END IF;
 RETURN v_id;
END; $$;

-- Quality inspection is explicit; posting to inventory remains a separate atomic RPC (006).
CREATE OR REPLACE FUNCTION public.sleepee_v18_inspect_goods_receipt(p_receipt_id uuid,p_inspections jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_line jsonb; v_id uuid; v_received numeric; v_accepted numeric; v_rejected numeric; v_material uuid; v_receipt_number text; v_supplier uuid; v_lot_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 PERFORM 1 FROM public.goods_receipts WHERE id=p_receipt_id AND status='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRN_NOT_DRAFT'; END IF;
 IF p_inspections IS NULL OR jsonb_typeof(p_inspections)<>'array' OR jsonb_array_length(p_inspections)=0 THEN RAISE EXCEPTION 'GRN_INSPECTION_LINES_REQUIRED'; END IF;
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_inspections) LOOP
   v_id := (v_line->>'line_id')::uuid;
   v_accepted := (v_line->>'accepted_quantity')::numeric;
   v_rejected := (v_line->>'rejected_quantity')::numeric;
   SELECT received_quantity,material_id INTO v_received,v_material FROM public.goods_receipt_lines WHERE id=v_id AND receipt_id=p_receipt_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'GRN_LINE_NOT_FOUND'; END IF;
   IF v_accepted<0 OR v_rejected<0 OR v_accepted+v_rejected<>v_received THEN RAISE EXCEPTION 'GRN_INSPECTION_QUANTITY_MISMATCH'; END IF;
   v_lot_id:=NULL;
   IF v_accepted>0 THEN
     INSERT INTO public.inventory_lots(material_id,lot_number,supplier_id,received_at,quality_status,source_reference,notes)
     VALUES(v_material,v_receipt_number||'-'||substr(v_id::text,1,8),v_supplier,now(),'accepted','goods_receipt:'||p_receipt_id::text,'Created from explicit GRN quality acceptance')
     RETURNING id INTO v_lot_id;
   END IF;
   UPDATE public.goods_receipt_lines SET accepted_quantity=v_accepted,rejected_quantity=v_rejected,lot_id=v_lot_id,quality_notes=nullif(v_line->>'quality_notes','') WHERE id=v_id;
 END LOOP;
 IF (SELECT count(*) FROM public.goods_receipt_lines WHERE receipt_id=p_receipt_id) <> jsonb_array_length(p_inspections) OR (SELECT count(DISTINCT value->>'line_id') FROM jsonb_array_elements(p_inspections)) <> jsonb_array_length(p_inspections) THEN RAISE EXCEPTION 'GRN_INSPECTION_MUST_COVER_EACH_LINE_EXACTLY_ONCE'; END IF;
 UPDATE public.goods_receipts SET status='under_inspection',quality_checked_by=auth.uid(),quality_checked_at=now() WHERE id=p_receipt_id;
END; $$;

-- Promote a reviewed/calculated scenario into a Draft production plan only.
CREATE OR REPLACE FUNCTION public.sleepee_v18_promote_scenario_to_plan(p_scenario_id uuid,p_plan_number text,p_plan_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_scenario record; v_plan uuid; v_line record; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_scenario FROM public.planning_scenarios WHERE id=p_scenario_id FOR UPDATE;
 IF NOT FOUND OR v_scenario.status NOT IN ('calculated','under_review') THEN RAISE EXCEPTION 'SCENARIO_NOT_READY_FOR_PLAN'; END IF;
 IF v_scenario.promoted_plan_id IS NOT NULL THEN RAISE EXCEPTION 'SCENARIO_ALREADY_PROMOTED'; END IF;
 IF nullif(trim(p_plan_number),'') IS NULL OR nullif(trim(p_plan_name),'') IS NULL THEN RAISE EXCEPTION 'PLAN_NUMBER_AND_NAME_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.planning_scenario_lines WHERE scenario_id=p_scenario_id) THEN RAISE EXCEPTION 'SCENARIO_HAS_NO_LINES'; END IF;
 INSERT INTO public.production_plans(plan_number,plan_name,status,horizon_start,horizon_end,planning_mode,source_scenario_id,notes)
 VALUES(trim(p_plan_number),trim(p_plan_name),'draft',v_scenario.horizon_start,v_scenario.horizon_end,v_scenario.planning_mode,p_scenario_id,'Created from Planning Lab scenario '||v_scenario.scenario_code)
 RETURNING id INTO v_plan;
 FOR v_line IN SELECT sl.*,m.brand_id,m.category_id FROM public.planning_scenario_lines sl JOIN public.models m ON m.id=sl.model_id
   WHERE sl.scenario_id=p_scenario_id ORDER BY sl.priority,sl.line_no LOOP
   IF v_line.product_type_id IS NULL THEN RAISE EXCEPTION 'SCENARIO_PRODUCT_TYPE_REQUIRED: add a product type before promoting this scenario'; END IF;
   IF v_line.production_version_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.model_id=v_line.model_id AND pv.status='approved') THEN
     RAISE EXCEPTION 'SCENARIO_PRODUCTION_VERSION_REQUIRED: approved model-specific Production Version required';
   END IF;
   INSERT INTO public.production_plan_lines(plan_id,line_no,product_type_id,category_id,brand_id,model_id,mattress_size_id,production_version_id,planned_quantity,priority,planned_start,planned_finish,status,source_type,source_reference,notes)
   VALUES(v_plan,v_line.line_no,v_line.product_type_id,v_line.category_id,v_line.brand_id,v_line.model_id,v_line.mattress_size_id,v_line.production_version_id,v_line.planned_quantity,v_line.priority,v_scenario.horizon_start,v_line.due_date,'draft','simulator',v_scenario.scenario_code,v_line.notes);
   v_count:=v_count+1;
 END LOOP;
 UPDATE public.planning_scenarios SET status='approved_for_plan',promoted_plan_id=v_plan,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() WHERE id=p_scenario_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_plans',v_plan,'INSERT',jsonb_build_object('source_scenario_id',p_scenario_id,'line_count',v_count,'status','draft'),auth.uid());
 RETURN v_plan;
END; $$;

-- Finite-capacity scenario calculation. Any missing routing time, machine assignment,
-- rate, or shift calendar is returned as a blocker; no synthetic capacity is assumed.
CREATE OR REPLACE FUNCTION public.sleepee_v18_run_capacity_simulation(p_scenario_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_line record; v_step record; v_machine uuid; v_rate record; v_required numeric; v_available numeric;
        v_blockers jsonb:='[]'::jsonb; v_results jsonb:='[]'::jsonb; v_total integer:=0; v_rate_basis text;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 PERFORM 1 FROM public.planning_scenarios WHERE id=p_scenario_id AND status IN ('draft','calculated','under_review') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SCENARIO_NOT_EDITABLE'; END IF;
 DELETE FROM public.planning_scenario_machine_loads WHERE scenario_id=p_scenario_id;
 FOR v_line IN SELECT sl.*,pv.routing_version_id FROM public.planning_scenario_lines sl
   LEFT JOIN public.production_versions pv ON pv.id=sl.production_version_id
   WHERE sl.scenario_id=p_scenario_id ORDER BY sl.priority,sl.line_no LOOP
   IF v_line.production_version_id IS NULL OR v_line.routing_version_id IS NULL THEN
     v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('line_no',v_line.line_no,'reason','approved_production_version_missing')); CONTINUE;
   END IF;
   FOR v_step IN SELECT rs.*,rv.source_output_quantity,coalesce(rs.machine_id,rmo.machine_id) AS candidate_machine_id
     FROM public.manufacturing_routing_steps rs JOIN public.manufacturing_routing_versions rv ON rv.id=rs.routing_version_id
     LEFT JOIN LATERAL (SELECT machine_id FROM public.routing_step_machine_options WHERE routing_step_id=rs.id ORDER BY is_preferred DESC,priority LIMIT 1) rmo ON true
     WHERE rs.routing_version_id=v_line.routing_version_id AND NOT rs.is_optional ORDER BY rs.step_sequence LOOP
     v_machine:=v_step.candidate_machine_id;
     IF v_machine IS NULL OR coalesce(v_step.measured_minutes,v_step.estimated_minutes) IS NULL OR coalesce(v_step.source_output_quantity,0)<=0 THEN
       v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('line_no',v_line.line_no,'step',v_step.step_sequence,'reason','routing_machine_time_or_source_output_quantity_missing')); CONTINUE;
     END IF;
     SELECT * INTO v_rate FROM public.machine_capacity_rates r WHERE r.machine_id=v_machine
       AND (r.operation_code IS NULL OR r.operation_code=v_step.operation_code)
       AND r.effective_from<=current_date AND (r.effective_to IS NULL OR r.effective_to>=current_date)
       ORDER BY (r.operation_code IS NOT NULL) DESC,r.effective_from DESC LIMIT 1;
     IF NOT FOUND THEN
       v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('line_no',v_line.line_no,'step',v_step.step_sequence,'machine_id',v_machine,'reason','effective_capacity_rate_missing')); CONTINUE;
     END IF;
     IF v_rate.output_per_hour IS NOT NULL THEN
       v_required:=(v_line.planned_quantity/v_rate.output_per_hour)*60/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes; v_rate_basis:='output_per_hour';
     ELSIF v_rate.cycle_minutes IS NOT NULL AND v_rate.output_per_cycle IS NOT NULL THEN
       v_required:=ceil(v_line.planned_quantity/v_rate.output_per_cycle)*v_rate.cycle_minutes/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes; v_rate_basis:='cycle_minutes';
     ELSE
       v_required:=(coalesce(v_step.measured_minutes,v_step.estimated_minutes)/v_step.source_output_quantity)*v_line.planned_quantity/nullif(v_rate.efficiency_factor,0)+v_rate.setup_minutes; v_rate_basis:='routing_source_time';
     END IF;
     -- Sum only scheduled weekdays inside the scenario horizon; subtract overlapping downtime.
     SELECT coalesce(sum(greatest(extract(epoch FROM ((d.day::date+s.shift_end)-(d.day::date+s.shift_start)))/60-s.break_minutes-coalesce(down.down_minutes,0),0)),0) INTO v_available
     FROM public.machine_calendar_shifts s
     JOIN public.planning_scenarios sc ON sc.id=p_scenario_id
     JOIN LATERAL generate_series(sc.horizon_start,sc.horizon_end,interval '1 day') d(day) ON extract(dow FROM d.day)::integer=s.weekday
     LEFT JOIN LATERAL (
       SELECT sum(greatest(extract(epoch FROM (least(dw.ends_at,d.day::date+s.shift_end)-greatest(dw.starts_at,d.day::date+s.shift_start)))/60,0)) AS down_minutes
       FROM public.machine_downtime_windows dw
       WHERE dw.machine_id=v_machine AND dw.status IN ('scheduled','in_progress')
         AND dw.starts_at<d.day::date+s.shift_end AND dw.ends_at>d.day::date+s.shift_start
     ) down ON true
     WHERE s.machine_id=v_machine AND s.is_active AND s.effective_from<=d.day::date
       AND (s.effective_to IS NULL OR s.effective_to>=d.day::date);
     IF v_available<=0 THEN v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('machine_id',v_machine,'reason','shift_calendar_missing_or_fully_blocked')); CONTINUE; END IF;
     INSERT INTO public.planning_scenario_machine_loads(scenario_id,machine_id,operation_code,required_minutes,available_minutes,utilization_percent,bottleneck_flag,result_details)
     VALUES(p_scenario_id,v_machine,v_step.operation_code,v_required,v_available,round(v_required/nullif(v_available,0)*100,3),v_required>v_available,
       jsonb_build_object('line_no',v_line.line_no,'step_sequence',v_step.step_sequence,'quantity',v_line.planned_quantity,'capacity_rate_id',v_rate.id,'capacity_rate_basis',v_rate_basis,'routing_source_output_quantity',v_step.source_output_quantity));
     v_results:=v_results||jsonb_build_array(jsonb_build_object('line_no',v_line.line_no,'machine_id',v_machine,'operation_code',v_step.operation_code,'required_minutes',v_required,'available_minutes',v_available,'utilization_percent',round(v_required/nullif(v_available,0)*100,3),'capacity_rate_basis',v_rate_basis));
     v_total:=v_total+1;
   END LOOP;
 END LOOP;
 UPDATE public.planning_scenarios SET status='calculated',engine_version='v1.8.2-capacity',input_snapshot=jsonb_build_object('line_count',(SELECT count(*) FROM public.planning_scenario_lines WHERE scenario_id=p_scenario_id)),
   result_snapshot=jsonb_build_object('load_rows',v_total,'blockers',v_blockers,'loads',v_results),updated_at=now() WHERE id=p_scenario_id;
 RETURN jsonb_build_object('scenario_id',p_scenario_id,'load_rows',v_total,'blockers',v_blockers,'loads',v_results);
END; $$;

REVOKE ALL ON FUNCTION public.sleepee_v18_create_order_from_plan(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_release_production_plan(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_create_requisition(uuid,text,date,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_submit_requisition(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_approve_requisition(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_create_purchase_order(uuid,uuid,uuid,text,date,char) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_approve_purchase_order(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_submit_supplier_quote(uuid,uuid,text,character,date,integer,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_create_goods_receipt(uuid,uuid,text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_inspect_goods_receipt(uuid,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_run_capacity_simulation(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_promote_scenario_to_plan(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_create_order_from_plan(uuid),public.sleepee_v18_release_production_plan(uuid),public.sleepee_v18_create_requisition(uuid,text,date,text),public.sleepee_v18_submit_requisition(uuid),public.sleepee_v18_approve_requisition(uuid),public.sleepee_v18_create_purchase_order(uuid,uuid,uuid,text,date,char),public.sleepee_v18_approve_purchase_order(uuid),public.sleepee_v18_submit_supplier_quote(uuid,uuid,text,character,date,integer,jsonb),public.sleepee_v18_create_goods_receipt(uuid,uuid,text,jsonb),public.sleepee_v18_inspect_goods_receipt(uuid,jsonb),public.sleepee_v18_run_capacity_simulation(uuid),public.sleepee_v18_promote_scenario_to_plan(uuid,text,text) TO authenticated;
COMMIT;
