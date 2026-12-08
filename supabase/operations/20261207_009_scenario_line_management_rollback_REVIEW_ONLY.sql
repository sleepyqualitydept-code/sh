-- Scoped rollback: removes only the v1.8.3 scenario-line RPC.
-- It does not delete scenario headers, lines, snapshots, or audit records.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v19_analyze_scenario_machine_options(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v19_add_scenario_line(uuid,jsonb);
COMMIT;
