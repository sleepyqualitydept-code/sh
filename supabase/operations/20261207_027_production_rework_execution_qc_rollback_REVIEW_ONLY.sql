-- REVIEW_ONLY rollback. Destructive: removes rework/QC history. Export and approve before use.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v30_record_rework_qc(uuid,text,integer,text);
DROP FUNCTION IF EXISTS public.sleepee_v30_record_rework_execution(uuid,integer,text);
DROP TABLE IF EXISTS public.production_rework_events;
DROP FUNCTION IF EXISTS public.sleepee_v30_reject_rework_event_mutation();
COMMIT;
