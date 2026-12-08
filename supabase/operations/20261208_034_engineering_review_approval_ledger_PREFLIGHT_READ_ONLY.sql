-- READ ONLY preflight for proposed migration 034. Run on Staging before applying migration.
SELECT
  to_regprocedure('public.get_current_user_role()') IS NOT NULL AS role_helper_exists,
  to_regprocedure('auth.uid()') IS NOT NULL AS auth_uid_exists,
  to_regclass('public.engineering_review_queue') IS NULL AS queue_table_not_yet_present,
  to_regclass('public.engineering_review_decision_events') IS NULL AS event_table_not_yet_present,
  to_regclass('public.product_bom_versions') IS NOT NULL AS bom_contract_present,
  to_regclass('public.manufacturing_routing_versions') IS NOT NULL AS routing_contract_present;

-- Expected number of frozen review items in the bundled source queue.
SELECT 393::integer AS expected_source_queue_rows;
