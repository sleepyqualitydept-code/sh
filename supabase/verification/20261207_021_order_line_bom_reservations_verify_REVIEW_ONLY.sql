-- Read-only verification for v1.12.1 order-line BOM reservations.
SELECT
  to_regclass('public.inventory_reservations') IS NOT NULL AS inventory_reservations_exists,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory_reservations' AND column_name='production_order_line_id') AS order_line_column_exists,
  to_regprocedure('public.sleepee_v26_reserve_order_line_bom(uuid,uuid,text)') IS NOT NULL AS bom_reservation_rpc_exists,
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='idx_sleepee_v26_reservations_order_line_material') AS order_line_material_index_exists;

SELECT count(*) AS reservations_without_order_line_reference
FROM public.inventory_reservations
WHERE production_order_line_id IS NULL;
