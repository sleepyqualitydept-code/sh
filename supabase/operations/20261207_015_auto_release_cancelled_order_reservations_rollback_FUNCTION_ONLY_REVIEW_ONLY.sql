-- Scoped rollback for migration 015. Removes only the trigger/function and their dedicated performance indexes.
-- Reservation balances and audit records are intentionally preserved.
-- The pre-015 reservation RPC definition from migration 010 is restored before commit.
BEGIN;
DROP TRIGGER IF EXISTS trg_sleepee_v25_auto_release_cancelled_order_reservations ON public.production_orders;
DROP TRIGGER IF EXISTS trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations ON public.production_plan_lines;
DROP FUNCTION IF EXISTS public.sleepee_v25_auto_release_cancelled_order_reservations();
DROP FUNCTION IF EXISTS public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations();
DROP FUNCTION IF EXISTS public.sleepee_v25_transition_plan_line_status(uuid,text,text);
DROP INDEX IF EXISTS public.idx_sleepee_v25_reservations_order_open;
DROP INDEX IF EXISTS public.idx_sleepee_v25_reservations_plan_line_open;

-- Restore the original plan-to-order RPC from migration 007.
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
REVOKE ALL ON FUNCTION public.sleepee_v18_create_order_from_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v18_create_order_from_plan(uuid) TO authenticated;

-- Restore the previous guarded reservation RPC from migration 010.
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
REVOKE ALL ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) TO authenticated;

COMMIT;
