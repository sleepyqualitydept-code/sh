-- READ ONLY verification for Migration 032. All rows should pass after application.
SELECT 'shortage_column_exists' AS check_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='material_pick_tickets' AND column_name='quantity_short_reported' AND data_type='numeric') AS passed
UNION ALL
SELECT 'shortage_rpc_exists',
       to_regprocedure('public.sleepee_v205_report_department_material_shortage(uuid,numeric,text)') IS NOT NULL
UNION ALL
SELECT 'receipt_rpc_replaced',
       position('quantity_short_reported' in pg_get_functiondef('public.sleepee_v202_receive_material_at_department(uuid,numeric,text)'::regprocedure))>0
UNION ALL
SELECT 'shortage_rpc_grants_restricted',
       NOT has_function_privilege('anon','public.sleepee_v205_report_department_material_shortage(uuid,numeric,text)','EXECUTE')
       AND has_function_privilege('authenticated','public.sleepee_v205_report_department_material_shortage(uuid,numeric,text)','EXECUTE')
UNION ALL
SELECT 'receipt_rpc_grants_restricted',
       NOT has_function_privilege('anon','public.sleepee_v202_receive_material_at_department(uuid,numeric,text)','EXECUTE')
       AND has_function_privilege('authenticated','public.sleepee_v202_receive_material_at_department(uuid,numeric,text)','EXECUTE')
UNION ALL
SELECT 'custody_ledger_still_append_only',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.material_department_custody_events'::regclass AND NOT tgisinternal AND tgname='trg_sleepee_v202_custody_event_immutable')
UNION ALL
SELECT 'ticket_receipt_shortage_ceiling',
       count(*) FILTER (WHERE quantity_received+quantity_short_reported>quantity_dispatched)=0
FROM public.material_pick_tickets;

-- Event-to-summary reconciliation: both aggregates must match the ticket counters.
SELECT t.id,
       t.quantity_short_reported AS ticket_shortage,
       coalesce(sum(e.quantity) FILTER (WHERE e.event_type='shortage_reported'),0) AS event_shortage,
       t.quantity_received AS ticket_received,
       coalesce(sum(e.quantity) FILTER (WHERE e.event_type='received'),0) AS event_received
FROM public.material_pick_tickets t
LEFT JOIN public.material_department_custody_events e ON e.ticket_id=t.id
GROUP BY t.id,t.quantity_short_reported,t.quantity_received
HAVING t.quantity_short_reported<>coalesce(sum(e.quantity) FILTER (WHERE e.event_type='shortage_reported'),0)
    OR t.quantity_received<>coalesce(sum(e.quantity) FILTER (WHERE e.event_type='received'),0);
