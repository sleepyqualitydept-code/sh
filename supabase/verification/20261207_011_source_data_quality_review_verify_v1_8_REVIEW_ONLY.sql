-- Read-only verification for migration 011. Run after staged migration 008 and 011 in a non-production environment.
SELECT
  to_regprocedure('public.sleepee_v21_get_source_quality_summary()') IS NOT NULL AS summary_rpc_exists,
  to_regprocedure('public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer)') IS NOT NULL AS rows_rpc_exists,
  has_function_privilege('authenticated','public.sleepee_v21_get_source_quality_summary()','EXECUTE') AS authenticated_summary_exec,
  has_function_privilege('authenticated','public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer)','EXECUTE') AS authenticated_rows_exec,
  has_function_privilege('anon','public.sleepee_v21_get_source_quality_summary()','EXECUTE') AS anon_summary_exec,
  has_function_privilege('anon','public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer)','EXECUTE') AS anon_rows_exec;

-- Run as Administrator or Production Manager to validate returned source counts and read-only marker.
SELECT public.sleepee_v21_get_source_quality_summary();
SELECT jsonb_array_length(public.sleepee_v21_get_source_quality_rows('raw_materials','review',NULL,10,0)) AS raw_material_review_sample_count;
SELECT jsonb_array_length(public.sleepee_v21_get_source_quality_rows('bom_components','review',NULL,10,0)) AS bom_review_sample_count;
SELECT jsonb_array_length(public.sleepee_v21_get_source_quality_rows('operating_times','unmapped',NULL,10,0)) AS unmapped_time_sample_count;
