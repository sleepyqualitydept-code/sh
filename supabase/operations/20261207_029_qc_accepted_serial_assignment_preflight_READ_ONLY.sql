-- READ ONLY preflight. Do not execute the proposed migration until all dependencies are confirmed.
SELECT to_regclass('public.production_qc_good_output_posts') AS qc_post_table,
       to_regclass('public.production_rework_events') AS rework_table,
       to_regclass('public.production_stage_events') AS stage_table,
       to_regclass('public.serial_numbers') AS serial_table,
       to_regclass('public.production_batch_lines') AS batch_line_table,
       to_regclass('public.production_order_lines') AS order_line_table,
       to_regclass('public.audit_logs') AS audit_table,
       to_regprocedure('public.get_current_user_role()') AS role_helper;
