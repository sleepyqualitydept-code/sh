-- ============================================================================
-- SLEEPEE REALTIME PUBLICATION — v1.7.0-rc.2 CONSOLIDATED CANDIDATE
-- REVIEW ONLY. Do not execute until the live Supabase schema/publication is inspected
-- and the owner approves the complete migration set.
-- Intended after 001 foundation, 002 runtime contracts, and 003 authorization.
-- Additive and idempotent: only adds the app tables already subscribed to by App.tsx.
-- No data changes, no DROP/TRUNCATE, and no broad publication.
-- ============================================================================
begin;

do $$
declare
  v_table text;
  v_tables text[] := array[
    'production_orders',
    'production_batches',
    'service_cases',
    'replacement_requests',
    'serial_numbers'
  ];
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'SLEEPEE_REALTIME_PREFLIGHT_FAILED: Supabase publication supabase_realtime does not exist. Inspect the target project; do not create a replacement publication blindly.';
  end if;

  foreach v_table in array v_tables loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'SLEEPEE_REALTIME_PREFLIGHT_FAILED: expected table public.% is missing. Apply/reconcile the reviewed foundation first.', v_table;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

commit;
-- END REVIEW ONLY. Verify membership and RLS for each role after approved deployment.
