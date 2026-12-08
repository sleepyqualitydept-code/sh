-- SLEEPEE PHASE 2: STAGING DATABASE INVENTORY (READ ONLY)
-- Run ONLY in the dedicated Supabase STAGING project's SQL Editor.
-- This script performs catalog SELECTs only. It does not create, alter, or delete objects.
BEGIN TRANSACTION READ ONLY;

-- 1. Server identity and PostgreSQL version.
SELECT current_database() AS database_name,
       current_user AS executing_role,
       current_setting('server_version') AS postgres_version,
       now() AS inspected_at;

-- 2. Installed extensions.
SELECT extname, extversion, n.nspname AS extension_schema
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY extname;

-- 3. Application schemas.
SELECT schema_name
FROM information_schema.schemata
WHERE schema_name NOT IN ('pg_catalog','information_schema')
  AND schema_name NOT LIKE 'pg_toast%'
ORDER BY schema_name;

-- 4. Tables and approximate row estimates in public/storage/auth.
SELECT n.nspname AS schema_name,
       c.relname AS object_name,
       CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'partitioned_table'
         WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized_view' WHEN 'f' THEN 'foreign_table'
         ELSE c.relkind::text END AS object_type,
       c.reltuples::bigint AS estimated_rows,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public','storage','auth')
  AND c.relkind IN ('r','p','v','m','f')
ORDER BY n.nspname, c.relname;

-- 5. Public table columns, types, nullability and defaults.
SELECT table_schema, table_name, ordinal_position, column_name,
       data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

-- 6. RLS policies.
SELECT schemaname, tablename, policyname, permissive, roles,
       cmd, qual, with_check
FROM pg_policies
WHERE schemaname IN ('public','storage')
ORDER BY schemaname, tablename, policyname;

-- 7. Functions/RPCs and security attributes.
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       p.prosecdef AS security_definer,
       p.provolatile AS volatility,
       p.proconfig AS function_settings
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','storage')
ORDER BY n.nspname, p.proname, identity_arguments;

-- 8. Triggers on application tables.
SELECT event_object_schema, event_object_table, trigger_name,
       action_timing, event_manipulation, action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'public'
ORDER BY event_object_table, trigger_name, event_manipulation;

-- 9. Storage buckets (metadata only; no object contents).
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY name;

-- 10. Realtime publications and their table membership.
SELECT p.pubname, n.nspname AS schema_name, c.relname AS table_name
FROM pg_publication p
LEFT JOIN pg_publication_rel pr ON pr.prpubid = p.oid
LEFT JOIN pg_class c ON c.oid = pr.prrelid
LEFT JOIN pg_namespace n ON n.oid = c.relnamespace
ORDER BY p.pubname, n.nspname, c.relname;

-- 11. Supabase migration history, if the history table exists.
SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_history_table;
-- If the preceding result is non-NULL, run this separately to inspect applied versions:
-- SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;

ROLLBACK;
