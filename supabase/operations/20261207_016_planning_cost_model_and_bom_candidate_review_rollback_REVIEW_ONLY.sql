-- Narrow rollback for v1.10 Migration 016. No source data or table rows are deleted.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v110_save_scenario_line_cost_model(uuid,jsonb);
DROP FUNCTION IF EXISTS public.sleepee_v110_get_bom_mapping_candidates(text,integer,integer);
COMMIT;
