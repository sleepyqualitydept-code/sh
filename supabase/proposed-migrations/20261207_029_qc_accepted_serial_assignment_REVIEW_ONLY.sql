-- Sleepee v1.13.2: explicit assignment of already-generated batch serials to QC-accepted rework.
-- REVIEW_ONLY: schema review and isolated Staging rehearsal required; no serial generation.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_qc_good_output_posts') IS NULL OR to_regclass('public.production_rework_events') IS NULL
 OR to_regclass('public.production_defect_dispositions') IS NULL OR to_regclass('public.production_stage_events') IS NULL
 OR to_regclass('public.serial_numbers') IS NULL OR to_regclass('public.production_batch_lines') IS NULL
 OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.audit_logs') IS NULL
 OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V32_029_PREFLIGHT_FAILED: QC posting and serial dependencies missing';
 END IF;
 IF to_regclass('public.production_qc_good_output_serials') IS NOT NULL THEN RAISE EXCEPTION 'SLEEPEE_V32_029_ALREADY_PRESENT'; END IF;
END $$;
CREATE TABLE public.production_qc_good_output_serials (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 qc_event_id uuid NOT NULL REFERENCES public.production_rework_events(id) ON DELETE RESTRICT,
 good_output_event_id uuid NOT NULL REFERENCES public.production_stage_events(id) ON DELETE RESTRICT,
 serial_id uuid NOT NULL UNIQUE REFERENCES public.serial_numbers(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(qc_event_id, serial_id)
);
CREATE INDEX idx_sleepee_v32_qc_serials_event ON public.production_qc_good_output_serials(qc_event_id);
CREATE OR REPLACE FUNCTION public.sleepee_v32_reject_qc_serial_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRODUCTION_QC_SERIAL_LINK_IMMUTABLE'; END; $$;
CREATE TRIGGER trg_sleepee_v32_qc_serial_immutable BEFORE UPDATE OR DELETE ON public.production_qc_good_output_serials FOR EACH ROW EXECUTE FUNCTION public.sleepee_v32_reject_qc_serial_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v32_reject_qc_serial_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_qc_good_output_serials ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v32_qc_serial_select ON public.production_qc_good_output_serials FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_qc_good_output_serials TO authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v32_assign_qc_accepted_serials(p_qc_event_id uuid,p_serial_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_qc public.production_rework_events%ROWTYPE; v_post public.production_qc_good_output_posts%ROWTYPE;
 v_disp public.production_defect_dispositions%ROWTYPE; v_defect public.production_stage_events%ROWTYPE;
 v_line public.production_order_lines%ROWTYPE; v_batch_line public.production_batch_lines%ROWTYPE;
 v_count integer; v_inserted integer;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_qc_event_id IS NULL OR p_serial_ids IS NULL OR cardinality(p_serial_ids)=0 THEN RAISE EXCEPTION 'PRODUCTION_QC_SERIAL_INPUT_INVALID'; END IF;
 IF cardinality(p_serial_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_serial_ids) x) THEN RAISE EXCEPTION 'PRODUCTION_QC_SERIAL_DUPLICATE_INPUT'; END IF;
 SELECT * INTO v_qc FROM public.production_rework_events WHERE id=p_qc_event_id AND event_type='qc_accepted' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_QC_ACCEPTED_EVENT_NOT_FOUND'; END IF;
 SELECT * INTO v_post FROM public.production_qc_good_output_posts WHERE qc_event_id=v_qc.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_QC_GOOD_OUTPUT_NOT_POSTED'; END IF;
 SELECT * INTO v_disp FROM public.production_defect_dispositions WHERE id=v_qc.disposition_id;
 SELECT * INTO v_defect FROM public.production_stage_events WHERE id=v_disp.defect_event_id;
 SELECT * INTO v_batch_line FROM public.production_batch_lines WHERE id=v_defect.batch_line_id FOR UPDATE;
 SELECT * INTO v_line FROM public.production_order_lines WHERE id=v_batch_line.production_order_line_id;
 SELECT count(*) INTO v_count FROM public.serial_numbers s WHERE s.id=ANY(p_serial_ids) AND s.batch_id=v_batch_line.batch_id AND s.model_id=v_line.model_id AND s.status IN ('generated','printed');
 IF v_count<>cardinality(p_serial_ids) THEN RAISE EXCEPTION 'PRODUCTION_QC_SERIAL_BATCH_MODEL_OR_STATUS_MISMATCH'; END IF;
 IF cardinality(p_serial_ids)<>v_post.posted_quantity THEN RAISE EXCEPTION 'PRODUCTION_QC_SERIAL_COUNT_MUST_MATCH_POSTED_QUANTITY'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_qc_good_output_serials WHERE serial_id=ANY(p_serial_ids)) THEN RAISE EXCEPTION 'PRODUCTION_SERIAL_ALREADY_ASSIGNED_TO_QC_OUTPUT'; END IF;
 INSERT INTO public.production_qc_good_output_serials(qc_event_id,good_output_event_id,serial_id,created_by)
 SELECT v_qc.id,v_post.good_output_event_id,x,auth.uid() FROM unnest(p_serial_ids) x;
 GET DIAGNOSTICS v_inserted=ROW_COUNT;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_qc_good_output_serials',v_qc.id,'INSERT',jsonb_build_object('qc_event_id',v_qc.id,'good_output_event_id',v_post.good_output_event_id,'serial_ids',to_jsonb(p_serial_ids),'quantity',v_inserted),auth.uid());
 RETURN v_inserted;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v32_assign_qc_accepted_serials(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v32_assign_qc_accepted_serials(uuid,uuid[]) TO authenticated;
COMMIT;
