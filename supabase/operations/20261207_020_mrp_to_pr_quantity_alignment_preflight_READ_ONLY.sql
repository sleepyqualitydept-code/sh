-- READ ONLY preflight. No schema or data mutation.
SELECT
  to_regclass('public.material_plan_runs') AS material_plan_runs,
  to_regclass('public.material_plan_requirements') AS material_plan_requirements,
  to_regclass('public.raw_materials') AS raw_materials,
  to_regclass('public.purchase_requisitions') AS purchase_requisitions,
  to_regclass('public.purchase_requisition_lines') AS purchase_requisition_lines,
  to_regprocedure('public.sleepee_v18_create_requisition(uuid,text,date,text)') AS current_pr_rpc;
