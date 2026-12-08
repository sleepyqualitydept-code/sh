-- REVIEW ONLY. This removes only the new RPC; retain all decision history and table data.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v30_dispose_production_defect(uuid,text,integer,text);
COMMIT;
