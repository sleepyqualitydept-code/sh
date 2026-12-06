-- SLEEPEE REALTIME PUBLICATION VERIFICATION — READ ONLY
-- Run only after the approved Realtime publication migration has been deployed.
select
  expected.table_name,
  to_regclass(format('public.%I', expected.table_name)) is not null as table_exists,
  exists (
    select 1
    from pg_publication_tables p
    where p.pubname = 'supabase_realtime'
      and p.schemaname = 'public'
      and p.tablename = expected.table_name
  ) as in_supabase_realtime,
  coalesce(c.relrowsecurity, false) as rls_enabled
from (values
  ('production_orders'),
  ('production_batches'),
  ('service_cases'),
  ('replacement_requests'),
  ('serial_numbers')
) as expected(table_name)
left join pg_class c on c.oid = to_regclass(format('public.%I', expected.table_name))
order by expected.table_name;

-- The expected result is 5 existing tables with RLS enabled and Realtime membership true.
-- This query does not test user-role visibility; run role-by-role tests separately.
