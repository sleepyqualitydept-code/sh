-- Function-only rollback for proposed migration 011. No staging/source/business rows are modified.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v21_get_source_quality_rows(text,text,text,integer,integer);
DROP FUNCTION IF EXISTS public.sleepee_v21_get_source_quality_summary();
COMMIT;
