-- READ ONLY verification for proposed migration 020. Run only after approved Staging deployment.
SELECT
  to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)') IS NOT NULL AS pr_rpc_exists,
  position('purchase_pack_qty' in pg_get_functiondef(to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)'))) > 0 AS applies_purchase_pack,
  position('minimum_order_qty' in pg_get_functiondef(to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)'))) > 0 AS applies_minimum_order,
  position('MRP_RUN_ALREADY_HAS_ACTIVE_PR' in pg_get_functiondef(to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)'))) > 0 AS prevents_duplicate_active_pr,
  position('MRP_MATERIAL_MASTER_OR_UOM_INVALID' in pg_get_functiondef(to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)'))) > 0 AS validates_material_and_uom;
