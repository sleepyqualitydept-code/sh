-- Read-only preflight. Does not create or modify objects.
WITH required(name,exists_now) AS (
 SELECT 'production_batches',to_regclass('public.production_batches') IS NOT NULL UNION ALL
 SELECT 'production_batch_lines',to_regclass('public.production_batch_lines') IS NOT NULL UNION ALL
 SELECT 'production_order_lines',to_regclass('public.production_order_lines') IS NOT NULL UNION ALL
 SELECT 'production_versions',to_regclass('public.production_versions') IS NOT NULL UNION ALL
 SELECT 'manufacturing_routing_steps',to_regclass('public.manufacturing_routing_steps') IS NOT NULL UNION ALL
 SELECT 'audit_logs',to_regclass('public.audit_logs') IS NOT NULL UNION ALL
 SELECT 'get_current_user_role()',to_regprocedure('public.get_current_user_role()') IS NOT NULL
) SELECT *,bool_and(exists_now) OVER() AS all_dependencies_present FROM required ORDER BY name;
