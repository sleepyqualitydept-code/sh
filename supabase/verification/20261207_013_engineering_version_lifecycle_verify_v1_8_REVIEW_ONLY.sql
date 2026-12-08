-- Sleepee v1.8.7 engineering version lifecycle verification. READ ONLY.
DO $$
DECLARE v_fn text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text)',
    'public.sleepee_v23_transition_design_version(uuid,text,date,date,text)',
    'public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text)',
    'public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text)'
  ] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_MISSING_FUNCTION: %', v_fn; END IF;
  END LOOP;

  IF to_regclass('public.uq_sleepee_v23_production_version_single_default') IS NULL THEN
    RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_MISSING_DEFAULT_INDEX';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v23_design_version_lifecycle' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_MISSING_DESIGN_GUARD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v23_production_version_lifecycle' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_MISSING_PRODUCTION_GUARD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v23_design_layer_draft_only' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_sleepee_v23_design_asset_draft_only' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_MISSING_DESIGN_CHILD_GUARD';
  END IF;
  IF has_table_privilege('authenticated','public.product_bom_versions','UPDATE')
     OR has_table_privilege('authenticated','public.product_bom_versions','DELETE')
     OR has_table_privilege('authenticated','public.manufacturing_routing_versions','UPDATE')
     OR has_table_privilege('authenticated','public.manufacturing_routing_versions','DELETE')
     OR has_table_privilege('authenticated','public.product_design_versions','UPDATE')
     OR has_table_privilege('authenticated','public.product_design_versions','DELETE')
     OR has_table_privilege('authenticated','public.production_versions','UPDATE')
     OR has_table_privilege('authenticated','public.production_versions','DELETE') THEN
    RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_DIRECT_HEADER_DML_STILL_GRANTED';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid IN (
      to_regprocedure('public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text)'),
      to_regprocedure('public.sleepee_v23_transition_design_version(uuid,text,date,date,text)'),
      to_regprocedure('public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text)'),
      to_regprocedure('public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text)')
    ) AND has_function_privilege('anon',p.oid,'EXECUTE')
  ) THEN RAISE EXCEPTION 'ENGINEERING_LIFECYCLE_VERIFY_ANON_EXECUTE_GRANTED'; END IF;
END $$;

SELECT 'engineering_lifecycle' AS verification,
       count(*) FILTER (WHERE to_regprocedure(signature) IS NOT NULL) AS available_rpc_count,
       4 AS expected_rpc_count
FROM (VALUES
  ('public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text)'),
  ('public.sleepee_v23_transition_design_version(uuid,text,date,date,text)'),
  ('public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text)'),
  ('public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text)')
) AS functions(signature);

SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname='public'
  AND policyname LIKE 'sleepee_v23_%'
ORDER BY tablename, policyname;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname='public' AND indexname='uq_sleepee_v23_production_version_single_default';
