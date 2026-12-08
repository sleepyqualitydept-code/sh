-- Read-only verification for proposed migration 030. Run only after approved Staging deployment.
SELECT to_regclass('public.production_scrap_executions') AS scrap_execution_table,
       to_regprocedure('public.sleepee_v32_record_production_scrap_execution(uuid,text,text)') AS scrap_execution_rpc;
SELECT disposition, count(*) AS decisions, sum(quantity) AS decided_quantity,
       count(se.id) AS physically_executed_decisions, coalesce(sum(se.executed_quantity),0) AS executed_quantity
FROM public.production_defect_dispositions d
LEFT JOIN public.production_scrap_executions se ON se.disposition_id=d.id
WHERE d.disposition='scrap'
GROUP BY disposition;
SELECT disposition_id, count(*) AS execution_rows
FROM public.production_scrap_executions GROUP BY disposition_id HAVING count(*) > 1;
