-- Sleepee v1.9.0: auto-release unused reservations on order cancel / plan-line hold or cancel.
-- Also serialize reservation creation against these state transitions using parent-row locks.
-- Additive/replace-function only. REVIEW_ONLY. No reservation, transaction, order, or audit history is deleted.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.production_orders') IS NULL
     OR to_regclass('public.production_order_lines') IS NULL
     OR to_regclass('public.production_plan_lines') IS NULL
     OR to_regclass('public.inventory_reservations') IS NULL
     OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_PREFLIGHT_FAILED: required production/inventory/audit relations are missing';
  END IF;
  IF to_regprocedure('public.update_production_order_status_v1(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_PREFLIGHT_FAILED: guarded production order status RPC is missing';
  END IF;
  IF to_regprocedure('public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_PREFLIGHT_FAILED: inventory reservation RPC is missing';
  END IF;
  IF to_regprocedure('public.sleepee_v18_create_order_from_plan(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_PREFLIGHT_FAILED: plan-to-order RPC is missing';
  END IF;
  IF to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_PREFLIGHT_FAILED: canonical role helper is missing';
  END IF;
  IF to_regprocedure('public.sleepee_v25_auto_release_cancelled_order_reservations()') IS NOT NULL
     OR to_regprocedure('public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()') IS NOT NULL
     OR to_regprocedure('public.sleepee_v25_transition_plan_line_status(uuid,text,text)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('trg_sleepee_v25_auto_release_cancelled_order_reservations','trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations') AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'SLEEPEE_V19_015_ALREADY_PRESENT: inspect the existing trigger/function before proceeding';
  END IF;
END $$;

-- Prevent a reservation from being created against a plan line/order while
-- its state is transitioning to on_hold/cancelled. Parent locks are taken
-- before the material/warehouse advisory lock, matching the cancellation path.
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
  v_role text;
  v_order_status text;
  v_plan_line_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN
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

  -- Always lock order first, then plan line, then material/warehouse.
  IF p_production_order_id IS NOT NULL THEN
    SELECT status INTO v_order_status
    FROM public.production_orders
    WHERE id=p_production_order_id AND deleted_at IS NULL
    FOR SHARE;
    IF NOT FOUND OR v_order_status NOT IN ('approved','in_production','partially_completed') THEN
      RAISE EXCEPTION 'INVENTORY_PRODUCTION_ORDER_NOT_RELEASED';
    END IF;
  END IF;
  IF p_plan_line_id IS NOT NULL THEN
    SELECT status INTO v_plan_line_status
    FROM public.production_plan_lines
    WHERE id=p_plan_line_id
    FOR SHARE;
    IF NOT FOUND OR v_plan_line_status NOT IN ('approved','scheduled','in_progress','partially_completed') THEN
      RAISE EXCEPTION 'INVENTORY_PLAN_LINE_NOT_RELEASED';
    END IF;
  END IF;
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
  WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id
    AND status IN ('reserved','partially_issued');
  v_available := v_on_hand-v_reserved;
  IF v_available < p_quantity THEN
    RAISE EXCEPTION 'INVENTORY_INSUFFICIENT_AVAILABLE: requested %, available %',p_quantity,v_available;
  END IF;

  INSERT INTO public.inventory_reservations(material_id,warehouse_id,plan_line_id,production_order_id,quantity_reserved,status,notes,created_by)
  VALUES(p_material_id,p_warehouse_id,p_plan_line_id,p_production_order_id,p_quantity,'reserved',nullif(trim(p_reason),''),auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('inventory_reservations',v_id,'INSERT',jsonb_build_object('material_id',p_material_id,'warehouse_id',p_warehouse_id,
    'quantity_reserved',p_quantity,'plan_line_id',p_plan_line_id,'production_order_id',p_production_order_id,
    'reason',nullif(trim(p_reason),''),'serialized_parent_locks',true),auth.uid());
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) TO authenticated;

-- Serialize plan-to-order conversion. Concurrent conversion requests must not
-- create duplicate orders; plan-line state changes must not race the snapshot.
CREATE OR REPLACE FUNCTION public.sleepee_v18_create_order_from_plan(p_plan_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_order uuid:=gen_random_uuid(); v_number text; v_seq integer; v_plan record; v_line record; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 SELECT * INTO v_plan FROM public.production_plans WHERE id=p_plan_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_FOUND'; END IF;
 -- Serialize order creation for a plan and prevent concurrent plan-line hold/cancel.
 PERFORM 1 FROM public.production_plan_lines WHERE plan_id=p_plan_id ORDER BY line_no FOR SHARE;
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

CREATE INDEX IF NOT EXISTS idx_sleepee_v25_reservations_order_open
  ON public.inventory_reservations(production_order_id, material_id, warehouse_id, id)
  WHERE production_order_id IS NOT NULL AND status IN ('reserved','partially_issued');

CREATE INDEX IF NOT EXISTS idx_sleepee_v25_reservations_plan_line_open
  ON public.inventory_reservations(plan_line_id, material_id, warehouse_id, id)
  WHERE plan_line_id IS NOT NULL AND status IN ('reserved','partially_issued');

CREATE OR REPLACE FUNCTION public.sleepee_v25_auto_release_cancelled_order_reservations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_reservation public.inventory_reservations%ROWTYPE;
  v_open_quantity numeric(16,5);
  v_actor uuid := auth.uid();
  v_reason text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status <> 'cancelled' THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_AUTO_RELEASE_REQUIRES_AUTHENTICATED_ACTOR';
  END IF;

  v_reason := 'Automatically released because production order ' || NEW.order_number || ' was cancelled';

  -- Include reservations linked directly to the order and plan-line reservations
  -- for lines allocated to this order. Already issued quantities remain issued.
  FOR v_reservation IN
    SELECT r.*
    FROM public.inventory_reservations r
    WHERE r.status IN ('reserved','partially_issued')
      AND (
        r.production_order_id = NEW.id
        OR r.plan_line_id IN (
          SELECT pol.production_plan_line_id
          FROM public.production_order_lines pol
          WHERE pol.production_order_id = NEW.id
            AND pol.production_plan_line_id IS NOT NULL
        )
      )
    ORDER BY r.material_id, r.warehouse_id, r.id
    FOR UPDATE
  LOOP
    PERFORM pg_advisory_xact_lock(
      hashtextextended(v_reservation.material_id::text || ':' || v_reservation.warehouse_id::text, 0)
    );

    v_open_quantity := v_reservation.quantity_reserved
      - v_reservation.quantity_issued
      - v_reservation.quantity_released;

    IF v_open_quantity <= 0 THEN
      CONTINUE;
    END IF;

    UPDATE public.inventory_reservations
    SET quantity_released = quantity_released + v_open_quantity,
        status = 'released',
        released_at = now(),
        notes = concat_ws(E'\n', notes, v_reason || ' — ' || v_open_quantity::text)
    WHERE id = v_reservation.id;

    INSERT INTO public.audit_logs(
      table_name, record_id, action_type, old_data, new_data, performed_by
    ) VALUES (
      'inventory_reservations',
      v_reservation.id,
      'UPDATE',
      jsonb_build_object(
        'status', v_reservation.status,
        'quantity_issued', v_reservation.quantity_issued,
        'quantity_released', v_reservation.quantity_released
      ),
      jsonb_build_object(
        'status', 'released',
        'quantity_issued', v_reservation.quantity_issued,
        'quantity_released', v_reservation.quantity_released + v_open_quantity,
        'release_reason', v_reason,
        'production_order_id', NEW.id
      ),
      v_actor
    );
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v25_auto_release_cancelled_order_reservations() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_sleepee_v25_auto_release_cancelled_order_reservations
AFTER UPDATE OF status ON public.production_orders
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled')
EXECUTE FUNCTION public.sleepee_v25_auto_release_cancelled_order_reservations();


-- Controlled plan-line state changes. Resuming a held line does not silently
-- re-reserve stock; the operator must re-check availability and reserve explicitly.
CREATE OR REPLACE FUNCTION public.sleepee_v25_transition_plan_line_status(
  p_plan_line_id uuid,
  p_status text,
  p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text;
  v_actor uuid := auth.uid();
  v_old_status text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('on_hold','cancelled','approved') OR nullif(btrim(p_reason),'') IS NULL THEN
    RAISE EXCEPTION 'PLAN_LINE_STATUS_INPUT_INVALID';
  END IF;

  SELECT status INTO v_old_status
  FROM public.production_plan_lines
  WHERE id=p_plan_line_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_LINE_NOT_FOUND'; END IF;
  IF v_old_status=p_status THEN RETURN p_plan_line_id; END IF;

  -- Once a plan line has been copied into a production order, its lifecycle
  -- must be controlled at order level. Changing only the source line would
  -- otherwise release reservations while the linked order remained executable.
  IF EXISTS (
    SELECT 1 FROM public.production_order_lines pol
    WHERE pol.production_plan_line_id=p_plan_line_id
  ) THEN
    RAISE EXCEPTION 'PLAN_LINE_ALREADY_LINKED_TO_PRODUCTION_ORDER: manage the linked production order instead';
  END IF;

  IF p_status='approved' THEN
    IF v_old_status <> 'on_hold' THEN RAISE EXCEPTION 'PLAN_LINE_RESUME_REQUIRES_ON_HOLD'; END IF;
  ELSIF p_status='on_hold' THEN
    IF v_old_status NOT IN ('approved','scheduled','in_progress','partially_completed') THEN
      RAISE EXCEPTION 'PLAN_LINE_CANNOT_BE_PUT_ON_HOLD_FROM_CURRENT_STATUS';
    END IF;
  ELSIF p_status='cancelled' THEN
    IF v_old_status IN ('completed','cancelled') THEN RAISE EXCEPTION 'PLAN_LINE_TERMINAL_STATUS'; END IF;
  END IF;

  UPDATE public.production_plan_lines
  SET status=p_status, updated_at=now()
  WHERE id=p_plan_line_id;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES(
    'production_plan_lines',p_plan_line_id,'UPDATE',
    jsonb_build_object('status',v_old_status),
    jsonb_build_object('status',p_status,'reason',btrim(p_reason),
      'reservation_release_on_transition',p_status IN ('on_hold','cancelled'),
      're_reservation_required_on_resume',p_status='approved'),
    v_actor
  );
  RETURN p_plan_line_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_reservation public.inventory_reservations%ROWTYPE;
  v_open_quantity numeric(16,5);
  v_actor uuid := auth.uid();
  v_reason text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status NOT IN ('on_hold','cancelled') THEN
    RETURN NEW;
  END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'SLEEPEE_AUTO_RELEASE_REQUIRES_AUTHENTICATED_ACTOR'; END IF;

  v_reason := 'Automatically released because production plan line ' || NEW.line_no::text ||
    ' (' || NEW.id::text || ') moved to ' || NEW.status;

  FOR v_reservation IN
    SELECT r.*
    FROM public.inventory_reservations r
    WHERE r.plan_line_id=NEW.id
      AND r.status IN ('reserved','partially_issued')
    ORDER BY r.material_id,r.warehouse_id,r.id
    FOR UPDATE
  LOOP
    PERFORM pg_advisory_xact_lock(
      hashtextextended(v_reservation.material_id::text || ':' || v_reservation.warehouse_id::text, 0)
    );
    v_open_quantity := v_reservation.quantity_reserved
      - v_reservation.quantity_issued
      - v_reservation.quantity_released;
    IF v_open_quantity <= 0 THEN CONTINUE; END IF;

    UPDATE public.inventory_reservations
    SET quantity_released=quantity_released+v_open_quantity,
        status='released',
        released_at=now(),
        notes=concat_ws(E'\n',notes,v_reason || ' — ' || v_open_quantity::text)
    WHERE id=v_reservation.id;

    INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
    VALUES(
      'inventory_reservations',v_reservation.id,'UPDATE',
      jsonb_build_object('status',v_reservation.status,'quantity_issued',v_reservation.quantity_issued,
        'quantity_released',v_reservation.quantity_released),
      jsonb_build_object('status','released','quantity_issued',v_reservation.quantity_issued,
        'quantity_released',v_reservation.quantity_released+v_open_quantity,
        'release_reason',v_reason,'production_plan_line_id',NEW.id),
      v_actor
    );
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v25_transition_plan_line_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v25_transition_plan_line_status(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations
AFTER UPDATE OF status ON public.production_plan_lines
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('on_hold','cancelled'))
EXECUTE FUNCTION public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations();

COMMIT;
-- END REVIEW_ONLY. Validate order cancellation and plan-line hold/cancel transitions on Staging with issued + unissued reservation balances. Resume requires explicit re-reservation.
