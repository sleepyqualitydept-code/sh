-- Read-only preflight for Sleepee v1.11 Migration 018.
SELECT to_regclass('public.service_cases') AS service_cases,
       to_regclass('public.service_case_notes') AS service_case_notes,
       to_regclass('public.audit_logs') AS audit_logs,
       to_regclass('public.customers') AS customers,
       to_regclass('public.serial_numbers') AS serial_numbers,
       to_regclass('public.replacement_requests') AS replacement_requests,
       to_regclass('public.print_jobs') AS print_jobs,
       to_regprocedure('public.get_current_user_role()') AS get_current_user_role;

SELECT status, count(*) AS service_case_count
FROM public.service_cases
GROUP BY status
ORDER BY status;

SELECT role_name, count(*) AS assigned_users
FROM public.user_roles
GROUP BY role_name
ORDER BY role_name;


SELECT role_name,
       role_name IN ('Administrator','Customer Service User') AS can_open_customer_service,
       role_name IN ('Administrator','Production Manager','Production Operator') AS can_open_production_and_serialization,
       role_name IN ('Administrator','Warranty Manager','Customer Service User','Read Only User') AS can_open_warranty
FROM public.user_roles
GROUP BY role_name
ORDER BY role_name;
