-- Sleepee v1.8.7 engineering lifecycle preflight. READ ONLY.
-- Run only after the owner has confirmed the target database and reviewed prior migration status.
SELECT 'required_relation' AS check_type, rel AS object_name,
       to_regclass(rel) IS NOT NULL AS passed
FROM unnest(ARRAY[
  'public.product_bom_versions','public.product_bom_components',
  'public.manufacturing_routing_versions','public.manufacturing_routing_steps',
  'public.product_design_versions','public.product_design_layers','public.product_design_assets',
  'public.production_versions','public.raw_materials','public.audit_logs'
]) AS rel
UNION ALL
SELECT 'required_function', 'public.get_current_user_role()',
       to_regprocedure('public.get_current_user_role()') IS NOT NULL;

SELECT model_id, count(*) AS approved_default_count
FROM public.production_versions
WHERE status='approved' AND is_default=true
GROUP BY model_id
HAVING count(*) > 1;

SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('product_bom_versions','manufacturing_routing_versions','product_design_versions','production_versions')
  AND column_name IN ('status','model_id','effective_from','effective_to','approved_by','approved_at','updated_at','design_version_id','bom_version_id','routing_version_id','is_default')
ORDER BY table_name, ordinal_position;

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname='public'
  AND tablename IN ('product_bom_versions','manufacturing_routing_versions','product_design_versions','production_versions')
ORDER BY tablename, policyname;
