-- READ ONLY verification for migration 034.
SELECT 'queue_rows' AS check_name, count(*)::text AS actual, '393' AS expected, (count(*) = 393) AS passed
FROM public.engineering_review_queue
UNION ALL
SELECT 'queue_rls_enabled', '', 'true', coalesce((SELECT relrowsecurity FROM pg_class WHERE oid='public.engineering_review_queue'::regclass), false)::text = 'true'
UNION ALL
SELECT 'events_rls_enabled', '', 'true', coalesce((SELECT relrowsecurity FROM pg_class WHERE oid='public.engineering_review_decision_events'::regclass), false)::text = 'true'
UNION ALL
SELECT 'record_rpc_exists', '', 'true', to_regprocedure('public.sleepee_v034_record_engineering_review_decision(text,text,text,text,text)') IS NOT NULL
UNION ALL
SELECT 'immutability_trigger_exists', '', 'true', EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.engineering_review_decision_events'::regclass AND tgname='trg_sleepee_v034_review_event_immutable' AND NOT tgisinternal);

SELECT decision, count(*) AS event_count, count(DISTINCT reviewer_user_id) AS reviewer_count
FROM public.engineering_review_decision_events
GROUP BY decision ORDER BY decision;
