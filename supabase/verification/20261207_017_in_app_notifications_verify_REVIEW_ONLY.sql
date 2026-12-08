-- Read-only verification for Sleepee v1.11 Migration 017.
SELECT
  to_regclass('public.sleepee_notifications') IS NOT NULL AS notification_table_present,
  to_regprocedure('public.sleepee_v111_mark_notification_read(uuid)') IS NOT NULL AS mark_read_rpc_present,
  to_regprocedure('public.sleepee_v111_mark_all_notifications_read()') IS NOT NULL AS mark_all_read_rpc_present,
  to_regprocedure('public.sleepee_v111_enqueue_notification_events()') IS NOT NULL AS enqueue_trigger_function_present,
  has_table_privilege('anon','public.sleepee_notifications','SELECT') AS anon_can_read_notifications,
  has_table_privilege('authenticated','public.sleepee_notifications','SELECT') AS authenticated_can_query_notifications,
  has_function_privilege('anon','public.sleepee_v111_mark_notification_read(uuid)','EXECUTE') AS anon_can_mark_read,
  has_function_privilege('authenticated','public.sleepee_v111_mark_notification_read(uuid)','EXECUTE') AS authenticated_can_mark_read;

SELECT event_object_table, trigger_name, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_schema='public'
  AND trigger_name IN (
    'trg_sleepee_notify_warranty_activations',
    'trg_sleepee_notify_production_orders',
    'trg_sleepee_notify_service_cases',
    'trg_sleepee_notify_replacements',
    'trg_sleepee_notify_print_jobs'
  )
ORDER BY event_object_table, trigger_name, event_manipulation;

SELECT policyname, cmd, qual
FROM pg_policies
WHERE schemaname='public' AND tablename='sleepee_notifications';

SELECT count(*) AS notifications_total,
       count(*) FILTER (WHERE read_at IS NULL) AS notifications_unread
FROM public.sleepee_notifications;
