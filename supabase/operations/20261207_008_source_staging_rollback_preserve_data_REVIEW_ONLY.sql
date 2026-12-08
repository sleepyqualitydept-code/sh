-- Preserve-data rollback for source staging. This does not delete source rows.
-- It renames the schema and revokes application access. Restore by renaming it back.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='sleepee_import_staging') THEN RAISE EXCEPTION 'SOURCE_STAGING_SCHEMA_NOT_FOUND'; END IF;
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='sleepee_import_staging_rollback_20261207') THEN RAISE EXCEPTION 'SOURCE_STAGING_ROLLBACK_SCHEMA_ALREADY_EXISTS'; END IF;
END $$;
ALTER SCHEMA sleepee_import_staging RENAME TO sleepee_import_staging_rollback_20261207;
REVOKE ALL ON SCHEMA sleepee_import_staging_rollback_20261207 FROM PUBLIC,anon,authenticated;
COMMIT;
-- Source records remain intact in sleepee_import_staging_rollback_20261207.
