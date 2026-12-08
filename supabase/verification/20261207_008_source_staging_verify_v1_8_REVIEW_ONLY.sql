-- Read-only verification for migration 008 source workbook staging seed.
SELECT 'raw_materials_source' AS table_name,count(*) AS actual_rows,251 AS expected_rows,count(*)=251 AS pass
FROM sleepee_import_staging.raw_materials_source
UNION ALL SELECT 'bom_components_source',count(*),1260,count(*)=1260 FROM sleepee_import_staging.bom_components_source
UNION ALL SELECT 'operating_times_source',count(*),43,count(*)=43 FROM sleepee_import_staging.operating_times_source
UNION ALL SELECT 'model_review_source',count(*),41,count(*)=41 FROM sleepee_import_staging.model_review_source
UNION ALL SELECT 'model_specs_source',count(*),23,count(*)=23 FROM sleepee_import_staging.model_specs_source
UNION ALL SELECT 'construction_sections_source',count(*),272,count(*)=272 FROM sleepee_import_staging.construction_sections_source;

SELECT arabic_name_mapping_status,count(*) AS rows
FROM sleepee_import_staging.raw_materials_source GROUP BY arabic_name_mapping_status ORDER BY arabic_name_mapping_status;
SELECT mapping_status,count(*) AS rows
FROM sleepee_import_staging.bom_components_source GROUP BY mapping_status ORDER BY mapping_status;
SELECT bom_material_review_status,count(*) AS rows
FROM sleepee_import_staging.model_review_source GROUP BY bom_material_review_status ORDER BY bom_material_review_status;
SELECT routing_review_status,count(*) AS rows
FROM sleepee_import_staging.model_review_source GROUP BY routing_review_status ORDER BY routing_review_status;

SELECT tablename,rowsecurity FROM pg_tables
WHERE schemaname='sleepee_import_staging' ORDER BY tablename;
SELECT grantee,table_name,privilege_type FROM information_schema.role_table_grants
WHERE table_schema='sleepee_import_staging' AND grantee IN ('anon','authenticated','PUBLIC')
ORDER BY table_name,grantee,privilege_type;
