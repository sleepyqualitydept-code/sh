-- REVIEW_ONLY rollback outline. Do not execute on production. Preserve records before any approved rollback.
-- The immutable execution table is business history. Rollback must not delete it.
-- Revoke RPC execution and disable new registrations only after explicit change approval.
REVOKE EXECUTE ON FUNCTION public.sleepee_v32_record_production_scrap_execution(uuid,text,text) FROM authenticated;
