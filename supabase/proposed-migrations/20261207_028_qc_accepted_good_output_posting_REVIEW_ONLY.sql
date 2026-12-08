-- Sleepee v1.13.1: explicit, idempotent posting of QC-accepted rework to good output.
-- REVIEW_ONLY: inspect and apply to Staging only after approval.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_rework_events') IS NULL OR to_regclass('public.production_stage_events') IS NULL OR to_regclass('public.production_defect_dispositions') IS NULL OR to_regclass('public.audit_logs') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V31_028_PREFLIGHT_FAILED: v1.13.0 production rework/QC dependencies missing';
 END IF;
 IF to_regclass('public.production_qc_good_output_posts') IS NOT NULL THEN RAISE EXCEPTION 'SLEEPEE_V31_028_ALREADY_PRESENT'; END IF;
END $$;
CREATE TABLE public.production_qc_good_output_posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 qc_event_id uuid NOT NULL UNIQUE REFERENCES public.production_rework_events(id) ON DELETE RESTRICT,
 good_output_event_id uuid NOT NULL UNIQUE REFERENCES public.production_stage_events(id) ON DELETE RESTRICT,
 posted_quantity integer NOT NULL CHECK(posted_quantity > 0),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.sleepee_v31_reject_qc_post_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRODUCTION_QC_POST_IMMUTABLE: posting ledger is append-only'; END; $$;
CREATE TRIGGER trg_sleepee_v31_qc_post_immutable BEFORE UPDATE OR DELETE ON public.production_qc_good_output_posts FOR EACH ROW EXECUTE FUNCTION public.sleepee_v31_reject_qc_post_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v31_reject_qc_post_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_qc_good_output_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v31_qc_posts_select ON public.production_qc_good_output_posts FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_qc_good_output_posts TO authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v31_post_qc_accepted_good_output(p_qc_event_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_qc public.production_rework_events%ROWTYPE; v_disp public.production_defect_dispositions%ROWTYPE; v_defect public.production_stage_events%ROWTYPE; v_batch_line public.production_batch_lines%ROWTYPE; v_good_total integer; v_new_event uuid; v_post uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_qc_event_id IS NULL THEN RAISE EXCEPTION 'PRODUCTION_QC_POST_INPUT_INVALID'; END IF;
 SELECT * INTO v_qc FROM public.production_rework_events WHERE id=p_qc_event_id AND event_type='qc_accepted' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_QC_ACCEPTED_EVENT_NOT_FOUND'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_qc_good_output_posts WHERE qc_event_id=v_qc.id) THEN RAISE EXCEPTION 'PRODUCTION_QC_ACCEPTANCE_ALREADY_POSTED'; END IF;
 SELECT * INTO v_disp FROM public.production_defect_dispositions WHERE id=v_qc.disposition_id AND disposition='rework_required' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_REWORK_DISPOSITION_NOT_FOUND'; END IF;
 SELECT * INTO v_defect FROM public.production_stage_events WHERE id=v_disp.defect_event_id AND event_type='defect';
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORIGINAL_DEFECT_EVENT_NOT_FOUND'; END IF;
 SELECT * INTO v_batch_line FROM public.production_batch_lines WHERE id=v_defect.batch_line_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_BATCH_LINE_NOT_FOUND'; END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_good_total FROM public.production_stage_events WHERE batch_line_id=v_batch_line.id AND routing_step_id=v_defect.routing_step_id AND event_type='good_output';
 IF v_good_total + v_qc.quantity > v_batch_line.quantity THEN RAISE EXCEPTION 'PRODUCTION_QC_GOOD_OUTPUT_EXCEEDS_BATCH_ALLOCATION'; END IF;
 INSERT INTO public.production_stage_events(batch_id,batch_line_id,production_order_line_id,routing_step_id,event_type,quantity,notes,created_by)
 VALUES(v_defect.batch_id,v_defect.batch_line_id,v_defect.production_order_line_id,v_defect.routing_step_id,'good_output',v_qc.quantity,'QC accepted rework; source QC event '||v_qc.id::text,auth.uid()) RETURNING id INTO v_new_event;
 INSERT INTO public.production_qc_good_output_posts(qc_event_id,good_output_event_id,posted_quantity,created_by)
 VALUES(v_qc.id,v_new_event,v_qc.quantity,auth.uid()) RETURNING id INTO v_post;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_qc_good_output_posts',v_post,'INSERT',jsonb_build_object('qc_event_id',v_qc.id,'good_output_event_id',v_new_event,'quantity',v_qc.quantity,'batch_line_id',v_defect.batch_line_id,'routing_step_id',v_defect.routing_step_id),auth.uid());
 RETURN v_new_event;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v31_post_qc_accepted_good_output(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v31_post_qc_accepted_good_output(uuid) TO authenticated;
COMMIT;
