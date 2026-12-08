-- Optional rollback for v1.12.4: removes only the read-only report RPC. No data is deleted.
-- Review against the live function definition and dependants before use.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.sleepee_v29_get_production_material_reconciliation(uuid)') IS NULL THEN
  RAISE NOTICE 'SLEEPEE_V29_024_ROLLBACK_NOT_REQUIRED: report RPC is absent';
 END IF;
END $$;
DROP FUNCTION IF EXISTS public.sleepee_v29_get_production_material_reconciliation(uuid);
COMMIT;
