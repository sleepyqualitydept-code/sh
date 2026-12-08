-- ============================================================================
-- SLEEPEE v1.8.1 — OPERATIONAL RPC ENGINES
-- Depends on the reviewed v1.8 foundation migration 005.
-- REVIEW_ONLY: do not run until preflight, staging tests and owner approval.
-- All multi-row posting is transactional. No source/master data is fabricated.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.material_plan_runs') IS NULL
     OR to_regclass('public.goods_receipts') IS NULL
     OR to_regclass('public.inventory_transactions') IS NULL
     OR to_regclass('public.production_plan_lines') IS NULL
     OR to_regclass('public.production_versions') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_006_PREFLIGHT_FAILED: migration 005 operational objects are missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V18_006_PREFLIGHT_FAILED: role helper is missing';
  END IF;
END $$;

-- Return gross/net requirements from released plan lines and approved BOMs.
-- Components without material_id are retained as unmapped warnings, never guessed.
CREATE OR REPLACE FUNCTION public.sleepee_v18_run_mrp(
  p_plan_id uuid,
  p_run_number text,
  p_as_of_date date DEFAULT current_date
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_run_id uuid;
  v_plan_status text;
  v_snapshot jsonb;
  v_warnings jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN: planning manager permission required';
  END IF;
  IF nullif(trim(p_run_number),'') IS NULL THEN RAISE EXCEPTION 'MRP_RUN_NUMBER_REQUIRED'; END IF;
  SELECT status INTO v_plan_status FROM public.production_plans WHERE id=p_plan_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MRP_PLAN_NOT_FOUND'; END IF;
  IF v_plan_status NOT IN ('approved','scheduled','in_progress','partially_completed') THEN
    RAISE EXCEPTION 'MRP_PLAN_NOT_RELEASED: approve the production plan before material calculation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.production_plan_lines pl WHERE pl.plan_id=p_plan_id
      AND pl.status IN ('approved','scheduled','in_progress','partially_completed')
      AND pl.production_version_id IS NULL) THEN
    RAISE EXCEPTION 'MRP_PRODUCTION_VERSION_REQUIRED: every released plan line needs an approved Production Version';
  END IF;
  IF EXISTS (SELECT 1 FROM public.production_plan_lines pl
      JOIN public.production_versions pv ON pv.id=pl.production_version_id
      WHERE pl.plan_id=p_plan_id AND pl.status IN ('approved','scheduled','in_progress','partially_completed')
      AND pv.status<>'approved') THEN
    RAISE EXCEPTION 'MRP_PRODUCTION_VERSION_NOT_APPROVED';
  END IF;

  INSERT INTO public.material_plan_runs(run_number,plan_id,as_of_date,horizon_start,horizon_end,status,created_by)
  SELECT p_run_number,p_plan_id,p_as_of_date,horizon_start,horizon_end,'draft',auth.uid()
  FROM public.production_plans WHERE id=p_plan_id
  RETURNING id INTO v_run_id;

  INSERT INTO public.material_plan_requirements(
    run_id,material_id,source_component_code,source_component_name,need_by_date,
    gross_requirement,on_hand_quantity,reserved_quantity,expected_receipts,net_requirement,
    suggested_purchase_quantity,base_uom,mapping_status,requirement_snapshot,notes
  )
  WITH demand AS (
    SELECT c.material_id, c.component_code, c.component_name_ar,
           c.unit_of_measure AS base_uom,
           min(coalesce(pl.planned_finish, p.horizon_end)) AS need_by_date,
           sum(c.quantity * pl.planned_quantity * (1 + coalesce(c.scrap_percent,0)/100.0)) AS gross_requirement,
           jsonb_agg(jsonb_build_object('plan_line_id',pl.id,'model_id',pl.model_id,'bom_version_id',pv.bom_version_id,
             'planned_quantity',pl.planned_quantity,'component_id',c.id,'component_quantity',c.quantity,
             'scrap_percent',coalesce(c.scrap_percent,0),'source_reference',c.source_reference)) AS source_rows
    FROM public.production_plan_lines pl
    JOIN public.production_plans p ON p.id=pl.plan_id
    JOIN public.production_versions pv ON pv.id=pl.production_version_id AND pv.status='approved'
    JOIN public.product_bom_versions bv ON bv.id=pv.bom_version_id AND bv.status='approved'
    JOIN public.product_bom_components c ON c.bom_version_id=bv.id AND c.is_required=true
    WHERE pl.plan_id=p_plan_id AND pl.status IN ('approved','scheduled','in_progress','partially_completed')
    GROUP BY c.material_id,c.component_code,c.component_name_ar,c.unit_of_measure
  ), stock AS (
    SELECT material_id, sum(on_hand_quantity) on_hand, sum(reserved_quantity) reserved
    FROM public.vw_inventory_position GROUP BY material_id
  ), supply AS (
    SELECT material_id, sum(open_quantity) expected
    FROM public.vw_purchase_open_supply
    WHERE expected_delivery_date IS NULL OR expected_delivery_date >= p_as_of_date
    GROUP BY material_id
  )
  SELECT v_run_id,d.material_id,d.component_code,d.component_name_ar,d.need_by_date,
         d.gross_requirement,
         CASE WHEN d.material_id IS NULL THEN 0 ELSE coalesce(s.on_hand,0) END,
         CASE WHEN d.material_id IS NULL THEN 0 ELSE coalesce(s.reserved,0) END,
         CASE WHEN d.material_id IS NULL THEN 0 ELSE coalesce(po.expected,0) END,
         CASE WHEN d.material_id IS NULL THEN d.gross_requirement ELSE
           greatest(d.gross_requirement - greatest(coalesce(s.on_hand,0)-coalesce(s.reserved,0),0) - coalesce(po.expected,0),0) END,
         CASE WHEN d.material_id IS NULL THEN 0 ELSE
           greatest(d.gross_requirement - greatest(coalesce(s.on_hand,0)-coalesce(s.reserved,0),0) - coalesce(po.expected,0),0) END,
         d.base_uom,
         CASE WHEN d.material_id IS NULL THEN 'unmapped_material' ELSE 'mapped' END,
         jsonb_build_object('source_rows',d.source_rows,'calculation','gross - max(on_hand - reserved,0) - expected_receipts'),
         CASE WHEN d.material_id IS NULL THEN 'Component requires approved mapping to Raw Material Master.' ELSE NULL END
  FROM demand d
  LEFT JOIN stock s ON s.material_id=d.material_id
  LEFT JOIN supply po ON po.material_id=d.material_id;

  SELECT jsonb_agg(jsonb_build_object('type','unmapped_material','component_code',source_component_code,
           'component_name',source_component_name,'requirement_id',id))
    INTO v_warnings FROM public.material_plan_requirements
   WHERE run_id=v_run_id AND mapping_status<>'mapped';
  v_warnings := coalesce(v_warnings,'[]'::jsonb);
  SELECT jsonb_build_object('plan_id',p.id,'plan_number',p.plan_number,'as_of_date',p_as_of_date,
    'line_count',(SELECT count(*) FROM public.production_plan_lines WHERE plan_id=p.id),
    'requirement_count',(SELECT count(*) FROM public.material_plan_requirements WHERE run_id=v_run_id),
    'unmapped_count',(SELECT count(*) FROM public.material_plan_requirements WHERE run_id=v_run_id AND mapping_status<>'mapped'))
    INTO v_snapshot FROM public.production_plans p WHERE p.id=p_plan_id;
  UPDATE public.material_plan_runs SET status='calculated',calculated_at=now(),warnings=v_warnings,input_snapshot=v_snapshot WHERE id=v_run_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('material_plan_runs',v_run_id,'INSERT',jsonb_build_object('plan_id',p_plan_id,'run_number',p_run_number,'warnings',v_warnings),auth.uid());
  RETURN v_run_id;
END;
$$;

-- Atomic GRN posting: accepted quantities enter inventory; rejected quantities
-- update PO rejection totals only. A posted receipt cannot be posted twice.
CREATE OR REPLACE FUNCTION public.sleepee_v18_post_goods_receipt(p_receipt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_receipt public.goods_receipts%ROWTYPE;
  v_line record;
  v_po_status text;
  v_posted integer := 0;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN: warehouse posting permission required';
  END IF;
  SELECT * INTO v_receipt FROM public.goods_receipts WHERE id=p_receipt_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GRN_NOT_FOUND'; END IF;
  IF v_receipt.status='posted' THEN RAISE EXCEPTION 'GRN_ALREADY_POSTED'; END IF;
  IF v_receipt.status NOT IN ('under_inspection') THEN RAISE EXCEPTION 'GRN_NOT_INSPECTED'; END IF;
  SELECT status INTO v_po_status FROM public.purchase_orders WHERE id=v_receipt.purchase_order_id FOR UPDATE;
  IF v_po_status NOT IN ('approved','sent','partially_received') THEN RAISE EXCEPTION 'PO_NOT_OPEN_FOR_RECEIPT'; END IF;

  FOR v_line IN
    SELECT grl.id AS receipt_line_id, grl.material_id, grl.location_id, grl.lot_id,
           grl.received_quantity AS line_received_quantity, grl.accepted_quantity, grl.rejected_quantity,
           pol.purchase_order_id, pol.material_id AS po_material_id, pol.ordered_quantity,
           pol.received_quantity AS prior_received_quantity, pol.rejected_quantity AS prior_rejected_quantity,
           rm.base_uom, il.quality_status, il.material_id AS lot_material_id, wl.warehouse_id AS location_warehouse_id
    FROM public.goods_receipt_lines grl
    JOIN public.purchase_order_lines pol ON pol.id=grl.purchase_order_line_id
    JOIN public.raw_materials rm ON rm.id=grl.material_id
    LEFT JOIN public.inventory_lots il ON il.id=grl.lot_id
    LEFT JOIN public.warehouse_locations wl ON wl.id=grl.location_id
    WHERE grl.receipt_id=p_receipt_id
    FOR UPDATE OF pol, grl
  LOOP
    IF v_line.purchase_order_id <> v_receipt.purchase_order_id OR v_line.material_id <> v_line.po_material_id THEN
      RAISE EXCEPTION 'GRN_LINE_PO_MISMATCH: receipt line material/order does not match purchase order';
    END IF;
    IF v_line.accepted_quantity + v_line.rejected_quantity <> v_line.line_received_quantity THEN
      RAISE EXCEPTION 'GRN_QUALITY_DISPOSITION_MUST_EQUAL_RECEIVED: accepted plus rejected must equal received quantity';
    END IF;
    IF v_line.line_received_quantity > v_line.ordered_quantity-v_line.prior_received_quantity-v_line.prior_rejected_quantity THEN
      RAISE EXCEPTION 'GRN_QUANTITY_EXCEEDS_PO_REMAINDER';
    END IF;
    IF v_line.location_id IS NOT NULL AND v_line.location_warehouse_id IS DISTINCT FROM v_receipt.warehouse_id THEN
      RAISE EXCEPTION 'GRN_LOCATION_WAREHOUSE_MISMATCH';
    END IF;
    IF v_line.accepted_quantity > 0 THEN
      IF v_line.lot_id IS NULL OR v_line.quality_status IS DISTINCT FROM 'accepted' OR v_line.lot_material_id IS DISTINCT FROM v_line.material_id THEN
        RAISE EXCEPTION 'GRN_ACCEPTED_STOCK_REQUIRES_ACCEPTED_LOT';
      END IF;
      INSERT INTO public.inventory_transactions(material_id,warehouse_id,location_id,lot_id,transaction_type,
        quantity_delta,base_uom,source_document_type,source_document_id,notes,created_by)
      VALUES(v_line.material_id,v_receipt.warehouse_id,v_line.location_id,v_line.lot_id,'receipt',
        v_line.accepted_quantity,v_line.base_uom,'goods_receipt',p_receipt_id,
        'Posted from inspected goods receipt '||v_receipt.receipt_number,auth.uid());
    END IF;
    UPDATE public.purchase_order_lines SET
      received_quantity=received_quantity+v_line.accepted_quantity,
      rejected_quantity=rejected_quantity+v_line.rejected_quantity
    WHERE id=v_line.purchase_order_line_id;
    v_posted := v_posted + 1;
  END LOOP;
  IF v_posted=0 THEN RAISE EXCEPTION 'GRN_HAS_NO_LINES'; END IF;
  UPDATE public.goods_receipts SET status='posted',quality_checked_by=auth.uid(),quality_checked_at=now() WHERE id=p_receipt_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('goods_receipts',p_receipt_id,'UPDATE',jsonb_build_object('status','posted','posted_lines',v_posted),auth.uid());
  UPDATE public.purchase_orders po SET status=CASE
    WHEN NOT EXISTS (SELECT 1 FROM public.purchase_order_lines l WHERE l.purchase_order_id=po.id AND l.received_quantity+l.rejected_quantity<l.ordered_quantity) THEN 'received'
    WHEN EXISTS (SELECT 1 FROM public.purchase_order_lines l WHERE l.purchase_order_id=po.id AND l.received_quantity>0) THEN 'partially_received'
    ELSE po.status END, updated_at=now()
  WHERE po.id=v_receipt.purchase_order_id;
  RETURN jsonb_build_object('receipt_id',p_receipt_id,'posted_lines',v_posted,'status','posted');
END;
$$;

-- Reservation release is explicit and auditable; never edits ledger history.
CREATE OR REPLACE FUNCTION public.sleepee_v18_release_inventory_reservation(
  p_reservation_id uuid, p_quantity numeric, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_row public.inventory_reservations%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN: reservation management permission required';
  END IF;
  IF p_quantity IS NULL OR p_quantity<=0 OR nullif(trim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'RESERVATION_RELEASE_INPUT_INVALID'; END IF;
  SELECT * INTO v_row FROM public.inventory_reservations WHERE id=p_reservation_id FOR UPDATE;
  IF NOT FOUND OR v_row.status NOT IN ('reserved','partially_issued') THEN RAISE EXCEPTION 'RESERVATION_NOT_OPEN'; END IF;
  IF p_quantity > v_row.quantity_reserved-v_row.quantity_issued-v_row.quantity_released THEN RAISE EXCEPTION 'RESERVATION_RELEASE_EXCEEDS_BALANCE'; END IF;
  UPDATE public.inventory_reservations SET quantity_released=quantity_released+p_quantity,
    status=CASE WHEN quantity_issued+quantity_released+p_quantity=quantity_reserved THEN 'released' ELSE 'reserved' END,
    released_at=CASE WHEN quantity_issued+quantity_released+p_quantity=quantity_reserved THEN now() ELSE released_at END,
    notes=concat_ws(E'\n',notes,'Release: '||p_quantity||' — '||trim(p_reason))
  WHERE id=p_reservation_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES('inventory_reservations',p_reservation_id,'UPDATE',jsonb_build_object('quantity_released',v_row.quantity_released,'status',v_row.status),
    jsonb_build_object('quantity_released',v_row.quantity_released+p_quantity,'release_reason',trim(p_reason)),auth.uid());
  RETURN jsonb_build_object('reservation_id',p_reservation_id,'released_quantity',p_quantity,'reason',trim(p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v18_run_mrp(uuid,text,date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_post_goods_receipt(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v18_release_inventory_reservation(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_run_mrp(uuid,text,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_post_goods_receipt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_release_inventory_reservation(uuid,numeric,text) TO authenticated;

COMMIT;
-- END REVIEW_ONLY. Verify role helper, column contracts and atomic posting on staging.
