-- Read-only preflight. Does not apply migration or modify data.
SELECT to_regclass('public.production_defect_dispositions') AS defect_dispositions,
       to_regclass('public.production_stage_events') AS stage_events,
       to_regclass('public.production_batches') AS batches,
       to_regclass('public.production_batch_lines') AS batch_lines,
       to_regclass('public.audit_logs') AS audit_logs,
       to_regprocedure('public.get_current_user_role()') AS role_function;
SELECT disposition, count(*) AS decisions, sum(quantity) AS quantity
FROM public.production_defect_dispositions GROUP BY disposition ORDER BY disposition;
