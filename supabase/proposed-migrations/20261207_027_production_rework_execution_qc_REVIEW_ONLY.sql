-- Sleepee v1.13.0: controlled rework execution and QC disposition ledger.
-- REVIEW_ONLY: inspect schema/roles and apply to Staging only after approval.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_defect_dispositions') IS NULL OR to_regclass('public.production_stage_events') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V30_027_PREFLIGHT_FAILED: v1.12.8/v1.12.5 dependencies missing';
 END IF;
 IF to_regclass('public.production_rework_events') IS NOT NULL THEN RAISE EXCEPTION 'SLEEPEE_V30_027_ALREADY_PRESENT'; END IF;
END $$;
CREATE TABLE public.production_rework_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 disposition_id uuid NOT NULL REFERENCES public.production_defect_dispositions(id) ON DELETE RESTRICT,
 event_type text NOT NULL CHECK(event_type IN ('executed','qc_accepted','qc_rejected')),
 quantity integer NOT NULL CHECK(quantity > 0),
 notes text NOT NULL CHECK(length(trim(notes)) BETWEEN 3 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sleepee_v30_rework_events_disposition ON public.production_rework_events(disposition_id,event_type,created_at);
CREATE OR REPLACE FUNCTION public.sleepee_v30_reject_rework_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRODUCTION_REWORK_EVENT_IMMUTABLE: rework/QC events are append-only'; END; $$;
CREATE TRIGGER trg_sleepee_v30_rework_event_immutable BEFORE UPDATE OR DELETE ON public.production_rework_events FOR EACH ROW EXECUTE FUNCTION public.sleepee_v30_reject_rework_event_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v30_reject_rework_event_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_rework_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v30_rework_events_select ON public.production_rework_events FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_rework_events TO authenticated;

CREATE OR REPLACE FUNCTION public.sleepee_v30_record_rework_execution(p_disposition_id uuid,p_quantity integer,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_disp public.production_defect_dispositions%ROWTYPE; v_done integer; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_disposition_id IS NULL OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PRODUCTION_REWORK_INPUT_INVALID'; END IF;
 SELECT * INTO v_disp FROM public.production_defect_dispositions WHERE id=p_disposition_id AND disposition='rework_required' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_REWORK_DISPOSITION_NOT_FOUND'; END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_done FROM public.production_rework_events WHERE disposition_id=p_disposition_id AND event_type='executed';
 IF v_done+p_quantity>v_disp.quantity THEN RAISE EXCEPTION 'PRODUCTION_REWORK_EXCEEDS_DISPOSITION_QUANTITY'; END IF;
 INSERT INTO public.production_rework_events(disposition_id,event_type,quantity,notes,created_by) VALUES(p_disposition_id,'executed',p_quantity,trim(p_notes),auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('production_rework_events',v_id,'INSERT',jsonb_build_object('disposition_id',p_disposition_id,'event_type','executed','quantity',p_quantity,'notes',trim(p_notes)),auth.uid());
 RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.sleepee_v30_record_rework_qc(p_disposition_id uuid,p_result text,p_quantity integer,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_disp public.production_defect_dispositions%ROWTYPE; v_executed integer; v_inspected integer; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_disposition_id IS NULL OR p_result NOT IN ('qc_accepted','qc_rejected') OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PRODUCTION_REWORK_QC_INPUT_INVALID'; END IF;
 SELECT * INTO v_disp FROM public.production_defect_dispositions WHERE id=p_disposition_id AND disposition='rework_required' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_REWORK_DISPOSITION_NOT_FOUND'; END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_executed FROM public.production_rework_events WHERE disposition_id=p_disposition_id AND event_type='executed';
 SELECT coalesce(sum(quantity),0)::integer INTO v_inspected FROM public.production_rework_events WHERE disposition_id=p_disposition_id AND event_type IN ('qc_accepted','qc_rejected');
 IF v_inspected+p_quantity>v_executed THEN RAISE EXCEPTION 'PRODUCTION_REWORK_QC_EXCEEDS_EXECUTED_UNINSPECTED_QUANTITY'; END IF;
 INSERT INTO public.production_rework_events(disposition_id,event_type,quantity,notes,created_by) VALUES(p_disposition_id,p_result,p_quantity,trim(p_notes),auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by) VALUES('production_rework_events',v_id,'INSERT',jsonb_build_object('disposition_id',p_disposition_id,'event_type',p_result,'quantity',p_quantity,'notes',trim(p_notes)),auth.uid());
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v30_record_rework_execution(uuid,integer,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.sleepee_v30_record_rework_qc(uuid,text,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v30_record_rework_execution(uuid,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sleepee_v30_record_rework_qc(uuid,text,integer,text) TO authenticated;
COMMIT;
