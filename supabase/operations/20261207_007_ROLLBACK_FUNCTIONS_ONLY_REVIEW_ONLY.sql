-- Scoped rollback for migration 007 functions only. REVIEW_ONLY.
-- Does not delete PR/PO/GRN/quote/scenario/production-order records or migration-005/006 objects.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v18_run_capacity_simulation(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_promote_scenario_to_plan(uuid,text,text);
DROP FUNCTION IF EXISTS public.sleepee_v18_release_production_plan(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_inspect_goods_receipt(uuid,jsonb);
DROP FUNCTION IF EXISTS public.sleepee_v18_create_goods_receipt(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.sleepee_v18_approve_purchase_order(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_create_purchase_order(uuid,uuid,uuid,text,date,character);
DROP FUNCTION IF EXISTS public.sleepee_v18_submit_supplier_quote(uuid,uuid,text,character,date,integer,jsonb);
DROP FUNCTION IF EXISTS public.sleepee_v18_approve_requisition(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_submit_requisition(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v18_create_requisition(uuid,text,date,text);
DROP FUNCTION IF EXISTS public.sleepee_v18_create_order_from_plan(uuid);
COMMIT;
