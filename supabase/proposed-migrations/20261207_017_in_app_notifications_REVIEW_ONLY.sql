-- Sleepee v1.11 additive in-app notification center.
-- REVIEW_ONLY: run on isolated Supabase Staging only after live-schema preflight.
-- Notifications contain operational identifiers/status only; never customer PII.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.production_orders') IS NULL
     OR to_regclass('public.service_cases') IS NULL
     OR to_regclass('public.replacement_requests') IS NULL
     OR to_regclass('public.print_jobs') IS NULL
     OR to_regclass('public.warranty_activations') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V111_PREFLIGHT_FAILED: required profile, role, event or auth objects are missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema='public' AND table_name='sleepee_notifications'
  ) THEN
    RAISE EXCEPTION 'SLEEPEE_V111_PREFLIGHT_FAILED: public.sleepee_notifications already exists; reconcile before applying';
  END IF;
END $$;

CREATE TABLE public.sleepee_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (notification_type IN ('production_order','service_case','replacement','print_job','warranty_activation')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 500),
  action_path text NOT NULL CHECK (action_path LIKE '/%'),
  source_table text NOT NULL,
  source_record_id uuid NOT NULL,
  event_key text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sleepee_notifications_event_unique UNIQUE(recipient_user_id, source_table, source_record_id, event_key)
);

CREATE INDEX idx_sleepee_notifications_recipient_unread
  ON public.sleepee_notifications(recipient_user_id, created_at DESC)
  WHERE read_at IS NULL;
CREATE INDEX idx_sleepee_notifications_recipient_recent
  ON public.sleepee_notifications(recipient_user_id, created_at DESC);

ALTER TABLE public.sleepee_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sleepee_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sleepee_notifications TO authenticated;

CREATE POLICY sleepee_notifications_select_own
  ON public.sleepee_notifications FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.sleepee_v111_mark_notification_read(p_notification_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_notification_id IS NULL THEN RAISE EXCEPTION 'NOTIFICATION_ID_REQUIRED'; END IF;
  UPDATE public.sleepee_notifications
     SET read_at = COALESCE(read_at, now())
   WHERE id = p_notification_id
     AND recipient_user_id = v_user
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'NOTIFICATION_NOT_FOUND_OR_FORBIDDEN'; END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v111_mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  UPDATE public.sleepee_notifications
     SET read_at = now()
   WHERE recipient_user_id = v_user AND read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.sleepee_v111_enqueue_notification_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_new jsonb := to_jsonb(NEW);
  v_old jsonb;
  v_record_id uuid;
  v_status text;
  v_old_status text;
  v_event_key text;
  v_kind text;
  v_title text;
  v_body text;
  v_path text;
  v_roles text[] := ARRAY['Administrator'];
  v_assignee uuid;
BEGIN
  v_record_id := (v_new->>'id')::uuid;

  IF TG_TABLE_NAME = 'print_jobs' THEN
    v_status := v_new->'job_metadata'->>'status';
    IF TG_OP = 'UPDATE' THEN
      v_old := to_jsonb(OLD);
      v_old_status := v_old->'job_metadata'->>'status';
      IF v_status IS NOT DISTINCT FROM v_old_status THEN RETURN NEW; END IF;
      -- Include event time so a later retry that returns to the same state remains visible.
      v_event_key := 'status:' || COALESCE(v_status, 'unknown') || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS.US');
    ELSE
      v_event_key := 'created';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_status := v_new->>'status';
    v_old_status := v_old->>'status';
    IF TG_TABLE_NAME = 'service_cases'
       AND v_status IS NOT DISTINCT FROM v_old_status
       AND v_new->>'assigned_to' IS DISTINCT FROM v_old->>'assigned_to' THEN
      v_event_key := 'assigned:' || COALESCE(v_new->>'assigned_to', 'unassigned');
    ELSIF v_status IS NOT DISTINCT FROM v_old_status THEN
      RETURN NEW;
    ELSE
      v_event_key := 'status:' || COALESCE(v_status, 'unknown');
    END IF;
  ELSE
    v_status := v_new->>'status';
    v_event_key := 'created';
  END IF;

  IF TG_TABLE_NAME = 'warranty_activations' THEN
    v_kind := 'warranty_activation';
    v_roles := ARRAY['Administrator','Customer Service User','Warranty Manager','Read Only User'];
    v_path := '/warranty/activations';
    v_title := 'Warranty activation recorded';
    v_body := 'A warranty activation event was recorded';
  ELSIF TG_TABLE_NAME = 'production_orders' THEN
    v_kind := 'production_order';
    v_roles := ARRAY['Administrator','Production Manager','Production Operator'];
    v_path := '/production/orders';
    IF TG_OP = 'INSERT' THEN
      v_title := 'Production order created';
      v_body := COALESCE(v_new->>'order_number', 'New production order');
    ELSE
      v_title := 'Production order status changed';
      v_body := COALESCE(v_new->>'order_number', 'Production order') || ': ' || COALESCE(v_old_status,'?') || ' → ' || COALESCE(v_status,'?');
    END IF;
  ELSIF TG_TABLE_NAME = 'service_cases' THEN
    v_kind := 'service_case';
    v_roles := ARRAY['Administrator','Customer Service User'];
    v_path := '/customer-service/cases';
    v_assignee := NULLIF(v_new->>'assigned_to','')::uuid;
    IF TG_OP = 'INSERT' THEN
      v_title := 'New customer service case';
      v_body := COALESCE(v_new->>'case_number', 'New service case');
    ELSIF v_event_key LIKE 'assigned:%' THEN
      v_title := 'Service case assignment changed';
      v_body := COALESCE(v_new->>'case_number', 'Service case') || ': assignment updated';
    ELSE
      v_title := 'Service case status changed';
      v_body := COALESCE(v_new->>'case_number', 'Service case') || ': ' || COALESCE(v_old_status,'?') || ' → ' || COALESCE(v_status,'?');
    END IF;
  ELSIF TG_TABLE_NAME = 'replacement_requests' THEN
    v_kind := 'replacement';
    v_roles := ARRAY['Administrator','Customer Service User'];
    v_path := '/replacement/requests';
    IF TG_OP = 'INSERT' THEN
      v_title := 'Replacement request created';
      v_body := COALESCE(v_new->>'request_number', 'New replacement request');
    ELSE
      v_title := 'Replacement request status changed';
      v_body := COALESCE(v_new->>'request_number', 'Replacement request') || ': ' || COALESCE(v_old_status,'?') || ' → ' || COALESCE(v_status,'?');
    END IF;
  ELSIF TG_TABLE_NAME = 'print_jobs' THEN
    v_kind := 'print_job';
    v_roles := ARRAY['Administrator','Printing Operator','Production Manager','Read Only User'];
    v_path := '/printing/jobs';
    IF TG_OP = 'INSERT' THEN
      v_title := 'New print job queued';
      v_body := COALESCE(v_new->'job_metadata'->>'job_number', 'Print job ' || v_record_id::text);
    ELSE
      v_title := 'Print job status changed';
      v_body := COALESCE(v_new->'job_metadata'->>'job_number', 'Print job ' || v_record_id::text)
        || ': ' || COALESCE(v_old_status,'?') || ' → ' || COALESCE(v_status,'?');
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.sleepee_notifications(
    recipient_user_id, notification_type, title, body, action_path,
    source_table, source_record_id, event_key
  )
  SELECT ur.user_id, v_kind, v_title, v_body, v_path,
         TG_TABLE_NAME, v_record_id, v_event_key
    FROM public.user_roles ur
   WHERE ur.role_name = ANY(v_roles)
     AND ur.user_id IS DISTINCT FROM auth.uid()
  ON CONFLICT (recipient_user_id, source_table, source_record_id, event_key) DO NOTHING;

  IF v_assignee IS NOT NULL AND v_assignee IS DISTINCT FROM auth.uid() THEN
    INSERT INTO public.sleepee_notifications(
      recipient_user_id, notification_type, title, body, action_path,
      source_table, source_record_id, event_key
    ) VALUES (
      v_assignee, v_kind, v_title, v_body, v_path,
      TG_TABLE_NAME, v_record_id, v_event_key
    ) ON CONFLICT (recipient_user_id, source_table, source_record_id, event_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sleepee_notify_warranty_activations
AFTER INSERT ON public.warranty_activations
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v111_enqueue_notification_events();

CREATE TRIGGER trg_sleepee_notify_production_orders
AFTER INSERT OR UPDATE OF status ON public.production_orders
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v111_enqueue_notification_events();

CREATE TRIGGER trg_sleepee_notify_service_cases
AFTER INSERT OR UPDATE OF status, assigned_to ON public.service_cases
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v111_enqueue_notification_events();

CREATE TRIGGER trg_sleepee_notify_replacements
AFTER INSERT OR UPDATE OF status ON public.replacement_requests
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v111_enqueue_notification_events();

CREATE TRIGGER trg_sleepee_notify_print_jobs
AFTER INSERT OR UPDATE OF job_metadata ON public.print_jobs
FOR EACH ROW EXECUTE FUNCTION public.sleepee_v111_enqueue_notification_events();

REVOKE ALL ON FUNCTION public.sleepee_v111_mark_notification_read(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v111_mark_all_notifications_read() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sleepee_v111_enqueue_notification_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v111_mark_notification_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v111_mark_all_notifications_read() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
        WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sleepee_notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sleepee_notifications;
  END IF;
END $$;

COMMIT;
