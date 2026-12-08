-- Read-only verification for v1.13.1. Run after the proposed migration on Staging.
SELECT to_regclass('public.production_qc_good_output_posts') AS posting_table,
       to_regprocedure('public.sleepee_v31_post_qc_accepted_good_output(uuid)') AS posting_rpc;
SELECT qc_event_id, count(*) AS post_count, sum(posted_quantity) AS posted_quantity
FROM public.production_qc_good_output_posts GROUP BY qc_event_id HAVING count(*) > 1;
SELECT p.id, p.posted_quantity, e.quantity AS good_output_quantity, e.event_type
FROM public.production_qc_good_output_posts p JOIN public.production_stage_events e ON e.id=p.good_output_event_id
WHERE e.event_type <> 'good_output' OR e.quantity <> p.posted_quantity;
