-- Read-only verification for v1.8.4 inventory execution controls.
SELECT p.proname, p.prosecdef,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_can_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN (
  'sleepee_v20_reserve_inventory','sleepee_v20_issue_reserved_material',
  'sleepee_v20_transfer_inventory','sleepee_v20_record_inventory_count'
)
ORDER BY p.proname;

SELECT c.relname,c.relrowsecurity,tg.tgname,tg.tgenabled
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_trigger tg ON tg.tgrelid=c.oid AND NOT tg.tgisinternal
WHERE n.nspname='public' AND c.relname='inventory_transactions';

SELECT policyname,cmd,roles
FROM pg_policies
WHERE schemaname='public' AND tablename IN ('inventory_transactions','inventory_reservations')
ORDER BY tablename,policyname;

SELECT
  has_table_privilege('authenticated','public.inventory_transactions','INSERT') AS authenticated_can_insert_inventory_ledger,
  has_table_privilege('authenticated','public.inventory_transactions','UPDATE') AS authenticated_can_update_inventory_ledger,
  has_table_privilege('authenticated','public.inventory_transactions','DELETE') AS authenticated_can_delete_inventory_ledger,
  has_table_privilege('authenticated','public.inventory_reservations','INSERT') AS authenticated_can_insert_reservations,
  has_table_privilege('authenticated','public.inventory_reservations','UPDATE') AS authenticated_can_update_reservations,
  has_table_privilege('authenticated','public.inventory_reservations','DELETE') AS authenticated_can_delete_reservations;
