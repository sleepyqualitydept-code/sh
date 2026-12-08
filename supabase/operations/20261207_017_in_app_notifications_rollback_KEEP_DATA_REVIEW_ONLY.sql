-- Rollback for Migration 017. Preserves notification rows; disables event generation and read RPCs.
-- REVIEW_ONLY: review dependencies and take a backup before execution on Staging.
BEGIN;
DROP TRIGGER IF EXISTS trg_sleepee_notify_warranty_activations ON public.warranty_activations;
DROP TRIGGER IF EXISTS trg_sleepee_notify_production_orders ON public.production_orders;
DROP TRIGGER IF EXISTS trg_sleepee_notify_service_cases ON public.service_cases;
DROP TRIGGER IF EXISTS trg_sleepee_notify_replacements ON public.replacement_requests;
DROP TRIGGER IF EXISTS trg_sleepee_notify_print_jobs ON public.print_jobs;
DROP FUNCTION IF EXISTS public.sleepee_v111_enqueue_notification_events();
DROP FUNCTION IF EXISTS public.sleepee_v111_mark_notification_read(uuid);
DROP FUNCTION IF EXISTS public.sleepee_v111_mark_all_notifications_read();
-- Table, RLS and rows are retained intentionally for recovery/review.
COMMIT;
