-- Sleepee v2.0.5: department material shortage reporting and receipt ceiling.
-- Additive extension to Migration 031. A shortage is a custody variance only; it does not post inventory adjustment or scrap. REVIEW_ONLY: do not apply to production without Staging validation and owner approval.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.material_pick_tickets') IS NULL
     OR to_regclass('public.material_department_custody_events') IS NULL
     OR to_regclass('public.audit_logs') IS NULL
     OR to_regprocedure('public.get_current_user_role()') IS NULL
     OR to_regprocedure('public.sleepee_v202_receive_material_at_department(uuid,numeric,text)') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V205_032_PREFLIGHT_FAILED: Migration 031 objects are missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='material_pick_tickets' AND column_name='quantity_short_reported'
  ) OR to_regprocedure('public.sleepee_v205_report_department_material_shortage(uuid,numeric,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V205_032_ALREADY_PRESENT';
  END IF;
END $$;

ALTER TABLE public.material_pick_tickets
  ADD COLUMN quantity_short_reported numeric(16,5) NOT NULL DEFAULT 0;
ALTER TABLE public.material_pick_tickets
  ADD CONSTRAINT material_pick_tickets_shortage_nonnegative CHECK (quantity_short_reported >= 0),
  ADD CONSTRAINT material_pick_tickets_received_plus_shortage_ceiling
    CHECK (quantity_received + quantity_short_reported <= quantity_dispatched);

CREATE OR REPLACE FUNCTION public.sleepee_v205_report_department_material_shortage(
  p_ticket_id uuid,
  p_quantity numeric,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_ticket public.material_pick_tickets%ROWTYPE;
  v_event_id uuid;
  v_notes text;
  v_remaining numeric;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  v_notes := trim(coalesce(p_notes,''));
  IF p_ticket_id IS NULL OR p_quantity IS NULL OR p_quantity <= 0
     OR p_quantity::text IN ('NaN','Infinity','-Infinity')
     OR p_quantity <> round(p_quantity,5)
     OR length(v_notes) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'DEPARTMENT_SHORTAGE_INPUT_INVALID: quantity must be positive, finite and limited to five decimals';
  END IF;

  SELECT * INTO v_ticket
  FROM public.material_pick_tickets
  WHERE id=p_ticket_id
  FOR UPDATE;
  IF NOT FOUND OR v_ticket.status NOT IN ('dispatched','partially_received') THEN
    RAISE EXCEPTION 'DEPARTMENT_SHORTAGE_TICKET_NOT_OPEN';
  END IF;
  v_remaining := v_ticket.quantity_dispatched - v_ticket.quantity_received - v_ticket.quantity_short_reported;
  IF p_quantity > v_remaining THEN
    RAISE EXCEPTION 'DEPARTMENT_SHORTAGE_EXCEEDS_UNRECONCILED_CUSTODY';
  END IF;

  INSERT INTO public.material_department_custody_events(ticket_id,event_type,department_code,quantity,notes)
  VALUES(v_ticket.id,'shortage_reported',v_ticket.department_code,p_quantity,v_notes)
  RETURNING id INTO v_event_id;

  UPDATE public.material_pick_tickets
  SET quantity_short_reported=quantity_short_reported+p_quantity
  WHERE id=v_ticket.id;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  VALUES(
    'material_pick_tickets',v_ticket.id,'SHORTAGE_REPORTED',
    jsonb_build_object('quantity_short_reported',v_ticket.quantity_short_reported),
    jsonb_build_object('quantity_short_reported',v_ticket.quantity_short_reported+p_quantity,'event_id',v_event_id,'department_code',v_ticket.department_code),
    auth.uid()
  );
  RETURN v_event_id;
END;
$$;

-- Receipt can only consume the quantity not already received or explicitly reported short.
CREATE OR REPLACE FUNCTION public.sleepee_v202_receive_material_at_department(p_ticket_id uuid,p_quantity numeric,p_notes text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_ticket public.material_pick_tickets%ROWTYPE;
  v_event_id uuid;
  v_notes text;
BEGIN
  IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN
    RAISE EXCEPTION 'SLEEPEE_FORBIDDEN';
  END IF;
  v_notes:=trim(coalesce(p_notes,''));
  IF p_ticket_id IS NULL OR p_quantity IS NULL OR p_quantity<=0
     OR p_quantity::text IN ('NaN','Infinity','-Infinity')
     OR p_quantity<>round(p_quantity,5)
     OR length(v_notes) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'DEPARTMENT_RECEIPT_INPUT_INVALID';
  END IF;

  SELECT * INTO v_ticket FROM public.material_pick_tickets WHERE id=p_ticket_id FOR UPDATE;
  IF NOT FOUND OR v_ticket.status NOT IN ('dispatched','partially_received') THEN
    RAISE EXCEPTION 'DEPARTMENT_RECEIPT_NOT_OPEN';
  END IF;
  IF p_quantity > v_ticket.quantity_dispatched-v_ticket.quantity_received-v_ticket.quantity_short_reported THEN
    RAISE EXCEPTION 'DEPARTMENT_RECEIPT_EXCEEDS_UNRECONCILED_CUSTODY';
  END IF;

  INSERT INTO public.material_department_custody_events(ticket_id,event_type,department_code,quantity,notes)
  VALUES(v_ticket.id,'received',v_ticket.department_code,p_quantity,v_notes)
  RETURNING id INTO v_event_id;

  UPDATE public.material_pick_tickets
  SET quantity_received=quantity_received+p_quantity,
      status=CASE WHEN quantity_received+p_quantity>=quantity_dispatched THEN 'received' ELSE 'partially_received' END,
      received_at=CASE WHEN quantity_received+p_quantity>=quantity_dispatched THEN now() ELSE received_at END
  WHERE id=v_ticket.id;

  INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  VALUES('material_pick_tickets',v_ticket.id,'RECEIVE',jsonb_build_object(
    'receipt_event_id',v_event_id,'quantity',p_quantity,'department_code',v_ticket.department_code,
    'quantity_short_reported',v_ticket.quantity_short_reported
  ),auth.uid());
  RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleepee_v205_report_department_material_shortage(uuid,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v202_receive_material_at_department(uuid,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v205_report_department_material_shortage(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v202_receive_material_at_department(uuid,numeric,text) TO authenticated;
COMMIT;
