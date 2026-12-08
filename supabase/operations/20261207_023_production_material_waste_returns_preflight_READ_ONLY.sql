-- Read-only preflight. Does not apply Migration 023 or change data/schema.
SELECT to_regclass('public.inventory_transactions') AS inventory_transactions,
       to_regclass('public.inventory_reservations') AS inventory_reservations,
       to_regclass('public.production_order_lines') AS production_order_lines,
       to_regclass('public.manufacturing_routing_steps') AS routing_steps,
       to_regclass('public.audit_logs') AS audit_logs,
       to_regprocedure('public.sleepee_v27_issue_reserved_material_at_step(uuid,numeric,text,uuid,uuid,uuid)') AS prerequisite_routing_issue_rpc;
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema='public' AND table_name='inventory_transactions'
  AND column_name IN ('production_order_line_id','routing_step_id')
ORDER BY column_name;
SELECT table_name
FROM information_schema.tables
WHERE table_schema='public' AND table_name IN ('production_material_waste','production_material_returns');
