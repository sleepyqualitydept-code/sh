-- Sleepee v1.8.7 lifecycle RPC rollback. REVIEW_ONLY; execute only after owner approval.
-- Intentionally removes only the four new lifecycle RPC endpoints.
-- It DOES NOT restore direct UPDATE/DELETE privileges or remove immutable guards,
-- because doing so would reopen uncontrolled changes to approved engineering versions.
BEGIN;
DROP FUNCTION IF EXISTS public.sleepee_v23_transition_bom_routing(text,uuid,text,date,date,text);
DROP FUNCTION IF EXISTS public.sleepee_v23_transition_design_version(uuid,text,date,date,text);
DROP FUNCTION IF EXISTS public.sleepee_v23_create_production_version(uuid,text,uuid,uuid,uuid,text);
DROP FUNCTION IF EXISTS public.sleepee_v23_transition_production_version(uuid,text,date,date,boolean,text);
COMMIT;
