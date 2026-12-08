-- Sleepee v2.2.2 SECURITY HARDENING — REVIEW ONLY / DO NOT EXECUTE ON PRODUCTION
-- Replaces RPC definitions with fail-closed role validation and scoped search.
-- No table DDL, no changes to business statuses, BOM, routing, machine data, or approval policy.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.get_current_user_role()') IS NULL
 OR to_regclass('public.user_roles') IS NULL OR to_regclass('public.profiles') IS NULL
 OR to_regclass('public.audit_logs') IS NULL OR to_regclass('public.customers') IS NULL
 OR to_regclass('public.service_cases') IS NULL OR to_regclass('public.service_case_notes') IS NULL
 OR to_regclass('public.serial_numbers') IS NULL OR to_regclass('public.serial_history') IS NULL
 OR to_regclass('public.warranty_activations') IS NULL OR to_regclass('public.warranty_policies') IS NULL
 OR to_regclass('public.replacement_requests') IS NULL OR to_regclass('public.replacement_history') IS NULL
 OR to_regclass('public.models') IS NULL OR to_regclass('public.brands') IS NULL
 OR to_regclass('public.categories') IS NULL OR to_regclass('public.product_types') IS NULL
 OR to_regclass('public.mattress_sizes') IS NULL OR to_regclass('public.production_orders') IS NULL
 OR to_regclass('public.production_order_lines') IS NULL OR to_regclass('public.production_batches') IS NULL
 OR to_regclass('public.production_batch_lines') IS NULL OR to_regclass('public.print_jobs') IS NULL
 OR to_regclass('public.label_templates') IS NULL THEN
 RAISE EXCEPTION 'SLEEPEE_V222_PREFLIGHT_FAILED: live schema does not match reviewed RPC contract';
 END IF;
END $$;

create or replace function public.activate_warranty(
    p_serial_id uuid,
    p_customer_id uuid DEFAULT NULL,
    p_customer jsonb DEFAULT NULL,
    p_invoice_number text DEFAULT NULL,
    p_invoice_date date DEFAULT NULL
)
returns uuid as $$
declare
  v_activation_id uuid;
  v_auth_user uuid;
  v_role text;
  v_model_id uuid;
  v_brand_id uuid;
  v_category_id uuid;
  v_duration integer := null;
  v_resolved_level text := 'category';
  v_existing_act uuid;
  v_serial_status text;
  v_resolved_customer_id uuid;
  v_existing_cust uuid;
  v_customer_match_count integer := 0;
begin
  -- 1. Authoritative actor & role validation using auth.uid() & public.get_current_user_role()
  v_auth_user := auth.uid();
  if v_auth_user is null then
    raise exception 'UNAUTHORIZED: Authentication required to activate warranty.';
  end if;

  begin
    v_role := public.get_current_user_role();
  exception when others then
    raise exception 'UNAUTHORIZED: Role assignment required.';
  end;

  IF v_role IS NULL OR v_role NOT IN ('Administrator', 'Warranty Manager', 'Customer Service User') then
    raise exception 'UNAUTHORIZED: Role % is not permitted to activate warranties.', v_role;
  end if;

  -- 2. Validate serial exists and get model info
  select sn.model_id, sn.status, m.brand_id, m.category_id
  into v_model_id, v_serial_status, v_brand_id, v_category_id
  from serial_numbers sn
  join models m on sn.model_id = m.id
  where sn.id = p_serial_id;

  if v_model_id is null then
    raise exception 'SERIAL_NOT_FOUND: Serial ID % not found in production records.', p_serial_id;
  end if;

  if v_serial_status not in ('printed', 'sold') then
    raise exception 'SERIAL_NOT_SOLD: Warranty activation requires a printed serial and a consumer invoice. Current serial status: %.', v_serial_status;
  end if;

  -- 3. Validate serial is not already activated (ONE warranty per serial)
  select id into v_existing_act
  from warranty_activations
  where serial_id = p_serial_id;

  if v_existing_act is not null then
    raise exception 'WARRANTY_ALREADY_ACTIVE: Serial is already activated in the database.';
  end if;

  -- 4. Validate invoice number and date
  if p_invoice_number is null or trim(p_invoice_number) = '' then
    raise exception 'VALIDATION_ERROR: Invoice number is mandatory.';
  end if;

  if p_invoice_date is null then
    raise exception 'VALIDATION_ERROR: Invoice date is mandatory.';
  end if;

  if p_invoice_date > current_date then
    raise exception 'VALIDATION_ERROR: Invoice date cannot be in the future.';
  end if;

  -- 5. Resolve policy server-side: Model -> Brand -> Category (1–15 years, no 10-year fallback)
  select duration_years, 'model'
  into v_duration, v_resolved_level
  from warranty_policies
  where level_type = 'model' and model_id = v_model_id and is_active = true
  limit 1;

  if v_duration is null then
    select duration_years, 'brand'
    into v_duration, v_resolved_level
    from warranty_policies
    where level_type = 'brand' and brand_id = v_brand_id and is_active = true
    limit 1;
  end if;

  if v_duration is null then
    select duration_years, 'category'
    into v_duration, v_resolved_level
    from warranty_policies
    where level_type = 'category' and category_id = v_category_id and is_active = true
    limit 1;
  end if;

  if v_duration is null or v_duration < 1 or v_duration > 15 then
    raise exception 'WARRANTY_POLICY_NOT_FOUND: No valid active warranty policy (1-15 years) found for Model: %, Brand: %, Category: %.', v_model_id, v_brand_id, v_category_id;
  end if;

  -- 6. Customer handling inside the SAME transaction (Case A: p_customer_id or Case B: p_customer jsonb)
  if p_customer_id is not null then
    if not exists (select 1 from customers where id = p_customer_id) then
      raise exception 'CUSTOMER_NOT_FOUND: Customer ID % does not exist.', p_customer_id;
    end if;
    v_resolved_customer_id := p_customer_id;
  elsif p_customer is not null then
    -- Required fields validation inside RPC
    if (p_customer->>'full_name') is null or trim(p_customer->>'full_name') = '' or
       (p_customer->>'phone') is null or trim(p_customer->>'phone') = '' or
       (p_customer->>'national_id') is null or trim(p_customer->>'national_id') = '' or
       (p_customer->>'governorate') is null or trim(p_customer->>'governorate') = '' or
       (p_customer->>'city') is null or trim(p_customer->>'city') = '' or
       (p_customer->>'address') is null or trim(p_customer->>'address') = '' then
      raise exception 'VALIDATION_ERROR: Customer full name, phone, national ID, governorate, city, and address are required.';
    end if;

    -- Resolve existing customer by phone OR national_id
    select (array_agg(id order by id))[1], count(distinct id)::integer
    into v_existing_cust, v_customer_match_count
    from customers
    where phone = trim(p_customer->>'phone')
       or national_id = trim(p_customer->>'national_id');

    if v_customer_match_count > 1 then
      raise exception 'CUSTOMER_IDENTITY_CONFLICT: Phone and national ID resolve to different customer records.';
    end if;

    if v_existing_cust is not null then
      v_resolved_customer_id := v_existing_cust;
    else
      insert into customers (
        full_name,
        phone,
        alternative_phone,
        national_id,
        governorate,
        city,
        address
      ) values (
        trim(p_customer->>'full_name'),
        trim(p_customer->>'phone'),
        nullif(trim(p_customer->>'alternative_phone'), ''),
        trim(p_customer->>'national_id'),
        trim(p_customer->>'governorate'),
        trim(p_customer->>'city'),
        trim(p_customer->>'address')
      )
      returning id into v_resolved_customer_id;
    end if;
  else
    raise exception 'VALIDATION_ERROR: Either p_customer_id or p_customer details must be provided.';
  end if;

  -- 7. The consumer invoice is the sale evidence captured by this workflow.
  -- If the serial is still in printed state, append the Sold event before activation.
  -- Both events and the immutable warranty snapshot commit or roll back together.
  if v_serial_status = 'printed' then
    update serial_numbers set status = 'sold', updated_at = now() where id = p_serial_id;
    insert into serial_history(serial_id, event_type, notes, created_by)
    values (p_serial_id, 'sold', 'Consumer invoice captured during warranty activation: ' || trim(p_invoice_number), v_auth_user);
  end if;

  -- 8. Execute atomic activation writes (All committed together or rolled back)
  v_activation_id := gen_random_uuid();

  insert into warranty_activations (
    id,
    serial_id,
    customer_id,
    invoice_number,
    invoice_date,
    activated_by,
    duration_years,
    warranty_end_date
  ) values (
    v_activation_id,
    p_serial_id,
    v_resolved_customer_id,
    trim(p_invoice_number),
    p_invoice_date,
    v_auth_user,
    v_duration,
    (p_invoice_date + make_interval(years => v_duration))::date
  );

  update serial_numbers
  set status = 'activated', updated_at = now()
  where id = p_serial_id;

  insert into serial_history (
    serial_id,
    event_type,
    notes,
    created_by
  ) values (
    p_serial_id,
    'activated',
    'تم تفعيل الضمان بنجاح برقم فاتورة: ' || trim(p_invoice_number) || ' لمدة ' || v_duration || ' سنوات (وفق سياسة ' || v_resolved_level || ')',
    v_auth_user
  );

  return v_activation_id;
end;
$$ language plpgsql security definer set search_path = pg_catalog, public;

create or replace function public.record_warranty_event(
    p_activation_id uuid,
    p_event_type text,
    p_notes text DEFAULT NULL,
    p_metadata jsonb DEFAULT '{}'::jsonb
)
returns uuid as $$
declare
  v_log_id uuid;
  v_auth_user uuid;
  v_role text;
begin
  v_auth_user := auth.uid();
  if v_auth_user is null then
    raise exception 'UNAUTHORIZED: Authentication required to record warranty event.';
  end if;

  begin
    v_role := public.get_current_user_role();
  exception when others then
    raise exception 'UNAUTHORIZED: Role assignment required.';
  end;

  IF v_role IS NULL OR v_role NOT IN ('Administrator', 'Warranty Manager', 'Customer Service User') then
    raise exception 'UNAUTHORIZED: Role % is not permitted to record warranty events.', v_role;
  end if;

  if p_event_type not in ('verified', 'updated') then
    raise exception 'VALIDATION_ERROR: Invalid warranty event type %. Allowed: verified, updated.', p_event_type;
  end if;

  if not exists (select 1 from public.warranty_activations where id = p_activation_id) then
    raise exception 'WARRANTY_ACTIVATION_NOT_FOUND: Warranty activation ID % does not exist.', p_activation_id;
  end if;

  v_log_id := gen_random_uuid();

  insert into public.audit_logs (
    id,
    table_name,
    record_id,
    action_type,
    new_data,
    performed_by
  ) values (
    v_log_id,
    'warranty_activations',
    p_activation_id,
    'UPDATE',
    jsonb_build_object(
      'event_type', p_event_type,
      'notes', p_notes,
      'metadata', p_metadata
    ),
    v_auth_user
  );

  return v_log_id;
end;
$$ language plpgsql security definer set search_path = pg_catalog, public;

create or replace function public.record_application_event_v2(
  p_table_name text,
  p_record_id uuid,
  p_action_type text,
  p_new_data jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_id uuid := gen_random_uuid();
  v_record_exists boolean := false;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR (v_role IS DISTINCT FROM 'Administrator' AND v_role NOT IN ('Production Manager','Production Operator','Printing Operator','Warranty Manager','Customer Service User')) THEN
    raise exception 'FORBIDDEN';
  end if;
  if p_table_name is null or p_record_id is null then raise exception 'AUDIT_TARGET_REQUIRED'; end if;
  if p_action_type not in ('INSERT','UPDATE','DELETE') then raise exception 'INVALID_AUDIT_ACTION'; end if;
  if p_table_name not in (
    'production_orders','production_batches','brands','models','warranty_policies',
    'label_templates','print_jobs','model_engineering_specs','product_bom_versions',
    'product_bom_components','manufacturing_routing_versions','manufacturing_routing_steps'
  ) then
    raise exception 'AUDIT_TABLE_NOT_ALLOWED: Client audit events are restricted to explicitly approved UI-written tables.';
  end if;

  if (p_table_name in ('production_orders','brands','models')
      and v_role not in ('Administrator','Production Manager'))
     or (p_table_name = 'production_batches'
      and v_role not in ('Administrator','Production Manager','Production Operator'))
     or (p_table_name = 'warranty_policies'
      and v_role not in ('Administrator','Warranty Manager'))
     or (p_table_name in ('label_templates','print_jobs')
      and v_role not in ('Administrator','Production Manager','Printing Operator'))
     or (p_table_name in ('model_engineering_specs','product_bom_versions','product_bom_components','manufacturing_routing_versions','manufacturing_routing_steps')
      and v_role IS DISTINCT FROM 'Administrator') then
    raise exception 'FORBIDDEN_AUDIT_SCOPE: Role is not allowed to create an application audit event for this table.';
  end if;

  if p_action_type <> 'DELETE' then
    execute format('select exists(select 1 from public.%I where id = $1)', p_table_name)
      into v_record_exists using p_record_id;
    if not v_record_exists then raise exception 'AUDIT_RECORD_NOT_FOUND'; end if;
  end if;

  if pg_column_size(coalesce(p_new_data,'{}'::jsonb)) > 8192 then
    raise exception 'AUDIT_PAYLOAD_TOO_LARGE';
  end if;

  insert into public.audit_logs(id, table_name, record_id, action_type, new_data, performed_by)
  values(v_id, p_table_name, p_record_id, p_action_type, coalesce(p_new_data,'{}'::jsonb), v_user);
  return v_id;
end;
$$;

create or replace function public.create_service_case_v2(
  p_customer_id uuid,
  p_serial_id uuid,
  p_case_type text,
  p_subject text,
  p_description text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_case_id uuid := gen_random_uuid();
  v_case_number text;
  v_role text;
  v_user uuid := auth.uid();
  v_year text := to_char(current_date, 'YYYY');
  v_seq integer;
  v_serial_status text;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator', 'Customer Service User') then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from customers where id = p_customer_id) then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  select status into v_serial_status from public.serial_numbers where id = p_serial_id for update;
  if not found then raise exception 'SERIAL_NOT_FOUND'; end if;
  if exists (select 1 from public.warranty_activations wa where wa.serial_id=p_serial_id and wa.customer_id IS DISTINCT FROM p_customer_id) then
    raise exception 'SERIAL_CUSTOMER_MISMATCH: The serial warranty record belongs to a different customer.';
  end if;
  if v_serial_status in ('closed','replacement') then raise exception 'SERIAL_NOT_ELIGIBLE_FOR_SERVICE: A closed or replaced serial cannot open a new service case.'; end if;
  if p_case_type not in ('inquiry','complaint','warranty','maintenance','replacement','followup','other') then
    raise exception 'INVALID_CASE_TYPE';
  end if;
  if nullif(trim(coalesce(p_subject,'')), '') is null then raise exception 'SUBJECT_REQUIRED'; end if;
  if nullif(trim(coalesce(p_description,'')), '') is null then raise exception 'DESCRIPTION_REQUIRED'; end if;

  loop
    v_seq := floor(random() * 900000) + 100000;
    v_case_number := format('CS-%s-%s', v_year, lpad(v_seq::text, 6, '0'));
    exit when not exists (select 1 from service_cases where case_number = v_case_number);
  end loop;

  insert into service_cases(id, case_number, case_type, status, customer_id, serial_id, subject, description, assigned_to)
  values (v_case_id, v_case_number, p_case_type, 'open', p_customer_id, p_serial_id, trim(p_subject), trim(p_description), v_user);

  insert into service_case_notes(service_case_id, note_text, created_by)
  values (v_case_id, 'تم فتح التذكرة بواسطة المستخدم الحالي.', v_user);

  insert into audit_logs(table_name, record_id, action_type, new_data, performed_by)
  values ('service_cases', v_case_id, 'INSERT', jsonb_build_object('case_number', v_case_number, 'case_type', p_case_type), v_user);

  update public.serial_numbers set status = 'service', updated_at = now() where id = p_serial_id;
  insert into public.serial_history(serial_id, event_type, event_date, notes, created_by)
  values (p_serial_id, 'service', now(), format('Service case %s opened.', v_case_number), v_user);
  return v_case_id;
end;
$$;

create or replace function public.record_service_case_note(
  p_case_id uuid,
  p_note text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_note_id uuid;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator', 'Customer Service User') then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from service_cases where id = p_case_id) then raise exception 'CASE_NOT_FOUND'; end if;
  if nullif(trim(coalesce(p_note,'')), '') is null then raise exception 'NOTE_REQUIRED'; end if;

  insert into service_case_notes(service_case_id, note_text, created_by)
  values (p_case_id, trim(p_note), v_user)
  returning id into v_note_id;

  insert into audit_logs(table_name, record_id, action_type, new_data, performed_by)
  values ('service_case_notes', v_note_id, 'INSERT', jsonb_build_object('service_case_id', p_case_id), v_user);

  return v_note_id;
end;
$$;

create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_role_name text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or public.get_current_user_role() IS DISTINCT FROM 'Administrator' then raise exception 'FORBIDDEN'; end if;
  if p_role_name not in ('Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User') then raise exception 'INVALID_ROLE'; end if;
  if not exists(select 1 from profiles where id=p_user_id) then raise exception 'USER_PROFILE_NOT_FOUND'; end if;

  insert into user_roles(user_id, role_name)
  values (p_user_id,p_role_name)
  on conflict (user_id) do update set role_name=excluded.role_name;

  insert into audit_logs(table_name, record_id, action_type, new_data, performed_by)
  values ('user_roles', p_user_id, 'UPDATE', jsonb_build_object('role_name',p_role_name), v_user);
  return p_user_id;
end;
$$;

create or replace function public.create_replacement_request_for_case_v1(
  p_service_case_id uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_case public.service_cases%rowtype;
  v_existing uuid;
  v_request_id uuid := gen_random_uuid();
  v_user uuid := auth.uid();
  v_number text;
  v_seq integer;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  IF public.get_current_user_role() IS NULL OR public.get_current_user_role() NOT IN ('Administrator','Customer Service User') then raise exception 'FORBIDDEN'; end if;
  if p_service_case_id is null then raise exception 'SERVICE_CASE_REQUIRED'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'REASON_REQUIRED'; end if;

  select * into v_case
    from public.service_cases
   where id = p_service_case_id
   for update;
  if not found then raise exception 'SERVICE_CASE_NOT_FOUND'; end if;
  if v_case.case_type <> 'replacement' then raise exception 'SERVICE_CASE_NOT_REPLACEMENT_TYPE'; end if;

  select id into v_existing
    from public.replacement_requests
   where service_case_id = p_service_case_id
   limit 1;
  if v_existing is not null then raise exception 'REPLACEMENT_ALREADY_EXISTS_FOR_CASE'; end if;

  if not exists (select 1 from public.customers where id = v_case.customer_id) then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  if not exists (select 1 from public.serial_numbers where id = v_case.serial_id) then raise exception 'SERIAL_NOT_FOUND'; end if;
  if exists (select 1 from public.warranty_activations wa where wa.serial_id=v_case.serial_id and wa.customer_id IS DISTINCT FROM v_case.customer_id) then
    raise exception 'SERIAL_CUSTOMER_MISMATCH: The serial warranty record belongs to a different customer.';
  end if;
  perform pg_advisory_xact_lock(hashtext('sleepee-replacement-request:' || to_char(current_date, 'YYYY')));

  loop
    v_seq := floor(random() * 900000) + 100000;
    v_number := format('RPL-%s-%s', to_char(current_date, 'YYYY'), lpad(v_seq::text, 6, '0'));
    exit when not exists (select 1 from public.replacement_requests where request_number = v_number);
  end loop;

  insert into public.replacement_requests(id, request_number, customer_id, service_case_id, serial_id, status, reason)
  values (v_request_id, v_number, v_case.customer_id, v_case.id, v_case.serial_id, 'requested', trim(p_reason));

  insert into public.replacement_history(replacement_request_id, event_type, notes, created_by)
  values (v_request_id, 'requested', format('Linked to service case %s.', v_case.case_number), v_user);
  insert into public.audit_logs(table_name, record_id, action_type, new_data, performed_by)
  values ('replacement_requests', v_request_id, 'INSERT', jsonb_build_object('request_number', v_number, 'service_case_id', v_case.id, 'serial_id', v_case.serial_id), v_user);

  return v_request_id;
end;
$$;

create or replace function public.update_replacement_status_v2(
  p_request_id uuid,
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
  v_new_serial uuid;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  if v_role IS DISTINCT FROM 'Administrator' then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('under_review','issued','completed') then raise exception 'INVALID_REPLACEMENT_STATUS'; end if;

  select status, new_serial_id into v_old, v_new_serial
  from public.replacement_requests
  where id = p_request_id
  for update;
  if not found then raise exception 'REPLACEMENT_NOT_FOUND'; end if;

  if not ((v_old = 'requested' and p_status = 'under_review')
       or (v_old = 'approved' and p_status = 'issued' and v_new_serial is not null)
       or (v_old = 'issued' and p_status = 'completed')) then
    raise exception 'INVALID_REPLACEMENT_TRANSITION: % -> %', v_old, p_status;
  end if;

  update public.replacement_requests set status = p_status, updated_at = now()
  where id = p_request_id;
  insert into public.replacement_history(replacement_request_id, event_type, notes, created_by)
  values (p_request_id, p_status, format('Replacement status changed: %s -> %s', v_old, p_status), v_user);
  insert into public.audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
  values ('replacement_requests', p_request_id, 'UPDATE', jsonb_build_object('status', v_old), jsonb_build_object('status', p_status), v_user);
  return p_request_id;
end;
$$;

create or replace function public.approve_replacement_v2(
  p_request_id uuid,
  p_new_serial_id uuid
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  if public.get_current_user_role() IS DISTINCT FROM 'Administrator' then raise exception 'FORBIDDEN'; end if;
  if p_request_id is null or p_new_serial_id is null then raise exception 'REPLACEMENT_APPROVAL_INPUT_REQUIRED'; end if;

  -- Owner decision required: warranty transfer/SH behavior and serial lifecycle on replacement
  -- remain unresolved in the authoritative business references. Never mutate either serial or
  -- a warranty snapshot until that policy is explicitly approved and tested.
  raise exception 'REPLACEMENT_APPROVAL_BLOCKED: Owner approval of replacement serial status and warranty transfer rules is required.';
end;
$$;

create or replace function public.generate_serials(
  p_batch_id uuid,
  p_qty integer
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid(); v_role text; v_batch public.production_batches%rowtype;
  v_order_status text; v_qty bigint; v_line record; v_code text; v_serial_id uuid;
  v_created integer := 0; i integer;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator') then raise exception 'FORBIDDEN'; end if;
  if p_batch_id is null then raise exception 'BATCH_REQUIRED'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'INVALID_SERIAL_QUANTITY'; end if;
  select * into v_batch from public.production_batches where id=p_batch_id for update;
  if not found then raise exception 'BATCH_NOT_FOUND'; end if;
  if v_batch.status <> 'created' then raise exception 'BATCH_ALREADY_SERIALIZED'; end if;
  select status into v_order_status from public.production_orders where id=v_batch.production_order_id;
  if v_order_status not in ('in_production','partially_completed') then raise exception 'ORDER_NOT_READY_FOR_SERIALIZATION'; end if;
  select coalesce(sum(quantity),0) into v_qty from public.production_batch_lines where batch_id=p_batch_id;
  if v_qty <= 0 then raise exception 'BATCH_QUANTITY_INVALID'; end if;
  if p_qty <> v_qty then raise exception 'SERIAL_QUANTITY_MISMATCH: batch allocation requires %, received %',v_qty,p_qty; end if;
  for v_line in
    select pol.model_id, sum(pbl.quantity)::integer as line_quantity
    from public.production_batch_lines pbl
    join public.production_order_lines pol on pol.id=pbl.production_order_line_id
    where pbl.batch_id=p_batch_id group by pol.model_id order by pol.model_id
  loop
    if v_line.model_id is null or v_line.line_quantity <= 0 then raise exception 'BATCH_MODEL_OR_QUANTITY_INVALID'; end if;
    for i in 1..v_line.line_quantity loop
      loop
        v_code := 'SLP-' || to_char(current_date,'YYYY') || '-' || upper(substr(md5(gen_random_uuid()::text),1,8));
        v_serial_id := gen_random_uuid();
        insert into public.serial_numbers(id,serial_number,batch_id,model_id,status,production_date)
        values(v_serial_id,v_code,v_batch.id,v_line.model_id,'generated',current_date)
        on conflict (serial_number) do nothing;
        exit when found;
      end loop;
      insert into public.serial_history(serial_id,event_type,event_date,notes,created_by)
      values(v_serial_id,'generated',now(),'Generated by the approved serialization RPC from immutable batch allocations.',v_user);
      v_created := v_created + 1;
    end loop;
  end loop;
  if v_created <> p_qty then raise exception 'SERIAL_GENERATION_COUNT_MISMATCH: expected %, generated %',p_qty,v_created; end if;
  update public.production_batches set status='serialized',updated_at=now() where id=v_batch.id;
  insert into public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  values('production_batches',v_batch.id,'UPDATE',jsonb_build_object('status','serialized','generated_count',v_created),v_user);
  return v_created;
end;
$$;

create or replace function public.get_dashboard_kpis()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_role text;
begin
  if auth.uid() is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User') then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'active_orders_count', (select count(*) from public.production_orders where status in ('approved','in_production','partially_completed')),
    'pending_batches_count', (select count(*) from public.production_batches where status = 'created'),
    'printed_labels_count', (select count(*) from public.serial_numbers where status = 'printed'),
    'active_warranties_count', (select count(*) from public.warranty_activations where warranty_end_date >= current_date),
    'open_cases_count', (select count(*) from public.service_cases where status not in ('resolved','closed')),
    'open_replacements_count', (select count(*) from public.replacement_requests where status in ('requested','under_review','approved','issued'))
  );
end;
$$;

create or replace function public.create_production_order_v1(
  p_lines jsonb,
  p_sales_channel text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_year text := to_char(current_date, 'YYYY');
  v_seq integer;
  v_line jsonb;
  v_type_id uuid;
  v_category_id uuid;
  v_brand_id uuid;
  v_model_id uuid;
  v_size_id uuid;
  v_width integer;
  v_length integer;
  v_height integer;
  v_quantity integer;
  v_customer_id uuid;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') then raise exception 'FORBIDDEN'; end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines)=0 then
    raise exception 'PRODUCTION_VALIDATION_ERROR: At least one production line is required.';
  end if;
  if p_sales_channel is null or p_sales_channel not in ('Factory','Branch','Dealer','Distributor','Showroom') then
    raise exception 'INVALID_SALES_CHANNEL: A canonical sales channel is required.';
  end if;

  -- Validate the entire request before inserting the header or any line.
  for v_line in select value from jsonb_array_elements(p_lines) as item(value) loop
    if nullif(trim(coalesce(v_line->>'product_type_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'category_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'brand_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'model_id','')), '') is null then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Every line requires product type, category, brand and model.';
    end if;
    if coalesce(v_line->>'width_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'length_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'height_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Dimensions and quantity must be positive integers.';
    end if;
    v_type_id := (v_line->>'product_type_id')::uuid;
    v_category_id := (v_line->>'category_id')::uuid;
    v_brand_id := (v_line->>'brand_id')::uuid;
    v_model_id := (v_line->>'model_id')::uuid;
    v_width := (v_line->>'width_cm')::integer;
    v_length := (v_line->>'length_cm')::integer;
    v_height := (v_line->>'height_cm')::integer;
    v_quantity := (v_line->>'quantity')::integer;
    v_size_id := nullif(trim(coalesce(v_line->>'mattress_size_id','')), '')::uuid;
    v_customer_id := nullif(trim(coalesce(v_line->>'project_customer_id','')), '')::uuid;
    if v_width <= 0 or v_length <= 0 or v_height <= 0 or v_quantity <= 0 then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Dimensions and quantity must be greater than zero.';
    end if;
    if not exists(select 1 from public.product_types where id=v_type_id)
       or not exists(select 1 from public.models where id=v_model_id and brand_id=v_brand_id and category_id=v_category_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Product type or model/brand/category combination is invalid.';
    end if;
    if v_size_id is not null and not exists(select 1 from public.mattress_sizes where id=v_size_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Mattress size does not exist.';
    end if;
    if v_customer_id is not null and not exists(select 1 from public.customers where id=v_customer_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Project customer does not exist.';
    end if;
  end loop;

  loop
    v_seq := floor(random() * 900000) + 100000;
    v_order_number := format('ORD-%s-%s', v_year, lpad(v_seq::text,6,'0'));
    exit when not exists(select 1 from public.production_orders where order_number=v_order_number);
  end loop;

  insert into public.production_orders(id, order_number, status, sales_channel, created_by)
  values(v_order_id, v_order_number, 'draft', p_sales_channel, v_user);

  for v_line in select value from jsonb_array_elements(p_lines) as item(value) loop
    insert into public.production_order_lines(
      production_order_id, product_type_id, category_id, brand_id, model_id,
      mattress_size_id, width_cm, length_cm, height_cm, quantity,
      project_name, project_customer_id, project_reference, project_specifications, notes
    ) values (
      v_order_id,
      (v_line->>'product_type_id')::uuid,
      (v_line->>'category_id')::uuid,
      (v_line->>'brand_id')::uuid,
      (v_line->>'model_id')::uuid,
      nullif(trim(coalesce(v_line->>'mattress_size_id','')), '')::uuid,
      (v_line->>'width_cm')::integer,
      (v_line->>'length_cm')::integer,
      (v_line->>'height_cm')::integer,
      (v_line->>'quantity')::integer,
      nullif(trim(coalesce(v_line->>'project_name','')), ''),
      nullif(trim(coalesce(v_line->>'project_customer_id','')), '')::uuid,
      nullif(trim(coalesce(v_line->>'project_reference','')), ''),
      nullif(trim(coalesce(v_line->>'project_specifications','')), ''),
      nullif(trim(coalesce(v_line->>'notes','')), '')
    );
  end loop;

  insert into public.audit_logs(table_name, record_id, action_type, new_data, performed_by)
  values('production_orders',v_order_id,'INSERT',jsonb_build_object('order_number',v_order_number,'line_count',jsonb_array_length(p_lines)),v_user);
  return v_order_id;
end;
$$;

create or replace function public.replace_production_order_lines_v1(
  p_order_id uuid,
  p_lines jsonb
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_order public.production_orders%rowtype;
  v_line jsonb;
  v_count integer := 0;
  v_type_id uuid;
  v_category_id uuid;
  v_brand_id uuid;
  v_model_id uuid;
  v_mattress_size_id uuid;
  v_project_customer_id uuid;
  v_width integer;
  v_length integer;
  v_height integer;
  v_quantity integer;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager') then raise exception 'FORBIDDEN'; end if;
  if p_order_id is null then raise exception 'PRODUCTION_ORDER_REQUIRED'; end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'PRODUCTION_VALIDATION_ERROR: Lines must be a JSON array.';
  end if;
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'PRODUCTION_VALIDATION_ERROR: At least one production line is required.';
  end if;

  select * into v_order from public.production_orders where id=p_order_id for update;
  if not found then raise exception 'PRODUCTION_ORDER_NOT_FOUND'; end if;
  if v_order.status not in ('draft','planned') then raise exception 'PRODUCTION_ORDER_LINES_LOCKED: Only draft or planned orders can be edited.'; end if;

  -- Validate all proposed rows before touching current rows. The transaction is atomic.
  for v_line in select value from jsonb_array_elements(p_lines) as item(value) loop
    if nullif(trim(coalesce(v_line->>'product_type_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'category_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'brand_id','')), '') is null
       or nullif(trim(coalesce(v_line->>'model_id','')), '') is null then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Each line requires product type, category, brand and model.';
    end if;
    if coalesce(v_line->>'width_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'length_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'height_cm','') !~ '^[0-9]+$'
       or coalesce(v_line->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Dimensions and quantity must be positive integers.';
    end if;
    v_type_id := (v_line->>'product_type_id')::uuid;
    v_category_id := (v_line->>'category_id')::uuid;
    v_brand_id := (v_line->>'brand_id')::uuid;
    v_model_id := (v_line->>'model_id')::uuid;
    v_width := (v_line->>'width_cm')::integer;
    v_length := (v_line->>'length_cm')::integer;
    v_height := (v_line->>'height_cm')::integer;
    v_quantity := (v_line->>'quantity')::integer;
    v_mattress_size_id := nullif(trim(coalesce(v_line->>'mattress_size_id','')), '')::uuid;
    v_project_customer_id := nullif(trim(coalesce(v_line->>'project_customer_id','')), '')::uuid;
    if v_width <= 0 or v_length <= 0 or v_height <= 0 or v_quantity <= 0 then
      raise exception 'PRODUCTION_VALIDATION_ERROR: Dimensions and quantity must be greater than zero.';
    end if;
    if not exists(select 1 from public.product_types where id=v_type_id)
       or not exists(select 1 from public.models where id=v_model_id and brand_id=v_brand_id and category_id=v_category_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Product type or model/brand/category combination is not valid.';
    end if;
    if v_mattress_size_id is not null and not exists(select 1 from public.mattress_sizes where id=v_mattress_size_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Mattress size does not exist.';
    end if;
    if v_project_customer_id is not null and not exists(select 1 from public.customers where id=v_project_customer_id) then
      raise exception 'PRODUCTION_REFERENCE_MISMATCH: Project customer does not exist.';
    end if;
  end loop;

  delete from public.production_order_lines where production_order_id=p_order_id;
  for v_line in select value from jsonb_array_elements(p_lines) as item(value) loop
    insert into public.production_order_lines(
      production_order_id, product_type_id, category_id, brand_id, model_id,
      mattress_size_id, width_cm, length_cm, height_cm, quantity,
      project_name, project_customer_id, project_reference, project_specifications, notes
    ) values (
      p_order_id,
      (v_line->>'product_type_id')::uuid,
      (v_line->>'category_id')::uuid,
      (v_line->>'brand_id')::uuid,
      (v_line->>'model_id')::uuid,
      nullif(trim(coalesce(v_line->>'mattress_size_id','')), '')::uuid,
      (v_line->>'width_cm')::integer,
      (v_line->>'length_cm')::integer,
      (v_line->>'height_cm')::integer,
      (v_line->>'quantity')::integer,
      nullif(trim(coalesce(v_line->>'project_name','')), ''),
      nullif(trim(coalesce(v_line->>'project_customer_id','')), '')::uuid,
      nullif(trim(coalesce(v_line->>'project_reference','')), ''),
      nullif(trim(coalesce(v_line->>'project_specifications','')), ''),
      nullif(trim(coalesce(v_line->>'notes','')), '')
    );
    v_count := v_count + 1;
  end loop;

  update public.production_orders set updated_at=now() where id=p_order_id;
  insert into public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  values ('production_order_lines',p_order_id,'UPDATE',jsonb_build_object('order_number',v_order.order_number),jsonb_build_object('line_count',v_count),v_user);
  return v_count;
end;
$$;

create or replace function public.create_production_batch_v1(
  p_order_id uuid,
  p_allocations jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid(); v_role text; v_order public.production_orders%rowtype;
  v_batch_id uuid := gen_random_uuid(); v_batch_number text; v_year text := to_char(current_date,'YYYY');
  v_seq integer; v_alloc jsonb; v_line_id uuid; v_quantity integer; v_order_qty integer;
  v_already_allocated integer; v_total integer := 0; v_seen uuid[] := array[]::uuid[]; v_old_status text;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator') then raise exception 'FORBIDDEN'; end if;
  if p_order_id is null then raise exception 'PRODUCTION_ORDER_REQUIRED'; end if;
  if p_allocations is null or jsonb_typeof(p_allocations) is distinct from 'array' then
    raise exception 'BATCH_ALLOCATIONS_REQUIRED: Allocations must be a JSON array.';
  end if;
  if jsonb_array_length(p_allocations)=0 then
    raise exception 'BATCH_ALLOCATIONS_REQUIRED: Select at least one order line and quantity.';
  end if;
  select * into v_order from public.production_orders where id=p_order_id for update;
  if not found then raise exception 'PRODUCTION_ORDER_NOT_FOUND'; end if;
  v_old_status := v_order.status;
  if v_old_status not in ('approved','in_production','partially_completed') then
    raise exception 'ORDER_NOT_READY_FOR_BATCH: Only approved or active production orders can release another batch.';
  end if;
  perform 1 from public.production_order_lines where production_order_id=p_order_id order by id for update;
  for v_alloc in select value from jsonb_array_elements(p_allocations) as x(value) loop
    if nullif(trim(coalesce(v_alloc->>'production_order_line_id','')),'') is null
       or coalesce(v_alloc->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'BATCH_ALLOCATION_INVALID: Each allocation requires a line ID and positive integer quantity.';
    end if;
    v_line_id := (v_alloc->>'production_order_line_id')::uuid;
    v_quantity := (v_alloc->>'quantity')::integer;
    if v_quantity <= 0 then raise exception 'BATCH_ALLOCATION_INVALID: Quantity must be positive.'; end if;
    if v_line_id = any(v_seen) then raise exception 'BATCH_ALLOCATION_DUPLICATE_LINE'; end if;
    v_seen := array_append(v_seen,v_line_id);
    select quantity into v_order_qty from public.production_order_lines where id=v_line_id and production_order_id=p_order_id;
    if not found then raise exception 'BATCH_ORDER_LINE_NOT_FOUND'; end if;
    select coalesce(sum(pbl.quantity),0)::integer into v_already_allocated
      from public.production_batch_lines pbl join public.production_batches pb on pb.id=pbl.batch_id
      where pb.production_order_id=p_order_id and pbl.production_order_line_id=v_line_id;
    if v_already_allocated + v_quantity > v_order_qty then
      raise exception 'BATCH_ALLOCATION_EXCEEDS_ORDER_LINE: ordered %, already allocated %, requested %',v_order_qty,v_already_allocated,v_quantity;
    end if;
    v_total := v_total + v_quantity;
  end loop;
  if v_total <= 0 then raise exception 'BATCH_ALLOCATION_EMPTY'; end if;
  loop
    v_seq := floor(random()*900000)+100000;
    v_batch_number := format('BAT-%s-%s',v_year,lpad(v_seq::text,6,'0'));
    exit when not exists(select 1 from public.production_batches where batch_number=v_batch_number);
  end loop;
  insert into public.production_batches(id,batch_number,production_order_id,status)
  values(v_batch_id,v_batch_number,p_order_id,'created');
  for v_alloc in select value from jsonb_array_elements(p_allocations) as x(value) loop
    insert into public.production_batch_lines(batch_id,production_order_line_id,quantity)
    values(v_batch_id,(v_alloc->>'production_order_line_id')::uuid,(v_alloc->>'quantity')::integer);
  end loop;
  if v_old_status in ('approved','partially_completed') then
    update public.production_orders set status='in_production',updated_at=now() where id=p_order_id;
  end if;
  insert into public.audit_logs(table_name,record_id,action_type,new_data,performed_by)
  values('production_batches',v_batch_id,'INSERT',jsonb_build_object('batch_number',v_batch_number,'production_order_id',p_order_id,'allocated_quantity',v_total,'line_count',jsonb_array_length(p_allocations)),v_user);
  if v_old_status <> 'in_production' then
    insert into public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
    values('production_orders',p_order_id,'UPDATE',jsonb_build_object('status',v_old_status),jsonb_build_object('status','in_production'),v_user);
  end if;
  return v_batch_id;
end;
$$;

create or replace function public.update_production_batch_status_v1(
  p_batch_id uuid,p_status text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_user uuid := auth.uid(); v_role text; v_old_status text; v_order_id uuid;
  v_order_old_status text; v_order_new_status text; v_all_lines_complete boolean; v_any_quantity_complete boolean;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator') then raise exception 'FORBIDDEN'; end if;
  if p_status <> 'completed' then raise exception 'INVALID_BATCH_STATUS: Batch completion is permitted only after physical print verification.'; end if;
  select status,production_order_id into v_old_status,v_order_id from public.production_batches where id=p_batch_id for update;
  if not found then raise exception 'PRODUCTION_BATCH_NOT_FOUND'; end if;
  if v_old_status <> 'printed' then raise exception 'INVALID_BATCH_TRANSITION: A batch must have a verified printed state before completion.'; end if;
  update public.production_batches set status='completed',updated_at=now() where id=p_batch_id;
  insert into public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
  values('production_batches',p_batch_id,'UPDATE',jsonb_build_object('status',v_old_status),jsonb_build_object('status','completed'),v_user);
  select status into v_order_old_status from public.production_orders where id=v_order_id for update;
  select coalesce(bool_and(coalesce(done.completed_qty,0) >= pol.quantity),false),
         coalesce(bool_or(coalesce(done.completed_qty,0) > 0),false)
    into v_all_lines_complete,v_any_quantity_complete
  from public.production_order_lines pol
  left join (
    select pbl.production_order_line_id,sum(pbl.quantity)::integer as completed_qty
    from public.production_batch_lines pbl join public.production_batches pb on pb.id=pbl.batch_id
    where pb.production_order_id=v_order_id and pb.status='completed'
    group by pbl.production_order_line_id
  ) done on done.production_order_line_id=pol.id
  where pol.production_order_id=v_order_id;
  if v_all_lines_complete then v_order_new_status:='completed';
  elsif v_any_quantity_complete then v_order_new_status:='partially_completed';
  else v_order_new_status:='in_production'; end if;
  if v_order_old_status is distinct from v_order_new_status then
    update public.production_orders set status=v_order_new_status,updated_at=now() where id=v_order_id;
    insert into public.audit_logs(table_name,record_id,action_type,old_data,new_data,performed_by)
    values('production_orders',v_order_id,'UPDATE',jsonb_build_object('status',v_order_old_status),jsonb_build_object('status',v_order_new_status),v_user);
  end if;
  return p_batch_id;
end;
$$;

create or replace function public.update_production_order_status_v1(
  p_order_id uuid,
  p_status text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_old_status text;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator') then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('draft','planned','approved','in_production','partially_completed','completed','cancelled') then
    raise exception 'INVALID_PRODUCTION_ORDER_STATUS';
  end if;

  select status into v_old_status
  from public.production_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'PRODUCTION_ORDER_NOT_FOUND'; end if;
  if v_old_status = p_status then return p_order_id; end if;

  -- Production operators may submit drafts and start an already-approved order only.
  if v_role = 'Production Operator' then
    if not ((v_old_status = 'draft' and p_status = 'planned')
         or (v_old_status = 'approved' and p_status = 'in_production')) then
      raise exception 'FORBIDDEN_ORDER_TRANSITION';
    end if;
  else
    if p_status = 'cancelled' then
      if v_old_status in ('completed','cancelled') then
        raise exception 'INVALID_PRODUCTION_ORDER_TRANSITION: Terminal orders cannot be cancelled.';
      end if;
    elsif not (
      (v_old_status = 'draft' and p_status = 'planned')
      or (v_old_status = 'planned' and p_status in ('draft','approved'))
      or (v_old_status = 'approved' and p_status = 'in_production')
    ) then
      raise exception 'INVALID_PRODUCTION_ORDER_TRANSITION: % -> %', v_old_status, p_status;
    end if;
  end if;

  if p_status = 'in_production' and not exists (
    select 1 from public.production_batches b where b.production_order_id = p_order_id
  ) then
    raise exception 'PRODUCTION_BATCH_REQUIRED: Create a batch before starting production.';
  end if;

  if p_status = 'partially_completed' then
    raise exception 'PARTIAL_COMPLETION_DERIVED: This status is derived from completed batch allocations and cannot be set manually.';
  end if;

  if p_status = 'completed' then
    raise exception 'ORDER_COMPLETION_DERIVED: The order completes automatically when every ordered quantity has a completed batch.';
  end if;

  update public.production_orders
  set status = p_status,
      approved_by = case when p_status = 'approved' then v_user else approved_by end,
      updated_at = now()
  where id = p_order_id;

  insert into public.audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
  values (
    'production_orders', p_order_id, 'UPDATE',
    jsonb_build_object('status',v_old_status),
    jsonb_build_object('status',p_status), v_user
  );
  return p_order_id;
end;
$$;

create or replace function public.update_print_job_status_v1(
  p_job_id uuid,
  p_status text,
  p_error_message text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_meta jsonb;
  v_current text;
begin
  if v_user is null then raise exception 'UNAUTHORIZED'; end if;
  v_role := public.get_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Printing Operator') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('processing','paused','failed','cancelled') then
    raise exception 'INVALID_PRINT_JOB_STATUS: The client cannot mark a job printed or request an unsupported status.';
  end if;

  select job_metadata into v_meta from public.print_jobs where id = p_job_id for update;
  if not found then raise exception 'PRINT_JOB_NOT_FOUND'; end if;
  if jsonb_typeof(v_meta) is distinct from 'object' then v_meta := '{}'::jsonb; end if;
  v_current := coalesce(v_meta->>'status', 'pending');

  if not (
      (v_current = 'pending' and p_status in ('processing','cancelled'))
      or (v_current = 'processing' and p_status in ('paused','failed','cancelled'))
      or (v_current = 'paused' and p_status in ('processing','cancelled'))
      or (v_current = 'failed' and p_status in ('processing','cancelled'))
  ) then
    raise exception 'INVALID_PRINT_JOB_TRANSITION: % -> %', v_current, p_status;
  end if;

  v_meta := v_meta || jsonb_build_object(
    'status', p_status,
    'error_message', nullif(trim(coalesce(p_error_message,'')), '')
  );
  update public.print_jobs set job_metadata = v_meta where id = p_job_id;
  insert into public.audit_logs(table_name, record_id, action_type, old_data, new_data, performed_by)
  values ('print_jobs', p_job_id, 'UPDATE', jsonb_build_object('status',v_current), jsonb_build_object('status',p_status), v_user);
  return p_job_id;
end;
$$;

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
  IF v_role IS NULL OR v_role NOT IN ('Administrator', 'Customer Service User') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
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
  IF v_role IS NULL OR v_role NOT IN ('Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User') THEN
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

-- Existing EXECUTE ACLs are preserved by CREATE OR REPLACE; compare the post-deploy ACL
-- inventory with the pre-deploy inventory before Staging acceptance.
COMMIT;
