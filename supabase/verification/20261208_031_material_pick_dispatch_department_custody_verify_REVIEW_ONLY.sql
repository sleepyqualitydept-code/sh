-- READ ONLY verification for Migration 031. Returns true/false contract checks.
SELECT 'pick_ticket_tables_exist' AS check_name,
 to_regclass('public.material_pick_tickets') IS NOT NULL AND to_regclass('public.material_pick_ticket_lines') IS NOT NULL AND to_regclass('public.material_department_custody_events') IS NOT NULL AS passed
UNION ALL SELECT 'rpc_create_exists',to_regprocedure('public.sleepee_v202_create_material_pick_ticket(uuid,numeric,uuid,uuid,uuid,text)') IS NOT NULL
UNION ALL SELECT 'rpc_confirm_exists',to_regprocedure('public.sleepee_v202_confirm_material_pick(uuid,numeric,text)') IS NOT NULL
UNION ALL SELECT 'rpc_dispatch_exists',to_regprocedure('public.sleepee_v202_dispatch_material_to_department(uuid,text)') IS NOT NULL
UNION ALL SELECT 'rpc_receive_exists',to_regprocedure('public.sleepee_v202_receive_material_at_department(uuid,numeric,text)') IS NOT NULL
UNION ALL SELECT 'rpc_cancel_draft_exists',to_regprocedure('public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text)') IS NOT NULL
UNION ALL SELECT 'ticket_rls_enabled',(SELECT relrowsecurity FROM pg_class WHERE oid='public.material_pick_tickets'::regclass)
UNION ALL SELECT 'custody_rls_enabled',(SELECT relrowsecurity FROM pg_class WHERE oid='public.material_department_custody_events'::regclass)
UNION ALL SELECT 'custody_append_only_trigger',EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.material_department_custody_events'::regclass AND NOT tgisinternal AND tgname='trg_sleepee_v202_custody_event_immutable')
UNION ALL SELECT 'ledger_immutable_trigger_preserved',EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.inventory_transactions'::regclass AND NOT tgisinternal AND tgname='trg_sleepee_v18_inventory_ledger_no_update');
-- Operational reconciliation: any ticket with received quantity above dispatched or dispatched above picked is a failure.
SELECT count(*) AS invalid_ticket_quantity_relationships FROM public.material_pick_tickets
WHERE quantity_received>quantity_dispatched OR quantity_dispatched>quantity_picked OR quantity_picked>quantity_requested;

-- Active production-order guard must be present in create and dispatch RPC bodies.
SELECT 'active_order_guard_create_and_dispatch' AS check_name,
 position('PICK_ORDER_NOT_RELEASED_FOR_MATERIAL_HANDOFF' in pg_get_functiondef('public.sleepee_v202_create_material_pick_ticket(uuid,numeric,uuid,uuid,uuid,text)'::regprocedure)) > 0
 AND position('DISPATCH_ORDER_NOT_RELEASED' in pg_get_functiondef('public.sleepee_v202_dispatch_material_to_department(uuid,text)'::regprocedure)) > 0 AS passed;

-- Client execution must be limited to authenticated callers; anonymous/public execution is forbidden.
SELECT 'rpc_execute_grants_restricted' AS check_name,
 NOT has_function_privilege('anon','public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text)','EXECUTE')
 AND has_function_privilege('authenticated','public.sleepee_v204_cancel_draft_material_pick_ticket(uuid,text)','EXECUTE') AS passed;

-- Draft tickets must not consume physical picked quantity before confirmation.
SELECT 'draft_line_quantity_is_zero' AS check_name,
 count(*) FILTER (WHERE t.status='draft' AND l.quantity_picked<>0)=0 AS passed
FROM public.material_pick_tickets t JOIN public.material_pick_ticket_lines l ON l.ticket_id=t.id;

-- No reservation may have open draft/picked ticket requests above its outstanding reservation.
SELECT 'open_pick_tickets_within_reservation' AS check_name,
 count(*)=0 AS passed
FROM (
 SELECT r.id, r.quantity_reserved-r.quantity_issued-r.quantity_released AS reservation_outstanding,
        coalesce(sum(t.quantity_requested-t.quantity_dispatched) FILTER (WHERE t.status IN ('draft','picked')),0) AS open_ticket_quantity
 FROM public.inventory_reservations r LEFT JOIN public.material_pick_tickets t ON t.reservation_id=r.id
 GROUP BY r.id,r.quantity_reserved,r.quantity_issued,r.quantity_released
 HAVING coalesce(sum(t.quantity_requested-t.quantity_dispatched) FILTER (WHERE t.status IN ('draft','picked')),0) > r.quantity_reserved-r.quantity_issued-r.quantity_released
) invalid;
