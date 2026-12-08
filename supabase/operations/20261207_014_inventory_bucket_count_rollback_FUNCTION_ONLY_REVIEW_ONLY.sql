-- Scoped rollback for v1.8.9: remove the new RPC only; retain count events and ledger history.
BEGIN;
REVOKE ALL ON FUNCTION public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.sleepee_v24_record_inventory_bucket_count(uuid,uuid,uuid,uuid,numeric,text);
COMMIT;
-- inventory_count_events and all posted inventory/audit transactions are intentionally preserved.
