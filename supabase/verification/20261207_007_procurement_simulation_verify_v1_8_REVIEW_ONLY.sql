-- SLEEPEE v1.8 migration 007 — read-only verification.

SELECT fn, to_regprocedure(signature) IS NOT NULL AS present,
       CASE WHEN to_regprocedure(signature) IS NOT NULL THEN 'PASS' ELSE 'NOT DEPLOYED / FAIL IF 007 WAS RUN' END AS result
FROM (VALUES
 ('sleepee_v18_release_production_plan','public.sleepee_v18_release_production_plan(uuid)'),
 ('sleepee_v18_promote_scenario_to_plan','public.sleepee_v18_promote_scenario_to_plan(uuid,text,text)'),
 ('sleepee_v18_create_order_from_plan','public.sleepee_v18_create_order_from_plan(uuid)'),
 ('sleepee_v18_create_requisition','public.sleepee_v18_create_requisition(uuid,text,date,text)'),
 ('sleepee_v18_submit_requisition','public.sleepee_v18_submit_requisition(uuid)'),
 ('sleepee_v18_approve_requisition','public.sleepee_v18_approve_requisition(uuid)'),
 ('sleepee_v18_create_purchase_order','public.sleepee_v18_create_purchase_order(uuid,uuid,uuid,text,date,character)'),
 ('sleepee_v18_submit_supplier_quote','public.sleepee_v18_submit_supplier_quote(uuid,uuid,text,character,date,integer,jsonb)'),
 ('sleepee_v18_approve_purchase_order','public.sleepee_v18_approve_purchase_order(uuid)'),
 ('sleepee_v18_create_goods_receipt','public.sleepee_v18_create_goods_receipt(uuid,uuid,text,jsonb)'),
 ('sleepee_v18_inspect_goods_receipt','public.sleepee_v18_inspect_goods_receipt(uuid,jsonb)'),
 ('sleepee_v18_run_capacity_simulation','public.sleepee_v18_run_capacity_simulation(uuid)')
) x(fn,signature) ORDER BY fn;

SELECT tablename, rowsecurity FROM pg_tables t JOIN pg_class c ON c.relname=t.tablename JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname=t.schemaname WHERE t.schemaname='public' AND t.tablename IN ('purchase_supplier_quotes','purchase_supplier_quote_lines');
SELECT policyname,tablename,cmd FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'sleepee_v18_purchase_supplier_%' ORDER BY tablename,policyname;
