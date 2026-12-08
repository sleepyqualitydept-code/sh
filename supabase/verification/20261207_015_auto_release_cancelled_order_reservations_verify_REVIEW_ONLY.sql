-- Read-only verification for v1.9.0 migration 015.
SELECT
  to_regprocedure('public.sleepee_v25_auto_release_cancelled_order_reservations()') IS NOT NULL AS trigger_function_exists,
  position('FOR SHARE' in pg_get_functiondef('public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text)'::regprocedure)) > 0 AS reservation_rpc_uses_parent_locks,
  position('FOR UPDATE' in pg_get_functiondef('public.sleepee_v18_create_order_from_plan(uuid)'::regprocedure)) > 0 AS plan_to_order_rpc_serializes_plan,
  position('FOR SHARE' in pg_get_functiondef('public.sleepee_v18_create_order_from_plan(uuid)'::regprocedure)) > 0 AS plan_to_order_rpc_locks_plan_lines,
  position('PLAN_LINE_ALREADY_LINKED_TO_PRODUCTION_ORDER' in pg_get_functiondef('public.sleepee_v25_transition_plan_line_status(uuid,text,text)'::regprocedure)) > 0 AS linked_plan_line_transition_guard_exists,
  has_function_privilege('authenticated','public.sleepee_v18_create_order_from_plan(uuid)','EXECUTE') AS authenticated_can_create_order_from_plan,
  has_function_privilege('anon','public.sleepee_v18_create_order_from_plan(uuid)','EXECUTE') AS anon_can_create_order_from_plan,
  EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='production_orders'
      AND t.tgname='trg_sleepee_v25_auto_release_cancelled_order_reservations'
      AND NOT t.tgisinternal
  ) AS cancellation_trigger_exists,
  to_regprocedure('public.sleepee_v25_transition_plan_line_status(uuid,text,text)') IS NOT NULL AS plan_line_status_rpc_exists,
  to_regprocedure('public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()') IS NOT NULL AS plan_line_trigger_function_exists,
  has_function_privilege('authenticated','public.sleepee_v25_transition_plan_line_status(uuid,text,text)','EXECUTE') AS authenticated_can_transition_plan_line,
  has_function_privilege('anon','public.sleepee_v25_transition_plan_line_status(uuid,text,text)','EXECUTE') AS anon_can_transition_plan_line,
  has_function_privilege('authenticated','public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()','EXECUTE') AS authenticated_can_call_trigger_function,
  has_function_privilege('anon','public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()','EXECUTE') AS anon_can_call_trigger_function,
  EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='production_plan_lines' AND t.tgname='trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations' AND NOT t.tgisinternal) AS plan_line_transition_trigger_exists,
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='idx_sleepee_v25_reservations_order_open'
  ) AS order_reservation_index_exists,
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='idx_sleepee_v25_reservations_plan_line_open'
  ) AS plan_line_reservation_index_exists;

-- Diagnostic only: direct order reservations and plan-line reservations linked to cancelled orders.
SELECT COUNT(DISTINCT r.id) AS open_reservations_on_cancelled_orders
FROM public.inventory_reservations r
WHERE r.status IN ('reserved','partially_issued')
  AND (r.quantity_reserved-r.quantity_issued-r.quantity_released)>0
  AND (r.production_order_id IN (SELECT id FROM public.production_orders WHERE status='cancelled')
       OR r.plan_line_id IN (SELECT pol.production_plan_line_id
                              FROM public.production_order_lines pol
                              JOIN public.production_orders o ON o.id=pol.production_order_id
                             WHERE o.status='cancelled' AND pol.production_plan_line_id IS NOT NULL));

-- Diagnostic: plan lines on hold/cancelled should not retain unissued reserved balances.
SELECT COUNT(*) AS open_reservations_on_held_or_cancelled_plan_lines
FROM public.inventory_reservations r
JOIN public.production_plan_lines pl ON pl.id=r.plan_line_id
WHERE pl.status IN ('on_hold','cancelled') AND r.status IN ('reserved','partially_issued')
  AND (r.quantity_reserved-r.quantity_issued-r.quantity_released)>0;
