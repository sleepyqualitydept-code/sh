-- Read-only verification for proposed migration 012.
SELECT
  to_regprocedure('public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text)') IS NOT NULL AS save_material_rpc_exists,
  has_function_privilege('authenticated','public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text)','EXECUTE') AS authenticated_can_save,
  has_function_privilege('anon','public.sleepee_v22_save_raw_material(uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,numeric,integer,boolean,text)','EXECUTE') AS anon_can_save,
  has_table_privilege('authenticated','public.raw_materials','SELECT') AS authenticated_can_read,
  has_table_privilege('authenticated','public.raw_materials','INSERT') AS authenticated_direct_insert,
  has_table_privilege('authenticated','public.raw_materials','UPDATE') AS authenticated_direct_update,
  has_table_privilege('authenticated','public.raw_materials','DELETE') AS authenticated_direct_delete;

-- Expected: RPC exists, authenticated execute/read are true, anon execute and direct DML are false.
