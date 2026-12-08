-- Read-only verification for proposed v1.13.2 migration 029.
SELECT to_regclass('public.production_qc_good_output_serials') AS serial_link_table,
       to_regprocedure('public.sleepee_v32_assign_qc_accepted_serials(uuid,uuid[])') AS assignment_rpc;
SELECT count(*) AS duplicate_serial_links FROM public.production_qc_good_output_serials GROUP BY serial_id HAVING count(*)>1;
SELECT qc_event_id, count(*) AS linked_serials FROM public.production_qc_good_output_serials GROUP BY qc_event_id;
