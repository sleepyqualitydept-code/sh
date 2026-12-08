-- Sleepee v1.11 service-case ordered workflow and role-aligned global search.
-- REVIEW_ONLY: additive function replacement; validate Staging schema/RLS first.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.service_cases') IS NULL
     OR to_regclass('public.customers') IS NULL
     OR to_regclass('public.serial_numbers') IS NULL
     OR to_regclass('public.warranty_activations') IS NULL
     OR to_regclass('public.production_orders') IS NULL
     OR to_regclass('public.production_batches') IS NULL
     OR to_regclass('public.replacement_requests') IS NULL
     OR to_regclass('public.print_jobs') IS NULL
     OR to_regprocedure('public.get_current_user_role()') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V111_PREFLIGHT_FAILED: required global-search/workflow objects are missing';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.update_service_case_status_v2(
  p_case_id uuid,
  p_status text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_role text;
  v_old text;
  v_next text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role NOT IN ('Administrator', 'Customer Service User') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_status NOT IN ('open','assigned','inprogress','resolved','closed') THEN RAISE EXCEPTION 'INVALID_CASE_STATUS'; END IF;

  SELECT status INTO v_old FROM public.service_cases WHERE id = p_case_id FOR UPDATE;
  IF v_old IS NULL THEN RAISE EXCEPTION 'CASE_NOT_FOUND'; END IF;
  IF p_status = v_old THEN RETURN p_case_id; END IF;

  v_next := CASE v_old
    WHEN 'open' THEN 'assigned'
    WHEN 'assigned' THEN 'inprogress'
    WHEN 'inprogress' THEN 'resolved'
    WHEN 'resolved' THEN 'closed'
    ELSE NULL
  END;
  IF p_status IS DISTINCT FROM v_next THEN
    RAISE EXCEPTION 'INVALID_CASE_TRANSITION: % -> %; expected %', v_old, p_status, COALESCE(v_next,'none');
  END IF;

  UPDATE public.service_cases SET status = p_status, updated_at = now() WHERE id = p_case_id;
  INSERT INTO public.service_case_notes(service_case_id, note_text, created_by)
  VALUES (p_case_id, format('تغيير حالة التذكرة: %s → %s', v_old, p_status), v_user);
  INSERT INTO public.audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
  VALUES ('service_cases', p_case_id, 'UPDATE', jsonb_build_object('status',v_old), jsonb_build_object('status',p_status), v_user);
  RETURN p_case_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.global_search(p_query text)
RETURNS TABLE(match_type text, record_id uuid, display_text text, meta jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text;
  v_query text := nullif(trim(coalesce(p_query,'')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_role := public.get_current_user_role();
  IF v_role NOT IN ('Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_query IS NULL OR char_length(v_query) < 2 THEN RETURN; END IF;

  RETURN QUERY
  SELECT x.match_type, x.record_id, x.display_text, x.meta
  FROM (
    SELECT 'customer'::text AS match_type, c.id AS record_id, c.full_name AS display_text,
           jsonb_build_object('phone', c.phone) AS meta, c.created_at AS created_at
      FROM public.customers c
     WHERE (c.full_name ILIKE '%' || v_query || '%'
        OR c.phone ILIKE '%' || v_query || '%'
        OR coalesce(c.alternative_phone,'') ILIKE '%' || v_query || '%')
       AND v_role IN ('Administrator','Customer Service User')
    UNION ALL
    SELECT 'serial', s.id, s.serial_number, jsonb_build_object('status',s.status), s.created_at
      FROM public.serial_numbers s
     WHERE s.serial_number ILIKE '%' || v_query || '%'
       AND v_role IN ('Administrator','Production Manager','Production Operator','Customer Service User','Warranty Manager','Read Only User')
    UNION ALL
    SELECT 'service_case', sc.id, sc.case_number,
           jsonb_build_object('status',sc.status,'subject',sc.subject), sc.created_at
      FROM public.service_cases sc
     WHERE (sc.case_number ILIKE '%' || v_query || '%' OR sc.subject ILIKE '%' || v_query || '%')
       AND v_role IN ('Administrator','Customer Service User')
    UNION ALL
    SELECT 'warranty', wa.id, s.serial_number,
           jsonb_build_object('serial_id',wa.serial_id,'warranty_end_date',wa.warranty_end_date), wa.created_at
      FROM public.warranty_activations wa
      JOIN public.serial_numbers s ON s.id=wa.serial_id
     WHERE (s.serial_number ILIKE '%' || v_query || '%' OR wa.invoice_number ILIKE '%' || v_query || '%')
       AND v_role IN ('Administrator','Customer Service User','Warranty Manager','Read Only User')
    UNION ALL
    SELECT 'order', po.id, po.order_number, jsonb_build_object('status',po.status), po.created_at
      FROM public.production_orders po
     WHERE po.order_number ILIKE '%' || v_query || '%'
       AND v_role IN ('Administrator','Production Manager','Production Operator')
    UNION ALL
    SELECT 'batch', pb.id, pb.batch_number, jsonb_build_object('status',pb.status), pb.created_at
      FROM public.production_batches pb
     WHERE pb.batch_number ILIKE '%' || v_query || '%'
       AND v_role IN ('Administrator','Production Manager','Production Operator')
    UNION ALL
    SELECT 'replacement', rr.id, rr.request_number,
           jsonb_build_object('status',rr.status), rr.created_at
      FROM public.replacement_requests rr
     WHERE rr.request_number ILIKE '%' || v_query || '%'
       AND v_role IN ('Administrator','Customer Service User')
    UNION ALL
    SELECT 'print_job', pj.id,
           COALESCE(NULLIF(pj.job_metadata->>'job_number',''), 'JOB-' || upper(left(pj.id::text,8))),
           jsonb_build_object(
             'status', COALESCE(pj.job_metadata->>'status','pending'),
             'printer', pj.printer_name,
             'copies', pj.copies
           ), pj.created_at
      FROM public.print_jobs pj
     WHERE (COALESCE(pj.job_metadata->>'job_number','') ILIKE '%' || v_query || '%'
         OR pj.id::text ILIKE '%' || v_query || '%'
         OR pj.printer_name ILIKE '%' || v_query || '%')
       AND v_role IN ('Administrator','Printing Operator','Production Manager','Read Only User')
  ) x
  ORDER BY x.created_at DESC
  LIMIT 60;
END;
$$;

REVOKE ALL ON FUNCTION public.update_service_case_status_v2(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.global_search(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_service_case_status_v2(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_search(text) TO authenticated;

COMMIT;
