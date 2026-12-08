-- Sleepee v1.12.5: routing-stage production execution ledger. REVIEW_ONLY; validate on Staging before approval.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.production_batches') IS NULL OR to_regclass('public.production_batch_lines') IS NULL
 OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.production_versions') IS NULL
 OR to_regclass('public.manufacturing_routing_steps') IS NULL OR to_regclass('public.audit_logs') IS NULL
 OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V30_025_PREFLIGHT_FAILED: production execution dependencies missing';
 END IF;
 IF to_regclass('public.production_stage_events') IS NOT NULL OR to_regprocedure('public.sleepee_v30_record_production_stage_event(uuid,uuid,text,integer,text)') IS NOT NULL THEN
  RAISE EXCEPTION 'SLEEPEE_V30_025_ALREADY_PRESENT';
 END IF;
END $$;
CREATE TABLE public.production_stage_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE RESTRICT,
 batch_line_id uuid NOT NULL REFERENCES public.production_batch_lines(id) ON DELETE RESTRICT,
 production_order_line_id uuid NOT NULL REFERENCES public.production_order_lines(id) ON DELETE RESTRICT,
 routing_step_id uuid NOT NULL REFERENCES public.manufacturing_routing_steps(id) ON DELETE RESTRICT,
 event_type text NOT NULL CHECK(event_type IN ('processed','good_output','defect','rework')),
 quantity integer NOT NULL CHECK(quantity > 0),
 notes text NOT NULL CHECK(length(trim(notes)) BETWEEN 3 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sleepee_v30_stage_events_line_step ON public.production_stage_events(batch_line_id,routing_step_id,event_type,created_at);
CREATE OR REPLACE FUNCTION public.sleepee_v30_reject_stage_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'PRODUCTION_STAGE_EVENT_IMMUTABLE: execution events are append-only'; END; $$;
CREATE TRIGGER trg_sleepee_v30_stage_event_immutable BEFORE UPDATE OR DELETE ON public.production_stage_events FOR EACH ROW EXECUTE FUNCTION public.sleepee_v30_reject_stage_event_mutation();
REVOKE ALL ON FUNCTION public.sleepee_v30_reject_stage_event_mutation() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.production_stage_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY sleepee_v30_stage_events_select ON public.production_stage_events FOR SELECT TO authenticated USING (public.get_current_user_role() IN ('Administrator','Production Manager','Production Operator','Read Only User'));
GRANT SELECT ON public.production_stage_events TO authenticated;
CREATE OR REPLACE FUNCTION public.sleepee_v30_record_production_stage_event(
 p_batch_line_id uuid,p_routing_step_id uuid,p_event_type text,p_quantity integer,p_notes text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_bl public.production_batch_lines%ROWTYPE; v_batch public.production_batches%ROWTYPE;
 v_line public.production_order_lines%ROWTYPE; v_routing_id uuid; v_used integer; v_event_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Production Manager','Production Operator') THEN RAISE EXCEPTION 'SLEEPEE_FORBIDDEN'; END IF;
 IF p_batch_line_id IS NULL OR p_routing_step_id IS NULL OR p_event_type NOT IN ('processed','good_output','defect','rework')
 OR p_quantity IS NULL OR p_quantity<=0 OR length(trim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'PRODUCTION_STAGE_INPUT_INVALID'; END IF;
 SELECT * INTO v_bl FROM public.production_batch_lines WHERE id=p_batch_line_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCTION_BATCH_LINE_NOT_FOUND'; END IF;
 SELECT * INTO v_batch FROM public.production_batches WHERE id=v_bl.batch_id FOR UPDATE;
 IF v_batch.status NOT IN ('created','serialized') THEN RAISE EXCEPTION 'PRODUCTION_BATCH_NOT_OPEN_FOR_EXECUTION'; END IF;
 SELECT * INTO v_line FROM public.production_order_lines WHERE id=v_bl.production_order_line_id FOR UPDATE;
 SELECT pv.routing_version_id INTO v_routing_id FROM public.production_versions pv WHERE pv.id=v_line.production_version_id AND pv.model_id=v_line.model_id AND pv.status='approved';
 IF v_routing_id IS NULL THEN RAISE EXCEPTION 'APPROVED_PRODUCTION_VERSION_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.manufacturing_routing_steps rs WHERE rs.id=p_routing_step_id AND rs.routing_version_id=v_routing_id AND rs.is_optional=false) THEN RAISE EXCEPTION 'ROUTING_STEP_NOT_IN_APPROVED_PRODUCTION_VERSION'; END IF;
 SELECT coalesce(sum(quantity),0)::integer INTO v_used FROM public.production_stage_events WHERE batch_line_id=v_bl.id AND routing_step_id=p_routing_step_id AND event_type=p_event_type;
 IF v_used+p_quantity>v_bl.quantity THEN RAISE EXCEPTION 'PRODUCTION_STAGE_QUANTITY_EXCEEDS_BATCH_ALLOCATION'; END IF;
 INSERT INTO public.production_stage_events(batch_id,batch_line_id,production_order_line_id,routing_step_id,event_type,quantity,notes,created_by)
 VALUES(v_bl.batch_id,v_bl.id,v_bl.production_order_line_id,p_routing_step_id,p_event_type,p_quantity,trim(p_notes),auth.uid()) RETURNING id INTO v_event_id;
 INSERT INTO public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
 VALUES('production_stage_events',v_event_id,'INSERT',jsonb_build_object('batch_id',v_bl.batch_id,'batch_line_id',v_bl.id,'production_order_line_id',v_bl.production_order_line_id,'routing_step_id',p_routing_step_id,'event_type',p_event_type,'quantity',p_quantity,'notes',trim(p_notes)),auth.uid());
 RETURN v_event_id;
END; $$;
REVOKE ALL ON FUNCTION public.sleepee_v30_record_production_stage_event(uuid,uuid,text,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sleepee_v30_record_production_stage_event(uuid,uuid,text,integer,text) TO authenticated;
COMMIT;
