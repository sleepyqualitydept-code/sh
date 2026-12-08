-- Scoped rollback: drops only the v1.8.4 inventory control RPCs.
-- Does not delete stock transactions, reservations, audit logs or business records.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v20_record_inventory_count(uuid,uuid,numeric,text);
DROP FUNCTION IF EXISTS public.sleepee_v20_transfer_inventory(uuid,uuid,uuid,numeric,uuid,uuid,uuid,text,text);
DROP FUNCTION IF EXISTS public.sleepee_v20_issue_reserved_material(uuid,numeric,text,uuid,uuid);
DROP FUNCTION IF EXISTS public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text);
COMMIT;
