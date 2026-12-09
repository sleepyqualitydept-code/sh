-- Sleepee v2.2.2 — Supabase pre-deployment preflight
-- READ ONLY. Run this BEFORE Migration 038. It makes no schema or data changes.
BEGIN TRANSACTION READ ONLY;

-- 1) Confirm the exact database/role/version receiving the review.
SELECT current_database() AS database_name,
       current_user AS current_role,
       current_setting('server_version') AS postgres_version,
       current_setting('server_version_num') AS server_version_num,
       current_setting('transaction_read_only') AS transaction_read_only;

-- 2) Confirm that every RPC signature replaced by Migration 038 exists exactly.
WITH expected(signature) AS (
  VALUES
    ('public.activate_warranty(uuid,uuid,jsonb,text,date)'),
    ('public.record_warranty_event(uuid,text,text,jsonb)'),
    ('public.record_application_event_v2(text,uuid,text,jsonb)'),
    ('public.create_service_case_v2(uuid,uuid,text,text,text)'),
    ('public.record_service_case_note(uuid,text)'),
    ('public.admin_set_user_role(uuid,text)'),
    ('public.create_replacement_request_for_case_v1(uuid,text)'),
    ('public.update_replacement_status_v2(uuid,text)'),
    ('public.approve_replacement_v2(uuid,uuid)'),
    ('public.generate_serials(uuid,integer)'),
    ('public.get_dashboard_kpis()'),
    ('public.create_production_order_v1(jsonb,text)'),
    ('public.replace_production_order_lines_v1(uuid,jsonb)'),
    ('public.create_production_batch_v1(uuid,jsonb)'),
    ('public.update_production_batch_status_v1(uuid,text)'),
    ('public.update_production_order_status_v1(uuid,text)'),
    ('public.update_print_job_status_v1(uuid,text,text)'),
    ('public.update_service_case_status_v2(uuid,text)'),
    ('public.global_search(text)')
)
SELECT signature,
       to_regprocedure(signature) IS NOT NULL AS exists_exact_signature,
       CASE WHEN to_regprocedure(signature) IS NOT NULL
            THEN pg_get_function_result(to_regprocedure(signature)) END AS return_type,
       CASE WHEN to_regprocedure(signature) IS NOT NULL
            THEN (SELECT prosecdef FROM pg_proc WHERE oid=to_regprocedure(signature)) END AS security_definer
FROM expected
ORDER BY signature;

-- 3) Report actual columns used by the replacement RPC definitions.
WITH expected(table_name, column_name) AS (
  VALUES
    ('user_roles','user_id'),('user_roles','role_name'),
    ('profiles','id'),('customers','id'),('customers','full_name'),('customers','phone'),('customers','alternative_phone'),('customers','national_id'),('customers','governorate'),('customers','city'),('customers','address'),
    ('service_cases','id'),('service_cases','case_number'),('service_cases','case_type'),('service_cases','status'),('service_cases','customer_id'),('service_cases','serial_id'),('service_cases','subject'),('service_cases','description'),('service_cases','assigned_to'),('service_cases','updated_at'),
    ('service_case_notes','id'),('service_case_notes','service_case_id'),('service_case_notes','note_text'),('service_case_notes','created_by'),
    ('serial_numbers','id'),('serial_numbers','serial_number'),('serial_numbers','model_id'),('serial_numbers','batch_id'),('serial_numbers','status'),('serial_numbers','production_date'),('serial_numbers','updated_at'),
    ('serial_history','serial_id'),('serial_history','event_type'),('serial_history','event_date'),('serial_history','notes'),('serial_history','created_by'),
    ('warranty_activations','id'),('warranty_activations','serial_id'),('warranty_activations','customer_id'),('warranty_activations','invoice_number'),('warranty_activations','invoice_date'),('warranty_activations','activated_by'),('warranty_activations','duration_years'),('warranty_activations','warranty_end_date'),('warranty_activations','created_at'),
    ('warranty_policies','level_type'),('warranty_policies','model_id'),('warranty_policies','brand_id'),('warranty_policies','category_id'),('warranty_policies','duration_years'),('warranty_policies','is_active'),
    ('models','id'),('models','brand_id'),('models','category_id'),('brands','id'),('categories','id'),('product_types','id'),('mattress_sizes','id'),
    ('replacement_requests','id'),('replacement_requests','request_number'),('replacement_requests','service_case_id'),('replacement_requests','status'),
    ('replacement_history','id'),('audit_logs','id'),('audit_logs','table_name'),('audit_logs','record_id'),('audit_logs','action_type'),('audit_logs','old_data'),('audit_logs','new_data'),('audit_logs','performed_by'),
    ('production_orders','id'),('production_orders','order_number'),('production_orders','status'),('production_orders','sales_channel'),('production_orders','created_by'),('production_orders','updated_at'),
    ('production_order_lines','id'),('production_order_lines','production_order_id'),('production_order_lines','product_type_id'),('production_order_lines','category_id'),('production_order_lines','brand_id'),('production_order_lines','model_id'),('production_order_lines','mattress_size_id'),('production_order_lines','width_cm'),('production_order_lines','length_cm'),('production_order_lines','height_cm'),('production_order_lines','quantity'),
    ('production_batches','id'),('production_batches','batch_number'),('production_batches','production_order_id'),('production_batches','status'),('production_batches','updated_at'),
    ('production_batch_lines','batch_id'),('production_batch_lines','production_order_line_id'),('production_batch_lines','quantity'),
    ('print_jobs','id'),('print_jobs','job_metadata'),('print_jobs','printer_name'),('print_jobs','copies'),('print_jobs','created_at'),
    ('label_templates','id')
)
SELECT e.table_name,
       e.column_name,
       (c.column_name IS NOT NULL) AS exists_exact_column,
       c.data_type,
       c.udt_name
FROM expected e
LEFT JOIN information_schema.columns c
  ON c.table_schema='public'
 AND c.table_name=e.table_name
 AND c.column_name=e.column_name
ORDER BY e.table_name,e.column_name;

-- 4) Current function ACLs for the most sensitive entry points.
SELECT p.oid::regprocedure AS function_signature,
       r.rolname AS grantee,
       x.privilege_type,
       x.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) x
JOIN pg_roles r ON r.oid=x.grantee
WHERE n.nspname='public'
  AND p.oid IN (
    to_regprocedure('public.admin_set_user_role(uuid,text)'),
    to_regprocedure('public.create_replacement_request_for_case_v1(uuid,text)'),
    to_regprocedure('public.approve_replacement_v2(uuid,uuid)'),
    to_regprocedure('public.get_dashboard_kpis()'),
    to_regprocedure('public.global_search(text)'),
    to_regprocedure('public.update_service_case_status_v2(uuid,text)')
  )
ORDER BY 1,2,3;

-- 5) Show current source for functions whose business behavior must not drift.
SELECT p.oid::regprocedure AS function_signature,
       pg_get_functiondef(p.oid) AS current_definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public'
  AND p.oid IN (
    to_regprocedure('public.activate_warranty(uuid,uuid,jsonb,text,date)'),
    to_regprocedure('public.create_service_case_v2(uuid,uuid,text,text,text)'),
    to_regprocedure('public.create_replacement_request_for_case_v1(uuid,text)'),
    to_regprocedure('public.update_replacement_status_v2(uuid,text)'),
    to_regprocedure('public.approve_replacement_v2(uuid,uuid)'),
    to_regprocedure('public.update_service_case_status_v2(uuid,text)'),
    to_regprocedure('public.global_search(text)')
  )
ORDER BY 1;

ROLLBACK;
