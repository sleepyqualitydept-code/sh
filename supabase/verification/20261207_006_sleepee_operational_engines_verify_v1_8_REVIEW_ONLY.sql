-- SLEEPEE v1.8 migration 006 — read-only verification.
WITH expected(function_name, identity_args) AS (
  VALUES
    ('sleepee_v18_run_mrp','uuid, text, date'),
    ('sleepee_v18_post_goods_receipt','uuid'),
    ('sleepee_v18_release_inventory_reservation','uuid, numeric, text')
), checks AS (
  SELECT e.function_name,
         to_regprocedure('public.'||e.function_name||'('||e.identity_args||')') IS NOT NULL AS exists,
         CASE WHEN to_regprocedure('public.'||e.function_name||'('||e.identity_args||')') IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS result
  FROM expected e
)
SELECT * FROM checks ORDER BY function_name;

SELECT p.proname AS function_name,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_can_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN (
  'sleepee_v18_run_mrp','sleepee_v18_post_goods_receipt','sleepee_v18_release_inventory_reservation'
) ORDER BY p.proname;

SELECT c.relname AS ledger_table,
       EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal
         AND t.tgname='trg_sleepee_v18_inventory_ledger_no_update') AS append_only_trigger_present
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname='inventory_transactions';
