-- Function-only rollback for migration 012.
-- It restores no direct write privileges. Re-review the migration/policy model before doing so.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text);
COMMIT;
