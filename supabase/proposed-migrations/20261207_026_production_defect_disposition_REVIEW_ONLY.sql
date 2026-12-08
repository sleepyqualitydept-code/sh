-- Sleepee v1.12.8: controlled defect disposition decisions. REVIEW_ONLY; apply to Staging only after review.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_stage_events') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V30_026_PREFLIGHT_FAILED: stage execution dependencies missing';
 END IF;
 IF to_regclass('public.production_defect_dispositions') IS NOT NULL OR to_regprocedure('public.sleepee_v30_dispose_production_defect(uuid,text,integer,text)') IS NOT NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V30_026_ALREADY_PRESENT';
 END IF;
END $$;
CREATE TABLE public.production_defect_dispositions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 defect_event_id uuid NOT NULL REFERENCES public.production_stage_events(id) ON DELETE RESTRICT,
 disposition text NOT NULL CHECK(disposition IN ('rework_required','scrap')),
 quantity integer NOT NULL CHECK(quantity > 0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sleepee_v30_defect_dispositions_event ON public.production_defect_dispositions(defect_event_id,created_at);
CREATE OR REPLACE FUNCTION public.sleepee_v30_reject_defect_disposition_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRODUCTION_DEFECT_DISPOSITION_IMMUTABLE: decisions are append-only'; END; $$;
CREATE TRIGGER trg_sleepee_v30_defect_disposition_immutable BEFORE UPDATE OR DELETE ON public.production_defect_dispositions FOR EACH ROW EXECUTE FUNCTION public.sleepee_v30_reject_defect_disposition_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v30_reject_defect_disposition_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_defect_dispositions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v30_defect_dispositions_select ON public.production_defect_dispositions FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_defect_dispositions TO authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v30_dispose_production_defect(p_defect_event_id uuid,p_disposition text,p_quantity integer,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_event public.production_stage_events%ROWTYPE; v_total integer; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_defect_event_id IS NULL OR p_disposition NOT IN ('rework_required','scrap') OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PRODUCTION_DEFECT_DISPOSITION_INPUT_INVALID'; END IF;
 SELECT * INTO v_event FROM public.production_stage_events WHERE id=p_defect_event_id AND event_type='defect' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_DEFECT_EVENT_NOT_FOUND'; END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_total FROM public.production_defect_dispositions WHERE defect_event_id=p_defect_event_id;
 IF v_total+p_quantity>v_event.quantity THEN RAISE EXCEPTION 'PRODUCTION_DEFECT_DISPOSITION_EXCEEDS_REPORTED_QUANTITY'; END IF;
 INSERT INTO public.production_defect_dispositions(defect_event_id,disposition,quantity,reason,created_by)
 VALUES(p_defect_event_id,p_disposition,p_quantity,trim(p_reason),auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_defect_dispositions',v_id,'INSERT',jsonb_build_object('defect_event_id',p_defect_event_id,'disposition',p_disposition,'quantity',p_quantity,'reason',trim(p_reason)),auth.uid());
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v30_dispose_production_defect(uuid,text,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v30_dispose_production_defect(uuid,text,integer,text) TO authenticated;
COMMIT;
