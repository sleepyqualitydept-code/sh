-- Read-only preflight for Sleepee v1.11 Migration 017.
SELECT to_regclass('public.profiles') AS profiles_table,
       to_regclass('public.user_roles') AS user_roles_table,
       to_regclass('public.production_orders') AS production_orders_table,
       to_regclass('public.service_cases') AS service_cases_table,
       to_regclass('public.replacement_requests') AS replacement_requests_table,
       to_regclass('public.print_jobs') AS print_jobs_table,
       to_regprocedure('auth.uid()') AS auth_uid_function;

SELECT role_name, count(*) AS assigned_users
FROM public.user_roles
GROUP BY role_name
ORDER BY role_name;

SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname='supabase_realtime' AND schemaname='public'
ORDER BY tablename;


SELECT to_regclass('public.warranty_activations') AS warranty_activations_source;
