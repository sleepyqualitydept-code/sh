-- Sleepee v1.8.9: location/lot-aware inventory count events.
-- REVIEW_ONLY. Additive and append-only. Requires the approved v1.8 supply-chain schema.
BEGIN;

DO $$
DECLARE
  v_missing_columns text[];
BEGIN
  IF to_regprocedure('public.get_current_user_role()') IS NULL
     OR to_regclass('public.inventory_transactions') IS NULL
     OR to_regclass('public.inventory_reservations') IS NULL
     OR to_regclass('public.inventory_lots') IS NULL
     OR to_regclass('public.warehouse_locations') IS NULL
     OR to_regclass('public.raw_materials') IS NULL
     OR to_regclass('public.warehouses') IS NULL
     OR to_regclass('public.audit_logs') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_BUCKET_COUNT_PREFLIGHT_FAILED: required supply-chain tables or role helper are missing';
  END IF;

  -- CREATE TABLE IF NOT EXISTS does not repair an incompatible pre-existing table.
  IF to_regclass('public.inventory_count_events') IS NOT NULL THEN
    SELECT array_agg(required.column_name ORDER BY required.column_name)
      INTO v_missing_columns
      FROM (VALUES
        ('id'),('material_id'),('warehouse_id'),('location_id'),('lot_id'),
        ('book_quantity'),('counted_quantity'),('variance_quantity'),
        ('reason'),('recorded_by'),('recorded_at')
      ) AS required(column_name)
     WHERE NOT EXISTS (
       SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema='public'
          AND c.table_name='inventory_count_events'
          AND c.column_name=required.column_name
     );
    IF coalesce(array_length(v_missing_columns,1),0) > 0 THEN
      RAISE EXCEPTION 'INVENTORY_BUCKET_COUNT_EXISTING_TABLE_INCOMPATIBLE: missing columns %', v_missing_columns;
    END IF;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.inventory_count_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL REFERENCES public.raw_materials(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  location_id uuid REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT,
  lot_id uuid REFERENCES public.inventory_lots(id) ON DELETE RESTRICT,
  book_quantity numeric(16,5) NOT NULL CHECK (book_quantity >= 0),
  counted_quantity numeric(16,5) NOT NULL CHECK (counted_quantity >= 0),
  variance_quantity numeric(16,5) NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  recorded_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.inventory_count_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inventory_count_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.inventory_count_events TO authenticated;
DROP POLICY IF EXISTS sleepee_v24_inventory_count_events_select ON public.inventory_count_events;
CREATE POLICY sleepee_v24_inventory_count_events_select
  ON public.inventory_count_events FOR SELECT TO authenticated
  USING (public.get_current_user_role() IN ('Administrator','Production Manager'));

-- Enforce append-only history at the database layer as well as through client grants.
CREATE OR REPLACE FUNCTION public.sleepee_v24_reject_inventory_count_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'INVENTORY_COUNT_EVENT_IMMUTABLE: count events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS trg_sleepee_v24_inventory_count_event_immutable ON public.inventory_count_events;
CREATE TRIGGER trg_sleepee_v24_inventory_count_event_immutable
BEFORE UPDATE OR DELETE ON public.inventory_count_events
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v24_reject_inventory_count_event_mutation();

CREATE INDEX IF NOT EXISTS idx_inventory_count_events_material_warehouse_date
  ON public.inventory_count_events(material_id, warehouse_id, recorded_at DESC);

CREATE OR REPLACE FUNCTION public.sleepee_v24_record_inventory_bucket_count(
  p_material_id uuid,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_lot_id uuid,
  p_counted_quantity numeric,
  p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_book_bucket numeric(16,5);
  v_book_total numeric(16,5);
  v_reserved numeric(16,5);
  v_delta numeric(16,5);
  v_uom text;
  v_event_id uuid := gen_random_uuid();
  v_txn_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  IF p_material_id IS NULL OR p_warehouse_id IS NULL OR p_counted_quantity IS NULL
     OR p_counted_quantity < 0 OR nullif(btrim(p_reason),'') IS NULL THEN
    RAISE EXCEPTION 'INVENTORY_BUCKET_COUNT_INPUT_INVALID';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.raw_materials WHERE id=p_material_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_MATERIAL_NOT_ACTIVE';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'INVENTORY_WAREHOUSE_NOT_ACTIVE';
  END IF;
  IF p_location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.warehouse_locations
     WHERE id=p_location_id AND warehouse_id=p_warehouse_id AND is_active
  ) THEN RAISE EXCEPTION 'INVENTORY_COUNT_LOCATION_MISMATCH'; END IF;
  IF p_lot_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.inventory_lots WHERE id=p_lot_id AND material_id=p_material_id
  ) THEN RAISE EXCEPTION 'INVENTORY_COUNT_LOT_MISMATCH'; END IF;

  -- Once a material/warehouse is location- or lot-tracked, counts must name those dimensions.
  IF p_location_id IS NULL AND EXISTS (
    SELECT 1 FROM public.inventory_transactions
     WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id AND location_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_COUNT_LOCATION_REQUIRED'; END IF;
  IF p_lot_id IS NULL AND EXISTS (
    SELECT 1 FROM public.inventory_transactions
     WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id AND lot_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVENTORY_COUNT_LOT_REQUIRED'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_material_id::text||':'||p_warehouse_id::text,0));

  SELECT coalesce(sum(quantity_delta),0) INTO v_book_bucket
    FROM public.inventory_transactions
   WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id
     AND location_id IS NOT DISTINCT FROM p_location_id
     AND lot_id IS NOT DISTINCT FROM p_lot_id;
  SELECT coalesce(sum(quantity_delta),0) INTO v_book_total
    FROM public.inventory_transactions
   WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id;
  SELECT coalesce(sum(greatest(quantity_reserved-quantity_issued-quantity_released,0)),0) INTO v_reserved
    FROM public.inventory_reservations
   WHERE material_id=p_material_id AND warehouse_id=p_warehouse_id
     AND status IN ('reserved','partially_issued');
  SELECT base_uom INTO v_uom FROM public.raw_materials WHERE id=p_material_id;

  v_delta := p_counted_quantity-v_book_bucket;
  IF v_delta < 0 AND v_book_total+v_delta < v_reserved THEN
    RAISE EXCEPTION 'INVENTORY_COUNT_BELOW_ACTIVE_RESERVATIONS';
  END IF;

  INSERT INTO public.inventory_count_events(
    id,material_id,warehouse_id,location_id,lot_id,book_quantity,counted_quantity,variance_quantity,reason,recorded_by
  ) VALUES (
    v_event_id,p_material_id,p_warehouse_id,p_location_id,p_lot_id,v_book_bucket,p_counted_quantity,v_delta,btrim(p_reason),auth.uid()
  );

  -- A zero variance still creates a count event for audit; the stock ledger remains free of zero-quantity rows.
  IF v_delta <> 0 THEN
    INSERT INTO public.inventory_transactions(
      material_id,warehouse_id,location_id,lot_id,transaction_type,quantity_delta,base_uom,
      source_document_type,source_document_id,notes,created_by
    ) VALUES (
      p_material_id,p_warehouse_id,p_location_id,p_lot_id,
      CASE WHEN v_delta > 0 THEN 'adjustment_in' ELSE 'adjustment_out' END,
      v_delta,v_uom,'inventory_count',v_event_id,
      concat_ws(' | ','Book='||v_book_bucket,'Counted='||p_counted_quantity,btrim(p_reason)),auth.uid()
    ) RETURNING id INTO v_txn_id;
  END IF;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES(
    'inventory_count_events',v_event_id,'INSERT',
    jsonb_build_object('book_quantity',v_book_bucket),
    jsonb_build_object('material_id',p_material_id,'warehouse_id',p_warehouse_id,'location_id',p_location_id,
      'lot_id',p_lot_id,'counted_quantity',p_counted_quantity,'variance_quantity',v_delta,
      'transaction_id',v_txn_id,'reason',btrim(p_reason)),auth.uid()
  );
  RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text) TO authenticated;

COMMIT;
