-- Review-only rollback guidance. Events are immutable production records and MUST NOT be deleted.
-- If the feature is rejected before any production use, revoke the RPC and remove only its function/policy/table after an approved backup and impact review.
-- Never execute this file as an automated rollback.
REVOKE EXECUTE ON FUNCTION public.sleepee_v30_record_production_stage_event(uuid,uuid,text,integer,text) FROM authenticated;
