-- Sleepee v1.11 rollback for Migration 018.
-- REVIEW_ONLY: restores the exact v1.6 runtime function bodies captured in
-- 20261010_002_sleepee_runtime_contracts_v1_6_REVIEW_ONLY.sql.
-- No business rows or tables are deleted or modified by this rollback.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.service_cases') IS NULL
     OR to_regclass('public.customers') IS NULL
     OR to_regclass('public.serial_numbers') IS NULL
     OR to_regclass('public.warranty_activations') IS NULL
     OR to_regclass('public.production_orders') IS NULL
     OR to_regclass('public.production_batches') IS NULL THEN
    RAISE EXCEPTION 'SLEEPEE_V111_ROLLBACK_PREFLIGHT_FAILED: required relations missing';
  END IF;
END $$;

create or replace function public.update_service_case_status_v2(
  p_case_id uuid,
  p_status text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_old text;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  if v_role not in ('Administrator', 'Customer Service User') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('open','assigned','inprogress','resolved','closed') then raise exception 'INVALID_CASE_STATUS'; end if;
  select status into v_old from service_cases where id = p_case_id for update;
  if v_old is null then raise exception 'CASE_NOT_FOUND'; end if;

  update service_cases set status = p_status, updated_at = now() where id = p_case_id;
  insert into service_case_notes(service_case_id, note_text, created_by)
  values (p_case_id, format('تغيير حالة التذكرة: %s → %s', v_old, p_status), v_user);
  insert into audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
  values ('service_cases', p_case_id, 'UPDATE', jsonb_build_object('status',v_old), jsonb_build_object('status',p_status), v_user);
  return p_case_id;
end;
$$;

create or replace function public.global_search(p_query text)
returns table(match_type text, record_id uuid, display_text text, meta jsonb)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_query text := nullif(trim(coalesce(p_query,'')), '');
begin
  if auth.uid() is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  if v_role not in ('Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User') then
    raise exception 'FORBIDDEN';
  end if;
  if v_query is null or char_length(v_query) < 2 then return; end if;

  return query
  select x.match_type, x.record_id, x.display_text, x.meta
  from (
    select 'customer'::text as match_type, c.id as record_id, c.full_name as display_text,
           jsonb_build_object('phone', c.phone) as meta, c.created_at as created_at
    from public.customers c
    where (c.full_name ilike '%' || v_query || '%'
       or c.phone ilike '%' || v_query || '%'
       or coalesce(c.alternative_phone,'') ilike '%' || v_query || '%')
      and v_role in ('Administrator','Customer Service User','Warranty Manager')

    union all
    select 'serial', s.id, s.serial_number, jsonb_build_object('status',s.status), s.created_at
    from public.serial_numbers s
    where s.serial_number ilike '%' || v_query || '%'

    union all
    select 'service_case', sc.id, sc.case_number,
           jsonb_build_object('status',sc.status,'subject',sc.subject), sc.created_at
    from public.service_cases sc
    where (sc.case_number ilike '%' || v_query || '%'
       or sc.subject ilike '%' || v_query || '%')
      and v_role in ('Administrator','Customer Service User','Warranty Manager')

    union all
    select 'warranty', wa.id, s.serial_number,
           jsonb_build_object('serial_id',wa.serial_id,'warranty_end_date',wa.warranty_end_date), wa.created_at
    from public.warranty_activations wa
    join public.serial_numbers s on s.id=wa.serial_id
    where (s.serial_number ilike '%' || v_query || '%'
       or wa.invoice_number ilike '%' || v_query || '%')
      and v_role in ('Administrator','Customer Service User','Warranty Manager','Read Only User')

    union all
    select 'order', po.id, po.order_number, jsonb_build_object('status',po.status), po.created_at
    from public.production_orders po
    where po.order_number ilike '%' || v_query || '%'
      and v_role in ('Administrator','Production Manager','Production Operator','Printing Operator')

    union all
    select 'batch', pb.id, pb.batch_number, jsonb_build_object('status',pb.status), pb.created_at
    from public.production_batches pb
    where pb.batch_number ilike '%' || v_query || '%'
      and v_role in ('Administrator','Production Manager','Production Operator','Printing Operator')
  ) x
  order by x.created_at desc
  limit 60;
end;
$$;

REVOKE ALL ON FUNCTION public.update_service_case_status_v2(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_service_case_status_v2(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.global_search(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.global_search(text) TO authenticated;

COMMIT;
