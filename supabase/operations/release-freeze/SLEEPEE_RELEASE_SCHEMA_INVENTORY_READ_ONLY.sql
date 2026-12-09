-- SLEEPEE — release schema inventory (READ ONLY)
-- Purpose: capture the exact target Supabase database state before producing
-- one consolidated, idempotent, target-specific deployment migration.
-- Reads PostgreSQL catalog metadata only. It does not read customer or
-- production rows and makes no persistent schema/data changes.
-- Run in the SQL Editor of the exact Supabase project intended for Sleepee.
-- Export/copy the single JSON result as evidence. Do not run proposed SQL
-- until this inventory, a verified backup/restore point and Staging exist.

BEGIN TRANSACTION READ ONLY;

WITH
tracked_schemas AS (
  SELECT unnest(ARRAY['public', 'storage']::name[]) AS schema_name
),
database_objects AS (
  SELECT
    c.oid,
    n.nspname AS schema_name,
    c.relname AS object_name,
    c.relkind,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS rls_forced,
    pg_get_userbyid(c.relowner) AS owner_name
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
),
objects_json AS (
  SELECT jsonb_build_object(
    'schema', schema_name,
    'name', object_name,
    'kind', CASE relkind
      WHEN 'r' THEN 'table'
      WHEN 'p' THEN 'partitioned_table'
      WHEN 'v' THEN 'view'
      WHEN 'm' THEN 'materialized_view'
      WHEN 'f' THEN 'foreign_table'
      ELSE relkind::text END,
    'owner', owner_name,
    'rls_enabled', rls_enabled,
    'rls_forced', rls_forced,
    'columns', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', a.attname,
        'type', format_type(a.atttypid, a.atttypmod),
        'nullable', NOT a.attnotnull,
        'default', pg_get_expr(ad.adbin, ad.adrelid),
        'identity', NULLIF(a.attidentity, ''),
        'generated', NULLIF(a.attgenerated, '')
      ) ORDER BY a.attnum)
      FROM pg_attribute a
      LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
      WHERE a.attrelid = oid AND a.attnum > 0 AND NOT a.attisdropped
    ), '[]'::jsonb)
  ) AS item
  FROM database_objects
),
constraints AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'table', c.conrelid::regclass::text,
    'name', c.conname,
    'type', CASE c.contype
      WHEN 'p' THEN 'primary_key'
      WHEN 'f' THEN 'foreign_key'
      WHEN 'u' THEN 'unique'
      WHEN 'c' THEN 'check'
      WHEN 'x' THEN 'exclusion'
      WHEN 't' THEN 'constraint_trigger'
      ELSE c.contype::text END,
    'definition', pg_get_constraintdef(c.oid, true),
    'validated', c.convalidated,
    'deferrable', c.condeferrable,
    'initially_deferred', c.condeferred
  ) ORDER BY n.nspname, c.conrelid::regclass::text, c.conname) AS data
  FROM pg_constraint c
  JOIN pg_class r ON r.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = r.relnamespace
  JOIN tracked_schemas s ON s.schema_name = n.nspname
),
indexes AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', schemaname,
    'table', tablename,
    'name', indexname,
    'definition', indexdef
  ) ORDER BY schemaname, tablename, indexname) AS data
  FROM pg_indexes
  WHERE schemaname IN ('public', 'storage')
),
policies AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', schemaname,
    'table', tablename,
    'policy', policyname,
    'permissive', permissive,
    'roles', roles,
    'command', cmd,
    'using', qual,
    'with_check', with_check
  ) ORDER BY schemaname, tablename, policyname) AS data
  FROM pg_policies
  WHERE schemaname IN ('public', 'storage')
),
triggers AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'table', t.tgrelid::regclass::text,
    'name', t.tgname,
    'enabled_state', t.tgenabled,
    'definition', pg_get_triggerdef(t.oid, true)
  ) ORDER BY n.nspname, t.tgrelid::regclass::text, t.tgname) AS data
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  WHERE NOT t.tgisinternal
),
functions AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'signature', p.oid::regprocedure::text,
    'kind', CASE p.prokind WHEN 'p' THEN 'procedure' ELSE 'function' END,
    'owner', pg_get_userbyid(p.proowner),
    'language', l.lanname,
    'security_definer', p.prosecdef,
    'leakproof', p.proleakproof,
    'volatility', CASE p.provolatile WHEN 'i' THEN 'immutable' WHEN 's' THEN 'stable' ELSE 'volatile' END,
    'config', p.proconfig,
    'definition', pg_get_functiondef(p.oid),
    'acl', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'grantee', CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,
        'privilege', x.privilege_type,
        'grantable', x.is_grantable
      ) ORDER BY x.grantee, x.privilege_type)
      FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) x
    ), '[]'::jsonb)
  ) ORDER BY n.nspname, p.oid::regprocedure::text) AS data
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_language l ON l.oid = p.prolang
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  WHERE p.prokind IN ('f', 'p')
),
views AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', schemaname,
    'name', viewname,
    'definition', definition
  ) ORDER BY schemaname, viewname) AS data
  FROM pg_views
  WHERE schemaname IN ('public', 'storage')
),
enums AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'type', t.typname,
    'labels', (SELECT jsonb_agg(e.enumlabel ORDER BY e.enumsortorder)
               FROM pg_enum e WHERE e.enumtypid = t.oid)
  ) ORDER BY n.nspname, t.typname) AS data
  FROM pg_type t
  JOIN pg_namespace n ON n.oid = t.typnamespace
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  WHERE t.typtype = 'e'
),
relation_privileges AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'relation', c.relname,
    'relation_kind', c.relkind,
    'grantee', CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,
    'privilege', x.privilege_type,
    'grantable', x.is_grantable
  ) ORDER BY n.nspname, c.relname, x.grantee, x.privilege_type) AS data
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  CROSS JOIN LATERAL aclexplode(COALESCE(
    c.relacl,
    acldefault(CASE WHEN c.relkind = 'S' THEN 'S' ELSE 'r' END, c.relowner)
  )) x
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
),
schema_privileges AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', n.nspname,
    'grantee', CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,
    'privilege', x.privilege_type,
    'grantable', x.is_grantable
  ) ORDER BY n.nspname, x.grantee, x.privilege_type) AS data
  FROM pg_namespace n
  JOIN tracked_schemas s ON s.schema_name = n.nspname
  CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) x
),
default_privileges AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', COALESCE(n.nspname, '(all schemas)'),
    'owner', pg_get_userbyid(d.defaclrole),
    'object_type', d.defaclobjtype,
    'acl', d.defaclacl::text
  ) ORDER BY COALESCE(n.nspname, ''), d.defaclrole, d.defaclobjtype) AS data
  FROM pg_default_acl d
  LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
  WHERE d.defaclnamespace = 0 OR n.nspname IN ('public', 'storage')
),
extensions AS (
  SELECT jsonb_agg(jsonb_build_object(
    'name', e.extname,
    'version', e.extversion,
    'schema', n.nspname
  ) ORDER BY e.extname) AS data
  FROM pg_extension e
  JOIN pg_namespace n ON n.oid = e.extnamespace
),
publications AS (
  SELECT jsonb_agg(jsonb_build_object(
    'publication', pt.pubname,
    'schema', pt.schemaname,
    'table', pt.tablename
  ) ORDER BY pt.pubname, pt.schemaname, pt.tablename) AS data
  FROM pg_publication_tables pt
),
api_roles AS (
  SELECT jsonb_agg(jsonb_build_object(
    'name', rolname,
    'can_login', rolcanlogin,
    'superuser', rolsuper,
    'inherit', rolinherit
  ) ORDER BY rolname) AS data
  FROM pg_roles
  WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator', 'postgres')
),
storage_buckets AS (
  SELECT CASE WHEN to_regclass('storage.buckets') IS NULL THEN NULL ELSE
    (SELECT jsonb_agg(jsonb_build_object(
      'id', id,
      'name', name,
      'public', public,
      'file_size_limit', file_size_limit,
      'allowed_mime_types', allowed_mime_types
    ) ORDER BY id) FROM storage.buckets)
  END AS data
),
migration_history_relations AS (
  SELECT jsonb_agg(jsonb_build_object(
    'schema', schemaname,
    'table', tablename
  ) ORDER BY schemaname, tablename) AS data
  FROM pg_tables
  WHERE tablename ILIKE '%migration%'
)
SELECT jsonb_pretty(jsonb_build_object(
  'inventory_kind', 'SLEEPEE_READ_ONLY_SCHEMA_INVENTORY',
  'generated_at', now(),
  'database', current_database(),
  'current_role', current_user,
  'postgres_version', current_setting('server_version'),
  'transaction_read_only', current_setting('transaction_read_only'),
  'tracked_schemas', ARRAY['public', 'storage'],
  'database_objects', COALESCE((SELECT jsonb_agg(item ORDER BY item->>'schema', item->>'name') FROM objects_json), '[]'::jsonb),
  'constraints', COALESCE((SELECT data FROM constraints), '[]'::jsonb),
  'indexes', COALESCE((SELECT data FROM indexes), '[]'::jsonb),
  'rls_policies', COALESCE((SELECT data FROM policies), '[]'::jsonb),
  'triggers', COALESCE((SELECT data FROM triggers), '[]'::jsonb),
  'functions', COALESCE((SELECT data FROM functions), '[]'::jsonb),
  'views', COALESCE((SELECT data FROM views), '[]'::jsonb),
  'enum_types', COALESCE((SELECT data FROM enums), '[]'::jsonb),
  'relation_privileges', COALESCE((SELECT data FROM relation_privileges), '[]'::jsonb),
  'schema_privileges', COALESCE((SELECT data FROM schema_privileges), '[]'::jsonb),
  'default_privileges', COALESCE((SELECT data FROM default_privileges), '[]'::jsonb),
  'extensions', COALESCE((SELECT data FROM extensions), '[]'::jsonb),
  'realtime_publication_tables', COALESCE((SELECT data FROM publications), '[]'::jsonb),
  'api_roles', COALESCE((SELECT data FROM api_roles), '[]'::jsonb),
  'storage_buckets', (SELECT data FROM storage_buckets),
  'migration_history_relations', COALESCE((SELECT data FROM migration_history_relations), '[]'::jsonb)
)) AS sleepee_schema_inventory;

COMMIT;
