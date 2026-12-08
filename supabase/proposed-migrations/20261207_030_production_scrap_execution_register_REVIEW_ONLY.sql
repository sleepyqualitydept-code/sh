-- Sleepee v1.13.4: controlled physical scrap execution register. REVIEW_ONLY; NOT an inventory posting.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_defect_dispositions') IS NULL OR to_regclass('public.production_stage_events') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V32_030_PREFLIGHT_FAILED: defect disposition dependencies missing';
 END IF;
 IF to_regclass('public.production_scrap_executions') IS NOT NULL OR to_regprocedure('public.sleepee_v32_record_production_scrap_execution(uuid,text)') IS NOT NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V32_030_ALREADY_PRESENT';
 END IF;
END $$;
CREATE TABLE public.production_scrap_executions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 disposition_id uuid NOT NULL UNIQUE REFERENCES public.production_defect_dispositions(id) ON DELETE RESTRICT,
 defect_event_id uuid NOT NULL REFERENCES public.production_stage_events(id) ON DELETE RESTRICT,
 batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE RESTRICT,
 batch_line_id uuid NOT NULL REFERENCES public.production_batch_lines(id) ON DELETE RESTRICT,
 production_order_line_id uuid NOT NULL REFERENCES public.production_order_lines(id) ON DELETE RESTRICT,
 routing_step_id uuid NOT NULL REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
 executed_quantity integer NOT NULL CHECK(executed_quantity > 0),
 execution_reference text NOT NULL CHECK(length(trim(execution_reference)) BETWEEN 3 AND 120),
 notes text NOT NULL CHECK(length(trim(notes)) BETWEEN 3 AND 500),
 executed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sleepee_v32_scrap_batch ON public.production_scrap_executions(batch_id,executed_at);
CREATE OR REPLACE FUNCTION public.sleepee_v32_reject_scrap_execution_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PRODUCTION_SCRAP_EXECUTION_IMMUTABLE: execution records are append-only'; END; $$;
CREATE TRIGGER trg_sleepee_v32_scrap_execution_immutable BEFORE UPDATE OR DELETE ON public.production_scrap_executions FOR EACH ROW EXECUTE FUNCTION public.sleepee_v32_reject_scrap_execution_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v32_reject_scrap_execution_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_scrap_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v32_scrap_execution_select ON public.production_scrap_executions FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_scrap_executions TO authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v32_record_production_scrap_execution(p_disposition_id uuid,p_execution_reference text,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_disp public.production_defect_dispositions%ROWTYPE; v_defect public.production_stage_events%ROWTYPE; v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_disposition_id IS NULL OR length(trim(coalesce(p_execution_reference,''))) NOT BETWEEN 3 AND 120 OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PRODUCTION_SCRAP_EXECUTION_INPUT_INVALID'; END IF;
 SELECT * INTO v_disp FROM public.production_defect_dispositions WHERE id=p_disposition_id AND disposition='scrap' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_SCRAP_DISPOSITION_NOT_FOUND'; END IF;
 IF EXISTS(SELECT 1 FROM public.production_scrap_executions WHERE disposition_id=v_disp.id) THEN RAISE EXCEPTION 'PRODUCTION_SCRAP_ALREADY_EXECUTED'; END IF;
 SELECT * INTO v_defect FROM public.production_stage_events WHERE id=v_disp.defect_event_id AND event_type='defect';
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_ORIGINAL_DEFECT_EVENT_NOT_FOUND'; END IF;
 INSERT INTO public.production_scrap_executions(disposition_id,defect_event_id,batch_id,batch_line_id,production_order_line_id,routing_step_id,executed_quantity,execution_reference,notes,executed_by)
 VALUES(v_disp.id,v_defect.id,v_defect.batch_id,v_defect.batch_line_id,v_defect.production_order_line_id,v_defect.routing_step_id,v_disp.quantity,trim(p_execution_reference),trim(p_notes),auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_scrap_executions',v_id,'INSERT',jsonb_build_object('disposition_id',v_disp.id,'defect_event_id',v_defect.id,'batch_id',v_defect.batch_id,'batch_line_id',v_defect.batch_line_id,'quantity',v_disp.quantity,'execution_reference',trim(p_execution_reference)),auth.uid());
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v32_record_production_scrap_execution(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v32_record_production_scrap_execution(uuid,text,text) TO authenticated;
COMMIT;
