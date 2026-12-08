-- Read-only preflight for v1.8.9 location/lot inventory counts.
SELECT
  to_regprocedure('public.get_current_user_role()') IS NOT NULL AS has_role_helper,
  to_regclass('public.inventory_transactions') IS NOT NULL AS has_inventory_ledger,
  to_regclass('public.inventory_reservations') IS NOT NULL AS has_inventory_reservations,
  to_regclass('public.inventory_lots') IS NOT NULL AS has_inventory_lots,
  to_regclass('public.warehouse_locations') IS NOT NULL AS has_warehouse_locations,
  to_regclass('public.raw_materials') IS NOT NULL AS has_raw_materials,
  to_regclass('public.warehouses') IS NOT NULL AS has_warehouses,
  to_regclass('public.audit_logs') IS NOT NULL AS has_audit_logs,
  to_regclass('public.inventory_count_events') IS NOT NULL AS count_events_already_exist,
  to_regprocedure('public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text)') IS NOT NULL AS bucket_count_rpc_already_exists;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('inventory_transactions','inventory_reservations','inventory_lots','warehouse_locations')
ORDER BY table_name, ordinal_position;


-- If the event table already exists, show whether the complete expected column set is present.
WITH required(column_name) AS (
  VALUES ('id'),('material_id'),('warehouse_id'),('location_id'),('lot_id'),
         ('book_quantity'),('counted_quantity'),('variance_quantity'),
         ('reason'),('recorded_by'),('recorded_at')
)
SELECT required.column_name,
       (columns.column_name IS NOT NULL) AS column_exists,
       columns.data_type,
       columns.is_nullable
FROM required
LEFT JOIN information_schema.columns columns
  ON columns.table_schema='public'
 AND columns.table_name='inventory_count_events'
 AND columns.column_name=required.column_name
ORDER BY required.column_name;

SELECT EXISTS (
  SELECT 1 FROM pg_trigger
   WHERE tgrelid=to_regclass('public.inventory_count_events')
     AND tgname='trg_sleepee_v24_inventory_count_event_immutable'
     AND NOT tgisinternal
) AS count_event_immutable_trigger_exists;
