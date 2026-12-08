import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(root, dir), {withFileTypes:true}).flatMap(e => {
  const rel = path.posix.join(dir, e.name);
  if (e.isDirectory()) return ['node_modules','.git','dist','archive'].includes(e.name) ? [] : walk(rel);
  return [rel];
});
const sourceFiles = walk('src').filter(p => /\.(ts|tsx|js|jsx)$/.test(p));
const migrationPaths = [
  'supabase/proposed-migrations/20261010_001_sleepee_foundation_schema_v1_6_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261010_002_sleepee_runtime_contracts_v1_6_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261010_003_sleepee_authorization_policies_v1_6_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261010_004_sleepee_realtime_publication_v1_7_REVIEW_ONLY.sql'
];
const migrations = migrationPaths.map(read);
const v18MigrationPaths = [
  'supabase/proposed-migrations/20261207_005_supply_chain_planning_simulation_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_006_sleepee_operational_engines_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_007_procurement_simulation_planning_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_008_source_workbook_staging_seed_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_009_scenario_line_management_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_010_inventory_execution_controls_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_011_source_data_quality_review_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_012_raw_material_master_control_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_013_engineering_version_lifecycle_v1_8_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_014_inventory_bucket_count_v1_8_REVIEW_ONLY.sql'
];
const v18Migrations = v18MigrationPaths.map(read);
const v19MigrationPaths = [
  'supabase/proposed-migrations/20261207_015_auto_release_cancelled_order_reservations_v1_9_REVIEW_ONLY.sql'
];
const v19Migrations = v19MigrationPaths.map(read);
const v110MigrationPaths = ['supabase/proposed-migrations/20261207_016_planning_cost_model_and_bom_candidate_review_REVIEW_ONLY.sql'];
const v110Migrations = v110MigrationPaths.map(read);
const v111MigrationPaths = [
  'supabase/proposed-migrations/20261207_017_in_app_notifications_REVIEW_ONLY.sql',
  'supabase/proposed-migrations/20261207_018_service_case_workflow_and_search_alignment_REVIEW_ONLY.sql'
];
const v111Migrations = v111MigrationPaths.map(read);
const v1121MigrationPaths = ['supabase/proposed-migrations/20261207_021_order_line_bom_reservations_REVIEW_ONLY.sql'];
const v1121Migrations = v1121MigrationPaths.map(read);
const v1122MigrationPaths = ['supabase/proposed-migrations/20261207_022_routing_stage_material_issue_REVIEW_ONLY.sql'];
const v1122Migrations = v1122MigrationPaths.map(read);
const v1123MigrationPaths = ['supabase/proposed-migrations/20261207_023_production_material_waste_returns_REVIEW_ONLY.sql'];
const v1123Migrations = v1123MigrationPaths.map(read);
const v1124MigrationPaths = ['supabase/proposed-migrations/20261207_024_production_material_reconciliation_report_REVIEW_ONLY.sql'];
const v1124Migrations = v1124MigrationPaths.map(read);
const v1125MigrationPaths = ['supabase/proposed-migrations/20261207_025_production_stage_execution_REVIEW_ONLY.sql'];
const v1125Migrations = v1125MigrationPaths.map(read);
const v1126MigrationPaths = ['supabase/proposed-migrations/20261207_026_production_defect_disposition_REVIEW_ONLY.sql'];
const v1126Migrations = v1126MigrationPaths.map(read);
const v1130MigrationPaths = ['supabase/proposed-migrations/20261207_027_production_rework_execution_qc_REVIEW_ONLY.sql'];
const v1130Migrations = v1130MigrationPaths.map(read);
const v1131MigrationPaths = ['supabase/proposed-migrations/20261207_028_qc_accepted_good_output_posting_REVIEW_ONLY.sql'];
const v1131Migrations = v1131MigrationPaths.map(read);
const v1132MigrationPaths = ['supabase/proposed-migrations/20261207_029_qc_accepted_serial_assignment_REVIEW_ONLY.sql'];
const v1132Migrations = v1132MigrationPaths.map(read);
const v1134MigrationPaths = ['supabase/proposed-migrations/20261207_030_production_scrap_execution_register_REVIEW_ONLY.sql'];
const v1134Migrations = v1134MigrationPaths.map(read);
const v202MigrationPaths = ['supabase/proposed-migrations/20261208_031_material_pick_dispatch_department_custody_REVIEW_ONLY.sql'];
const v202Migrations = v202MigrationPaths.map(read);
const v205MigrationPaths = ['supabase/proposed-migrations/20261208_032_department_material_shortage_control_REVIEW_ONLY.sql'];
const v205Migrations = v205MigrationPaths.map(read);
const v214MigrationPaths = ['supabase/proposed-migrations/20261208_034_engineering_review_approval_ledger_REVIEW_ONLY.sql'];
const v214Migrations = v214MigrationPaths.map(read);
const notificationMigration = v111Migrations[0];
const workflowMigration = v111Migrations[1];
const migration015RollbackPath = 'supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql';
const migration015Rollback = read(migration015RollbackPath);
const normalizeSql = (value) => value.replace(/\s+/g, ' ').trim();
const functionDefinition = (sql, name) => {
  const start = sql.toLowerCase().indexOf(`create or replace function public.${name.toLowerCase()}(`);
  assert.ok(start >= 0, `Missing function definition for ${name}`);
  const dollarEnd = sql.indexOf('$$;', start);
  assert.ok(dollarEnd >= 0, `Missing function terminator for ${name}`);
  const bodyEnd = sql.lastIndexOf('END;', dollarEnd);
  assert.ok(bodyEnd >= start, `Missing function END for ${name}`);
  return normalizeSql(sql.slice(start, dollarEnd + 3));
};
assert.equal(
  functionDefinition(migration015Rollback, 'sleepee_v20_reserve_inventory'),
  functionDefinition(read('supabase/proposed-migrations/20261207_010_inventory_execution_controls_v1_8_REVIEW_ONLY.sql'), 'sleepee_v20_reserve_inventory'),
  'Migration 015 rollback must restore the exact pre-015 inventory reservation RPC body'
);
assert.equal(
  functionDefinition(migration015Rollback, 'sleepee_v18_create_order_from_plan'),
  functionDefinition(read('supabase/proposed-migrations/20261207_007_procurement_simulation_planning_v1_8_REVIEW_ONLY.sql'), 'sleepee_v18_create_order_from_plan'),
  'Migration 015 rollback must restore the exact pre-015 plan-to-order RPC body'
);
const allSource = sourceFiles.map(read).join('\n');
const defectDispositionMigration = read('supabase/proposed-migrations/20261207_026_production_defect_disposition_REVIEW_ONLY.sql');
assert.ok(defectDispositionMigration.includes('FOR UPDATE') && defectDispositionMigration.includes('PRODUCTION_DEFECT_DISPOSITION_EXCEEDS_REPORTED_QUANTITY'), 'Defect disposition must lock the defect event and enforce cumulative quantity caps');
assert.ok(defectDispositionMigration.includes('BEFORE UPDATE OR DELETE') && defectDispositionMigration.includes('audit_logs'), 'Defect decisions must be append-only and audited');
assert.ok(/rpc\(['"]sleepee_v30_dispose_production_defect['"]/.test(read('src/api/productionExecutionApi.ts')), 'Defect disposition API must use the controlled server RPC');

const runtime = migrations[1];
const foundation = migrations[0];
const authz = migrations[2];
const canonicalReferencePath = 'docs/reference/Sleepee_Single_Source_Of_Truth_v1.0_Portable_Reference.md';
const canonicalReferenceHash = createHash('sha256').update(read(canonicalReferencePath)).digest('hex');
assert.equal(canonicalReferenceHash, '42760475c3b7e3058f33fcc0539abacd05aef0c6826c947ba5fd960c1caeb36f', 'Canonical SSoT must remain byte-for-byte unchanged');
const roles = ['Administrator','Production Manager','Production Operator','Printing Operator','Customer Service User','Warranty Manager','Read Only User'];
const perms = read('src/security/permissions.ts');
for (const role of roles) assert.ok(perms.includes(`'${role}'`), `Missing canonical role: ${role}`);
for (const obsolete of ['Warranty Officer','Customer Service Agent','Service Manager']) {
  assert.ok(!allSource.includes(obsolete), `Obsolete role alias remains in active application source: ${obsolete}`);
}
assert.ok(foundation.includes('create table public.models'), 'Canonical models entity missing');
assert.ok(!/create\s+table\s+(if\s+not\s+exists\s+)?public\.products\b/i.test(foundation), 'Duplicate products table must not be created');
for (const rpc of ['activate_warranty','record_warranty_event','generate_serials','create_service_case_v2','record_service_case_note','update_service_case_status_v2','create_replacement_request_for_case_v1','update_replacement_status_v2','approve_replacement_v2','admin_set_user_role','public_verify_warranty','global_search','get_dashboard_kpis','update_print_job_status_v1','replace_production_order_lines_v1','update_production_batch_status_v1','update_production_order_status_v1','create_production_order_v1','create_production_batch_v1']) {
  assert.ok(new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${rpc}\\b`, 'i').test(runtime), `Missing runtime RPC: ${rpc}`);
}
for (const bad of [/\bdrop\s+(table|schema|function|policy)\b/i,/\btruncate\s+table\b/i]) {
  for (let i=0;i<migrations.length;i++) assert.ok(!bad.test(migrations[i]), `Destructive SQL pattern ${bad} in ${migrationPaths[i]}`);
}
assert.ok(!/\bdelete\s+from\b/i.test(migrations[0]), 'Foundation migration must not delete business rows');
assert.ok(!/\bdelete\s+from\b/i.test(migrations[2]), 'Authorization migration must not delete business rows');
assert.ok(/delete from public\.production_order_lines where production_order_id=p_order_id/i.test(runtime), 'Atomic order line replacement must be scoped to one explicitly requested draft order');
assert.ok(runtime.includes("if p_status not in ('processing','paused','failed','cancelled')"), 'Print success status must remain blocked');
assert.ok(authz.includes('sleepee_v16_warranty_activations_select'), 'Warranty read RLS policy missing');
assert.ok(!/or public\.get_current_user_role\(\) in \('Customer Service User','Warranty Manager'\)/i.test(authz), 'Customer Service/Warranty roles must not read every user profile');
assert.ok(workflowMigration.includes("AND v_role IN ('Administrator','Production Manager','Production Operator')"), 'Global search order/batch results must be production-role scoped in Migration 018');
assert.ok(workflowMigration.includes("AND v_role IN ('Administrator','Customer Service User')") && workflowMigration.includes('FROM public.replacement_requests rr'), 'Global search replacement results must be Customer Service/Admin scoped');
assert.ok(workflowMigration.includes("AND v_role IN ('Administrator','Printing Operator','Production Manager','Read Only User')") && workflowMigration.includes('FROM public.print_jobs pj'), 'Global search print-job results must be scoped to printing workspace roles');
assert.ok(workflowMigration.includes("AND v_role IN ('Administrator','Production Manager','Production Operator','Customer Service User','Warranty Manager','Read Only User')"), 'Global serial search must route only to roles with the relevant serialization or warranty workspace');
assert.ok(foundation.includes("job_metadata jsonb not null default '{}'::jsonb"), 'Print jobs must store structured metadata in a JSONB column');
assert.ok(runtime.includes('select job_metadata into v_meta from public.print_jobs'), 'Print status RPC must update job_metadata, not printer_name');
assert.ok(runtime.includes('update public.print_jobs set job_metadata = v_meta'), 'Print status persistence must target job_metadata');
assert.ok(/job_metadata:\s*metaPayload/.test(read('src/api/printJobsApi.ts')), 'Print API must persist structured JSONB metadata');
assert.ok(/printer_name:\s*printerName/.test(read('src/api/printJobsApi.ts')), 'Print API must keep printer_name as a plain printer identifier');
assert.ok(/job_metadata/.test(read('src/api/printHistoryApi.ts')), 'Reprint must load immutable template snapshot from normalized job metadata');
// v1.8 proposed migration checks: prevent known aggregate fan-out regressions.
const v18MigrationPath = 'supabase/proposed-migrations/20261207_005_supply_chain_planning_simulation_v1_8_REVIEW_ONLY.sql';
const v18Migration = read(v18MigrationPath);
const inventoryView = v18Migration.split('CREATE OR REPLACE VIEW public.vw_inventory_position')[1]?.split('-- ---------------------------------------------------------------------------')[0] || '';
assert.ok(inventoryView.includes('GROUP BY material_id, warehouse_id'), 'Inventory position must aggregate at warehouse grain because reservations do not carry location/lot keys');
assert.ok(!/GROUP BY material_id, warehouse_id, location_id, lot_id/.test(inventoryView), 'Inventory position must not repeat warehouse-level reservations across lot/location rows');
const batchView = v18Migration.split('CREATE OR REPLACE VIEW public.vw_production_batch_progress')[1]?.split('-- ---------------------------------------------------------------------------')[0] || '';
assert.ok(batchView.includes('WITH allocated AS') && batchView.includes('serials AS'), 'Batch quantities and serial counts must be aggregated separately to avoid fan-out multiplication');
const planProgressView = v18Migration.split('CREATE OR REPLACE VIEW public.vw_production_plan_line_progress')[1]?.split('-- ---------------------------------------------------------------------------')[0] || '';
assert.ok(planProgressView.includes('batch_progress_by_plan_line'), 'Plan progress must aggregate order-line progress to one row per plan line');
assert.ok(fs.existsSync(path.join(root,'supabase/seeds/README_AR.md')), 'Missing explicit source-data gate for the 251-material seed');
const realtime = migrations[3];
assert.ok(realtime.includes('alter publication supabase_realtime add table'), 'Realtime publication migration must add only the subscribed tables');
assert.ok(realtime.includes("'replacement_requests'"), 'Realtime publication must include replacement requests subscription');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261010_004_realtime_verify_v1_7_REVIEW_ONLY.sql')), 'Realtime read-only verification query missing');
assert.ok(!/create policy[^;]+on public\.warranty_activations[^;]+for\s+(insert|update|delete|all)/is.test(authz), 'Direct warranty mutation policy must not exist');
assert.ok(!/create policy[^;]+on public\.serial_numbers[^;]+for\s+(insert|update|delete|all)/is.test(authz), 'Direct serial mutation policy must not exist');
assert.ok(!/create policy[^;]+on public\.print_jobs[^;]+for\s+(update|delete|all)/is.test(authz), 'Direct print job update policy must not exist');
assert.ok(!/create policy[^;]+on public\.production_batches[^;]+for\s+update/is.test(authz), 'Direct production-batch update policy must not exist');
assert.ok(!/create policy[^;]+on public\.production_order_lines[^;]+for\s+(update|delete|all)/is.test(authz), 'Order-line edits must use an atomic RPC');
assert.ok(!/\.from\(['"]products['"]\)/.test(allSource), 'An API still directly queries products');
assert.ok(/rpc\(['"]update_print_job_status_v1['"]/.test(read('src/api/printJobsApi.ts')), 'Print job status API does not use the controlled RPC');
assert.ok(/rpc\(['"]create_production_order_v1['"]/.test(read('src/api/productionOrdersApi.ts')), 'Production order creation must use an atomic RPC');
assert.ok(/p_sales_channel:\s*salesChannel/.test(read('src/api/productionOrdersApi.ts')), 'Production order creation must persist its selected canonical sales channel');
assert.ok(/قناة البيع/.test(read('src/components/ProductionView.tsx')) && /قناة البيع/.test(read('src/components/ProductionWizardView.tsx')), 'Both production entry points must require a sales channel');
assert.ok(/rpc\(['"]create_production_batch_v1['"]/.test(read('src/api/batchesApi.ts')), 'Batch creation must use an atomic RPC');
assert.ok(foundation.includes('create table public.production_batch_lines'), 'Batch-to-order-line allocation table missing');
assert.ok(authz.includes('sleepee_v16_batch_lines_select'), 'Batch allocation read policy missing');
assert.ok(!/create policy[^;]+on public\.production_batch_lines[^;]+for\s+(insert|update|delete|all)/is.test(authz), 'Batch allocations must be written only by the atomic RPC');
assert.ok(runtime.includes('BATCH_ALLOCATION_EXCEEDS_ORDER_LINE'), 'Batch allocation must enforce ordered quantity caps');
assert.ok(runtime.includes('PARTIAL_COMPLETION_DERIVED'), 'Partial completion must be derived from completed batch allocations');
assert.ok(/p_allocations jsonb/.test(runtime), 'Batch allocation RPC must accept explicit order-line quantities');
assert.ok(/p_allocations:\s*allocations/.test(read('src/api/batchesApi.ts')), 'Batch API must pass explicit allocations to its RPC');
assert.ok(/openBatchAllocation/.test(read('src/components/ProductionView.tsx')), 'Production UI must allow partial batch quantity allocation');
assert.ok(/rpc\(['"]update_production_order_status_v1['"]/.test(read('src/api/productionOrdersApi.ts')), 'Production order status API does not use the guarded RPC');
assert.ok(!/\.from\(['"]production_orders['"]\)[\s\S]{0,220}\.update\s*\(/.test(read('src/api/productionOrdersApi.ts')), 'Production order status must not be updated directly from the browser');
assert.ok(runtime.includes("v_role in ('Administrator','Customer Service User','Warranty Manager')"), 'Global search must scope customer/service-case records to service roles');
assert.ok(runtime.includes('AUDIT_TABLE_NOT_ALLOWED'), 'Application audit RPC must enforce a business-table allowlist');
assert.ok(runtime.includes('FORBIDDEN_AUDIT_SCOPE'), 'Application audit RPC must enforce role-to-table scope');
assert.ok(runtime.includes('SERIAL_NOT_SOLD'), 'Warranty RPC must require printed/sold serial and consumer invoice');
assert.ok(/insert into public\.serial_history\(serial_id, event_type, event_date, notes, created_by\)[\s\S]{0,180}values \(p_serial_id, 'service'/i.test(runtime), 'Opening a service case must append serial service history');
assert.ok(!/security definer\s+security definer/i.test(runtime), 'Duplicate SECURITY DEFINER clause found in runtime SQL');
assert.ok(/v_order\.status not in \('draft','planned'\)/.test(runtime), 'Order-line replacement must be limited to draft/planned orders');
assert.ok(runtime.includes('or c.phone ilike'), 'Global search must support customer phone search');
assert.ok(runtime.includes('wa.invoice_number ilike'), 'Global search must support invoice number search');
assert.ok(runtime.includes('group by pol.model_id'), 'Serial generation must support multi-model orders');
assert.ok(!/grant select, insert, update, delete on public\.production_orders to authenticated/i.test(authz), 'Direct production order UPDATE grant must remain disabled');
assert.ok(!/create policy[^;]+on public\.production_orders[^;]+for\s+update/is.test(authz), 'Direct production order UPDATE policy must remain disabled');
assert.ok(!/logAudit\(['"](?:GENERATE_SERIALS|UPDATE_BATCH_STATUS|CREATE_SERVICE_CASE|ADD_CASE_NOTE|UPDATE_CASE_STATUS|CREATE_REPLACEMENT|UPDATE_REPLACEMENT_STATUS|UPDATE_ORDER_STATUS)/.test(read('src/App.tsx')), 'RPC-owned events must not be written twice from the browser');
const serviceAttachmentsApi = read('src/api/serviceAttachmentsApi.ts');
const customerServiceView = read('src/components/CustomerServiceView.tsx');
assert.ok(foundation.includes("('service', 'service', false)"), 'Service attachments bucket must be private');
assert.ok(authz.includes("bucket_id='service'") && authz.includes("(storage.foldername(name))[1]"), 'Service storage object access must be restricted to an existing case folder');
assert.ok(serviceAttachmentsApi.includes("storage.from('service').upload(path") && serviceAttachmentsApi.includes("client.storage.from('service').remove([path])"), 'Service attachment writes must clean up orphaned Storage objects if metadata insertion fails');
assert.ok(serviceAttachmentsApi.includes('filePath.startsWith(`${caseId}/`)') && serviceAttachmentsApi.includes("createSignedUrl(filePath, expiresIn)"), 'Service attachment open links must be temporary and case-folder scoped');
assert.ok(customerServiceView.includes('serviceAttachmentsApi.getForCase(serviceCase.id)') && customerServiceView.includes('serviceAttachmentsApi.createSignedUrl(caseId, attachment.file_path)'), 'Customer Service 360 must reload and open saved case attachments');
assert.ok(customerServiceView.includes('await onAddCase({') && customerServiceView.includes('setCaseSubmitting(true)') && customerServiceView.includes('caseSubmitError'), 'Service case creation must await persistence and retain user input on failure');
assert.ok(customerServiceView.includes('await onAddTimelineNote(caseId, note') && customerServiceView.includes('noteError'), 'Service case note writes must await persistence and surface failures');
assert.ok(read('src/components/NotificationsBell.tsx').includes("print_job: 'تحديث مهمة طباعة'"), 'Print job notifications must be labelled as status updates, not new jobs only');

assert.ok(!/\.from\(['"]warranty_activations['"]\)\s*\.update|\.from\(['"]warranty_activations['"]\)\s*\.insert/.test(allSource), 'Client writes warranty activations directly');
assert.ok(/rpc\(['"]replace_production_order_lines_v1['"]/.test(read('src/api/productionOrdersApi.ts')), 'Order line replacement is not atomic');
assert.ok(/rpc\(['"]update_production_batch_status_v1['"]/.test(read('src/api/batchesApi.ts')), 'Batch status API does not use controlled RPC');
assert.ok(fs.existsSync(path.join(root,'docs/architecture/SLEEPEE_SYSTEM_CONTEXT.svg')), 'System SVG missing');
assert.ok(fs.existsSync(path.join(root,'docs/architecture/SLEEPEE_OPERATING_FLOW.svg')), 'Operating flow SVG missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/BOOTSTRAP_FIRST_ADMIN_TEMPLATE.sql')), 'First-admin bootstrap template missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_V18_PREFLIGHT_READ_ONLY.sql')), 'v1.8 read-only preflight SQL missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_006_ROLLBACK_FUNCTIONS_ONLY_REVIEW_ONLY.sql')), 'v1.8.1 function-only rollback SQL missing');
assert.ok(fs.existsSync(path.join(root,'supabase/proposed-migrations/20261207_007_procurement_simulation_planning_v1_8_REVIEW_ONLY.sql')), 'v1.8.2 procurement/simulation migration missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_007_procurement_simulation_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.2 procurement/simulation verifier missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_007_ROLLBACK_FUNCTIONS_ONLY_REVIEW_ONLY.sql')), 'v1.8.2 function-only rollback SQL missing');
assert.ok(fs.existsSync(path.join(root,'docs/quality/V1_8_2_INTEGRATION_WORK_STATUS_AR.md')), 'v1.8.2 integration status report missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_008_source_staging_preflight_read_only.sql')), 'v1.8.2 source staging preflight missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_008_source_staging_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.2 source staging verification missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_008_source_staging_rollback_preserve_data_REVIEW_ONLY.sql')), 'v1.8.2 source staging rollback missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_009_scenario_line_management_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.3 scenario-line verification missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_009_scenario_line_management_rollback_REVIEW_ONLY.sql')), 'v1.8.3 scoped scenario-line rollback missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_010_inventory_execution_controls_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.4 inventory execution verifier missing');
assert.ok(fs.existsSync(path.join(root,'docs/quality/V1_8_4_INTEGRATION_WORK_STATUS_AR.md')), 'v1.8.4 integration status report missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_010_inventory_execution_controls_rollback_REVIEW_ONLY.sql')), 'v1.8.4 scoped inventory RPC rollback missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_011_source_data_quality_review_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.5 source quality verification missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_012_raw_material_master_control_verify_v1_8_REVIEW_ONLY.sql')), 'v1.8.6 raw material master verification missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_012_raw_material_master_control_rollback_REVIEW_ONLY.sql')), 'v1.8.6 raw material master function-only rollback missing');
const scenarioLineMigration = read('supabase/proposed-migrations/20261207_009_scenario_line_management_v1_8_REVIEW_ONLY.sql');
assert.ok(!/\bdrop\s+(table|schema|function|policy)\b|\btruncate\s+table\b|\bdelete\s+from\b/i.test(scenarioLineMigration), 'Migration 009 must be additive and non-destructive');
assert.ok(scenarioLineMigration.includes('sleepee_v19_add_scenario_line') && scenarioLineMigration.includes('FOR UPDATE') && scenarioLineMigration.includes('SCENARIO_PRODUCTION_VERSION_MODEL_OR_STATUS_MISMATCH'), 'Scenario-line RPC must lock the draft header and validate an approved model-specific Production Version');
assert.ok(scenarioLineMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v19_add_scenario_line(uuid,jsonb) FROM PUBLIC,anon'), 'Scenario-line RPC must not be executable by anon/public');
assert.ok(scenarioLineMigration.includes('sleepee_v19_analyze_scenario_machine_options') && scenarioLineMigration.includes('no_candidate_with_complete_capacity_data') && scenarioLineMigration.includes('least_overloaded'), 'Machine-alternative analysis must report eligible candidates, blockers and least-overloaded fallback');
assert.ok(scenarioLineMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v19_analyze_scenario_machine_options(uuid) FROM PUBLIC,anon'), 'Machine-alternative RPC must not be executable by anon/public');
assert.ok(/analyzeScenarioMachineOptions/.test(read('src/api/supplyChainApi.ts')) && /Analyze machine alternatives/.test(read('src/components/ProcurementWorkbench.tsx')), 'Machine-alternative analysis UI/API wiring missing');
assert.ok(!/update\s+public\.manufacturing_routing_steps|insert\s+into\s+public\.manufacturing_routing_steps/i.test(scenarioLineMigration), 'Machine-alternative analysis must not mutate Routing assignments');
assert.ok(/rpc\(['"]sleepee_v19_add_scenario_line['"]/.test(read('src/api/supplyChainApi.ts')), 'Scenario-line API must use its controlled RPC');
assert.ok(/getScenarioLines/.test(read('src/api/supplyChainApi.ts')) && /Compare calculated scenarios/.test(read('src/components/ProcurementWorkbench.tsx')), 'Multi-line scenario management and saved-scenario comparison UI missing');
assert.ok(/Lowest in currency/.test(read('src/components/ProcurementWorkbench.tsx')), 'Supplier quote comparison must identify lowest valid prices within currency only');
assert.ok(/handleUndo/.test(read('src/components/LabelDesignerView.tsx')) && /handleRedo/.test(read('src/components/LabelDesignerView.tsx')), 'Label editor Undo/Redo controls missing');


const sourceQualityMigration = read('supabase/proposed-migrations/20261207_011_source_data_quality_review_v1_8_REVIEW_ONLY.sql');
for (const fn of ['sleepee_v21_get_source_quality_summary','sleepee_v21_get_source_quality_rows']) {
  assert.ok(sourceQualityMigration.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing source quality RPC: ${fn}`);
  assert.ok(sourceQualityMigration.includes(`REVOKE ALL ON FUNCTION public.${fn}`), `Source quality RPC ${fn} must revoke anon/public`);
  assert.ok(sourceQualityMigration.includes(`GRANT EXECUTE ON FUNCTION public.${fn}`), `Source quality RPC ${fn} must grant authenticated`);
}
assert.ok(sourceQualityMigration.includes("v_role NOT IN ('Administrator','Production Manager')"), 'Source quality RPCs must be manager/admin restricted');
assert.ok(sourceQualityMigration.includes("'operational_import_performed', false"), 'Source quality summary must identify that no operational import occurred');
assert.ok(!/\b(insert\s+into|update\s+public\.|delete\s+from|truncate\s+table)\b/i.test(sourceQualityMigration), 'Source quality review migration must remain read-only against staging/operational data');
assert.ok(/getSourceQualitySummary/.test(read('src/api/manufacturingEngineeringApi.ts')) && /getSourceQualityRows/.test(read('src/api/manufacturingEngineeringApi.ts')), 'Source quality read API missing');
assert.ok(/SourceDataQualityPanel/.test(read('src/components/ManufacturingEngineeringView.tsx')) && /sleepee_v21_get_source_quality_rows/.test(read('src/api/manufacturingEngineeringApi.ts')), 'Source quality review UI/API wiring missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_011_source_data_quality_review_verify_v1_8_REVIEW_ONLY.sql')), 'Source quality verifier missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_011_source_data_quality_review_rollback_REVIEW_ONLY.sql')), 'Source quality function-only rollback missing');


const rawMaterialMasterMigration = read('supabase/proposed-migrations/20261207_012_raw_material_master_control_v1_8_REVIEW_ONLY.sql');
assert.ok(rawMaterialMasterMigration.includes('CREATE OR REPLACE FUNCTION public.sleepee_v22_save_raw_material'), 'Raw Material Master controlled save RPC missing');
assert.ok(rawMaterialMasterMigration.includes("v_role NOT IN ('Administrator','Production Manager')"), 'Raw Material Master save RPC must be manager/admin restricted');
assert.ok(rawMaterialMasterMigration.includes('REVOKE INSERT, UPDATE, DELETE ON public.raw_materials FROM PUBLIC, anon, authenticated'), 'Direct Raw Material Master table writes must be closed');
assert.ok(rawMaterialMasterMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v22_save_raw_material') && rawMaterialMasterMigration.includes('GRANT EXECUTE ON FUNCTION public.sleepee_v22_save_raw_material'), 'Raw Material Master RPC grants are not restricted to authenticated callers');
assert.ok(rawMaterialMasterMigration.includes('RAW_MATERIAL_CODE_LOCKED_BY_HISTORY') && rawMaterialMasterMigration.includes('RAW_MATERIAL_HAS_OPEN_RESERVATIONS'), 'Raw Material Master must preserve referenced codes and block deactivation with open reservations');
assert.ok(!/\b(delete\s+from|truncate\s+table)\b/i.test(rawMaterialMasterMigration), 'Raw Material Master migration must not delete business data');
assert.ok(/getRawMaterialMaster/.test(read('src/api/supplyChainApi.ts')) && /sleepee_v22_save_raw_material/.test(read('src/api/supplyChainApi.ts')), 'Raw Material Master API contracts missing');
assert.ok(/RawMaterialMasterPanel/.test(read('src/components/SupplyChainPlanningView.tsx')) && /currentRole=/.test(read('src/components/SupplyChainPlanningView.tsx')) && /currentRole=/.test(read('src/App.tsx')), 'Raw Material Master panel/role wiring missing');

const engineeringLifecycleMigration = read('supabase/proposed-migrations/20261207_013_engineering_version_lifecycle_v1_8_REVIEW_ONLY.sql');
for (const fn of ['sleepee_v23_transition_bom_routing','sleepee_v23_transition_design_version','sleepee_v23_create_production_version','sleepee_v23_transition_production_version']) {
  assert.ok(engineeringLifecycleMigration.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing engineering lifecycle RPC: ${fn}`);
  assert.ok(engineeringLifecycleMigration.includes(`REVOKE ALL ON FUNCTION public.${fn}`), `Engineering lifecycle RPC ${fn} must revoke anon/public`);
  assert.ok(engineeringLifecycleMigration.includes(`GRANT EXECUTE ON FUNCTION public.${fn}`), `Engineering lifecycle RPC ${fn} must grant authenticated`);
}
assert.ok(engineeringLifecycleMigration.includes('BOM_REQUIRED_COMPONENT_UNMAPPED'), 'BOM approval must block required components without an active Material Master mapping');
assert.ok(engineeringLifecycleMigration.includes('ROUTING_VERSION_EMPTY'), 'Routing approval must block empty routes');
assert.ok(engineeringLifecycleMigration.includes('PRODUCTION_VERSION_BOM_NOT_APPROVED_OR_EFFECTIVE_FOR_FULL_WINDOW') && engineeringLifecycleMigration.includes('PRODUCTION_VERSION_ROUTING_NOT_APPROVED_OR_EFFECTIVE_FOR_FULL_WINDOW'), 'Production Version approval must validate BOM/Routing status and full effectivity coverage');
assert.ok(engineeringLifecycleMigration.includes('uq_sleepee_v23_production_version_single_default') && engineeringLifecycleMigration.includes('pg_advisory_xact_lock'), 'Version approval must serialize effectivity and enforce one approved default per model');
assert.ok(engineeringLifecycleMigration.includes("p_action NOT IN ('submit','approve','retire','set_default')") && /transitionProduction\(v\.id,'set_default'\)/.test(read('src/components/ManufacturingEngineeringView.tsx')), 'Existing approved Production Versions must support controlled default reassignment');
assert.ok(engineeringLifecycleMigration.includes('REVOKE UPDATE, DELETE ON public.product_bom_versions, public.manufacturing_routing_versions,') && engineeringLifecycleMigration.includes('public.product_design_versions, public.production_versions FROM PUBLIC, anon, authenticated'), 'Version headers must not be directly mutated through PostgREST');
assert.ok(engineeringLifecycleMigration.includes('sleepee_v23_guard_design_child_draft_only') && engineeringLifecycleMigration.includes('product_design_assets'), 'CAD assets and layers must be locked after draft');
assert.ok(!/\b(drop\s+(table|schema|function)|truncate\s+table|delete\s+from)\b/i.test(engineeringLifecycleMigration), 'Engineering lifecycle migration must not delete business data or schema objects');
assert.ok(/transitionBomRouting/.test(read('src/api/manufacturingEngineeringApi.ts')) && /transitionDesignVersion/.test(read('src/api/manufacturingEngineeringApi.ts')) && /createProductionVersion/.test(read('src/api/manufacturingEngineeringApi.ts')) && /transitionProductionVersion/.test(read('src/api/manufacturingEngineeringApi.ts')), 'Engineering lifecycle API wiring missing');
assert.ok(/tab === 'production'/.test(read('src/components/ManufacturingEngineeringView.tsx')) && /Production Versions & Approval/.test(read('src/components/ManufacturingEngineeringView.tsx')) && /canManageVersions/.test(read('src/components/ManufacturingEngineeringView.tsx')), 'Production Version lifecycle UI or manager approval visibility missing');
// Public warranty search must use the existing restricted RPC and remain a standalone, PII-free page.
const publicPortal = read('src/components/PublicPortalView.tsx');
const publicPortalApi = read('src/api/publicPortalApi.ts');
const appShell = read('src/App.tsx');
assert.ok(/rpc\(['"]public_verify_warranty['"]/.test(publicPortalApi), 'Public warranty portal must call only the approved public verification RPC');
assert.ok(publicPortal.includes('BarcodeDetector') && publicPortal.includes('getUserMedia') && publicPortal.includes('createImageBitmap'), 'Public portal must support local camera and QR/barcode image scanning');
assert.ok(publicPortal.includes('SpeechRecognition') && publicPortal.includes('ar-EG') && publicPortal.includes('إدخال الرقم بالصوت'), 'Public warranty portal must provide optional Arabic/English browser speech input with manual confirmation');
assert.ok(publicPortal.includes('لا يرسل تطبيق Sleepee التسجيل الصوتي إلى خادم الضمان'), 'Public portal must disclose browser speech processing and avoid uploading audio to the warranty API');
assert.ok(publicPortal.includes('premium_mattress_hero_1791210719773.jpg') && publicPortal.includes('بيانات المنتج') && publicPortal.includes('البحث عن المنتج'), 'Public portal must include the uploaded warranty-search visual structure and product hero');
assert.ok(!/(customer_name|customer_phone|national_id|invoice_no|invoice_number|phone_number)/i.test(publicPortal), 'Public warranty page must not render customer PII fields');
assert.ok(!/\.from\(['"](customers|warranty_activations|serial_numbers)['"]\)/.test(publicPortalApi), 'Public warranty API must not query customer or internal warranty tables directly');
const mainEntrypoint = read('src/main.tsx');
const publicRouteGuard = appShell.indexOf("location.pathname.startsWith('/verify')");
const authProviderMount = appShell.indexOf('<AuthProvider>');
assert.ok(publicRouteGuard >= 0 && authProviderMount > publicRouteGuard && !mainEntrypoint.includes('AuthProvider'), 'Public warranty route must be selected before mounting the employee AuthProvider');
assert.ok(/<AuthProvider>[\s\S]*<AppContent \/>/.test(appShell), 'Employee application must mount inside AuthProvider');

for (const pathName of [
  'supabase/operations/20261207_013_engineering_version_lifecycle_preflight_READ_ONLY.sql',
  'supabase/verification/20261207_013_engineering_version_lifecycle_verify_v1_8_REVIEW_ONLY.sql',
  'supabase/operations/20261207_013_engineering_version_lifecycle_rollback_REVIEW_ONLY.sql',
  'docs/quality/V1_8_7_INTEGRATION_WORK_STATUS_AR.md'
]) assert.ok(fs.existsSync(path.join(root,pathName)), `Missing v1.8.7 lifecycle companion file: ${pathName}`);

const inventoryControlMigration = read('supabase/proposed-migrations/20261207_010_inventory_execution_controls_v1_8_REVIEW_ONLY.sql');
for (const fn of ['sleepee_v20_reserve_inventory','sleepee_v20_issue_reserved_material','sleepee_v20_transfer_inventory','sleepee_v20_record_inventory_count']) {
  assert.ok(inventoryControlMigration.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing inventory control RPC: ${fn}`);
  assert.ok(inventoryControlMigration.includes(`REVOKE ALL ON FUNCTION public.${fn}`), `Inventory RPC ${fn} must revoke anon/public`);
}
assert.ok(inventoryControlMigration.includes('pg_advisory_xact_lock'), 'Inventory stock-changing RPCs must serialize material/warehouse operations');
assert.ok(inventoryControlMigration.includes('DROP POLICY IF EXISTS sleepee_v18_inventory_transactions_insert') && inventoryControlMigration.includes('REVOKE INSERT, UPDATE, DELETE ON public.inventory_transactions'), 'Direct inventory ledger writes must be closed');
assert.ok(!/\b(drop\s+(table|schema|function)|truncate\s+table|delete\s+from)\b/i.test(inventoryControlMigration), 'Inventory control migration must not delete business data or functions');
assert.ok(inventoryControlMigration.includes('INVENTORY_MATERIAL_NOT_MAPPED_IN_PLAN_BOM') && inventoryControlMigration.includes('INVENTORY_TRANSFER_EXCEEDS_AVAILABLE_STOCK'), 'Inventory RPCs must validate BOM linkage and prevent over-transfer');
assert.ok(inventoryControlMigration.includes('INVENTORY_LOCATION_REQUIRED_FOR_TRACKED_STOCK') && inventoryControlMigration.includes('INVENTORY_COUNT_REQUIRES_LOCATION_AND_LOT_COUNT_WORKFLOW'), 'Inventory RPCs must preserve traceability and block ambiguous counts');
assert.ok(inventoryControlMigration.includes('DROP POLICY IF EXISTS sleepee_v18_inventory_reservations_manage'), 'Direct reservation writes must be closed');
assert.ok(!inventoryControlMigration.includes("'TRANSFER'") && !inventoryControlMigration.includes("'COUNT_ADJUSTMENT'"), 'Audit actions must conform to the canonical INSERT/UPDATE/DELETE CHECK constraint');
assert.ok(/sleepee_v20_reserve_inventory/.test(read('src/api/supplyChainApi.ts')) && /sleepee_v20_transfer_inventory/.test(inventoryControlMigration), 'Inventory reservation/transfer API contracts missing');
assert.ok(/InventoryOperationsPanel/.test(read('src/components/SupplyChainPlanningView.tsx')) && /Post transfer/.test(read('src/components/InventoryOperationsPanel.tsx')), 'Inventory execution panel missing');

const autoReleaseMigration = read(v19MigrationPaths[0]);
assert.ok(autoReleaseMigration.includes('CREATE OR REPLACE FUNCTION public.sleepee_v25_auto_release_cancelled_order_reservations()'), 'Automatic order-cancellation reservation release trigger function missing');
assert.ok(autoReleaseMigration.includes('CREATE OR REPLACE FUNCTION public.sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations()'), 'Automatic plan-line hold/cancel reservation release trigger function missing');
assert.ok(autoReleaseMigration.includes('CREATE OR REPLACE FUNCTION public.sleepee_v25_transition_plan_line_status('), 'Controlled plan-line status RPC missing');
assert.ok(autoReleaseMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v25_transition_plan_line_status(uuid,text,text)') && autoReleaseMigration.includes('GRANT EXECUTE ON FUNCTION public.sleepee_v25_transition_plan_line_status(uuid,text,text) TO authenticated'), 'Plan-line status RPC grants must be restricted to authenticated callers');
assert.ok(autoReleaseMigration.includes("NEW.status <> 'cancelled'") && autoReleaseMigration.includes('trg_sleepee_v25_auto_release_cancelled_order_reservations'), 'Automatic reservation release must run only when a production order transitions to cancelled');
assert.ok(autoReleaseMigration.includes('quantity_reserved') && autoReleaseMigration.includes('quantity_issued') && autoReleaseMigration.includes('quantity_released'), 'Automatic release must preserve already-issued quantities and release only the outstanding balance');
assert.ok(autoReleaseMigration.includes('CREATE OR REPLACE FUNCTION public.sleepee_v20_reserve_inventory(') && autoReleaseMigration.includes('FOR SHARE') && autoReleaseMigration.includes('serialized_parent_locks'), 'Reservation creation must lock the parent order/plan line before the material advisory lock to avoid cancellation races');
assert.ok(autoReleaseMigration.includes('GRANT EXECUTE ON FUNCTION public.sleepee_v20_reserve_inventory(uuid,uuid,numeric,uuid,uuid,text) TO authenticated'), 'Replaced reservation RPC must remain authenticated-only');
assert.ok(autoReleaseMigration.includes('production_plan_line_id') && autoReleaseMigration.includes('plan_line_id'), 'Automatic release must cover order-linked and plan-line-linked reservations');
assert.ok(autoReleaseMigration.includes('PLAN_LINE_ALREADY_LINKED_TO_PRODUCTION_ORDER'), 'Plan-line status changes must not leave a linked production order executable after releasing its reservations');
assert.ok(read('src/api/supplyChainApi.ts').includes('production_order_lines(id,production_order_id,production_orders(order_number,status))'), 'Plan workbench must load linked order state to prevent unsafe plan-line transitions');
assert.ok(autoReleaseMigration.includes('PERFORM 1 FROM public.production_plan_lines WHERE plan_id=p_plan_id ORDER BY line_no FOR SHARE') && autoReleaseMigration.includes('WHERE id=p_plan_id FOR UPDATE'), 'Plan-to-order conversion must serialize concurrent requests and line status transitions');
assert.ok(read('supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql').includes('CREATE OR REPLACE FUNCTION public.sleepee_v18_create_order_from_plan(p_plan_id uuid)'), 'Migration 015 rollback must restore the prior plan-to-order RPC');
assert.ok(autoReleaseMigration.includes("'UPDATE'") && autoReleaseMigration.includes('auth.uid()'), 'Automatic release must record the authenticated actor in audit history');
assert.ok(autoReleaseMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v25_auto_release_cancelled_order_reservations()'), 'Trigger function execution privileges must not be exposed to API roles');
assert.ok(!/\b(drop\s+(table|schema|function)|truncate\s+table|delete\s+from)\b/i.test(autoReleaseMigration), 'Automatic reservation release migration must not delete business data or schema objects');
for (const companion of [
  'supabase/operations/20261207_015_auto_release_cancelled_order_reservations_preflight_READ_ONLY.sql',
  'supabase/verification/20261207_015_auto_release_cancelled_order_reservations_verify_REVIEW_ONLY.sql',
  'supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql'
]) assert.ok(fs.existsSync(path.join(root, companion)), `Missing migration 015 companion: ${companion}`);
assert.ok(read('supabase/operations/20261207_015_auto_release_cancelled_order_reservations_preflight_READ_ONLY.sql').includes('information_schema.columns'), 'Migration 015 preflight must verify required column compatibility');
assert.ok(read('supabase/verification/20261207_015_auto_release_cancelled_order_reservations_verify_REVIEW_ONLY.sql').includes('open_reservations_on_cancelled_orders') && read('supabase/verification/20261207_015_auto_release_cancelled_order_reservations_verify_REVIEW_ONLY.sql').includes('open_reservations_on_held_or_cancelled_plan_lines'), 'Migration 015 verifier must report outstanding reservations on cancelled orders and held/cancelled plan lines');
assert.ok(!/\b(drop\s+(table|schema)|truncate\s+table|delete\s+from)\b/i.test(read('supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql')), 'Migration 015 rollback must preserve business and audit rows');
const autoReleaseRollback = read('supabase/operations/20261207_015_auto_release_cancelled_order_reservations_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql');
assert.ok(autoReleaseRollback.includes('CREATE OR REPLACE FUNCTION public.sleepee_v20_reserve_inventory(') && autoReleaseRollback.includes('INVENTORY_PLAN_LINE_NOT_RELEASED'), 'Migration 015 rollback must restore the pre-015 reservation RPC definition');
assert.ok(read('src/components/ProductionView.tsx').includes('فك الكميات المحجوزة') && read('src/components/ProductionView.tsx').includes("onUpdateOrderStatus(ord.id, 'cancelled')"), 'Production cancellation UI must explain automatic reservation release');
assert.ok(read('src/components/ProcurementWorkbench.tsx').includes('transitionPlanLineStatus') && read('src/api/supplyChainApi.ts').includes('sleepee_v25_transition_plan_line_status'), 'Plan-line hold/cancel/resume UI must use the guarded RPC.');

const bucketCountMigration = read('supabase/proposed-migrations/20261207_014_inventory_bucket_count_v1_8_REVIEW_ONLY.sql');
assert.ok(bucketCountMigration.includes('CREATE TABLE IF NOT EXISTS public.inventory_count_events'), 'Location/lot count event history table missing');
assert.ok(bucketCountMigration.includes('sleepee_v24_reject_inventory_count_event_mutation') && /BEFORE UPDATE OR DELETE ON public\.inventory_count_events/i.test(bucketCountMigration), 'Inventory count events must be append-only at database level');
assert.ok(bucketCountMigration.includes('sleepee_v24_record_inventory_bucket_count') && bucketCountMigration.includes('INVENTORY_COUNT_BELOW_ACTIVE_RESERVATIONS'), 'Bucket count RPC must post location/lot variance and protect active reservations');
assert.ok(bucketCountMigration.includes('INVENTORY_BUCKET_COUNT_EXISTING_TABLE_INCOMPATIBLE') && bucketCountMigration.includes('information_schema.columns'), 'Bucket count migration must reject an incompatible pre-existing count-events table');
assert.ok(read('supabase/operations/20261207_014_inventory_bucket_count_preflight_READ_ONLY.sql').includes('information_schema.columns'), 'Bucket count preflight must report pre-existing table column compatibility');
assert.ok(read('supabase/verification/20261207_014_inventory_bucket_count_verify_v1_8_REVIEW_ONLY.sql').includes('trg_sleepee_v24_inventory_count_event_immutable'), 'Bucket count verification must inspect append-only trigger');
assert.ok(read('supabase/operations/20261207_014_inventory_bucket_count_preflight_READ_ONLY.sql').includes('count_event_immutable_trigger_exists'), 'Bucket count preflight must report append-only trigger presence');
assert.ok(bucketCountMigration.includes('REVOKE ALL ON FUNCTION public.sleepee_v24_record_inventory_bucket_count') && bucketCountMigration.includes('GRANT EXECUTE ON FUNCTION public.sleepee_v24_record_inventory_bucket_count'), 'Bucket count RPC grants must be restricted to authenticated users');
assert.ok(!/\bdrop\s+(table|schema|function)\b|\btruncate\s+table\b|\bdelete\s+from\b/i.test(bucketCountMigration), 'Bucket count migration must not delete data or schema');
assert.ok(/recordInventoryBucketCount/.test(read('src/api/supplyChainApi.ts')) && /countLocation/.test(read('src/components/InventoryOperationsPanel.tsx')) && /countLot/.test(read('src/components/InventoryOperationsPanel.tsx')), 'Inventory UI must support counts by warehouse/location/lot');
for (const companion of [
  'supabase/operations/20261207_014_inventory_bucket_count_preflight_READ_ONLY.sql',
  'supabase/verification/20261207_014_inventory_bucket_count_verify_v1_8_REVIEW_ONLY.sql',
  'supabase/operations/20261207_014_inventory_bucket_count_rollback_FUNCTION_ONLY_REVIEW_ONLY.sql'
]) assert.ok(fs.existsSync(path.join(root, companion)), `Missing v1.8.9 inventory bucket-count companion: ${companion}`);


// Confirm that API table/view/RPC references have a matching proposed database contract.
const v219Migrations = [read('supabase/proposed-migrations/20261208_036_production_version_draft_edit_guard_REVIEW_ONLY.sql')];
const v221Migrations = [read('supabase/proposed-migrations/20261208_037_engineering_change_machine_routing_snapshots_REVIEW_ONLY.sql')];
const allMigrations = [...migrations, ...v18Migrations, ...v19Migrations, ...v110Migrations, ...v111Migrations, ...v1121Migrations, ...v1122Migrations, ...v1123Migrations, ...v1124Migrations, ...v1125Migrations, ...v1126Migrations, ...v1130Migrations, ...v1131Migrations, ...v1132Migrations, ...v1134Migrations, ...v202Migrations, ...v205Migrations, ...v214Migrations, ...v219Migrations, ...v221Migrations].join('\n');
const departmentShortageMigration = v205Migrations[0];
assert.ok(departmentShortageMigration.includes('quantity_short_reported') && departmentShortageMigration.includes('DEPARTMENT_SHORTAGE_EXCEEDS_UNRECONCILED_CUSTODY'), 'Department shortage reporting must be quantity-capped under ticket row lock');
assert.ok(departmentShortageMigration.includes('FOR UPDATE') && departmentShortageMigration.includes('shortage_reported') && departmentShortageMigration.includes('audit_logs'), 'Shortage events must be serialized, append-only custody events and audited');
assert.ok(departmentShortageMigration.includes('DEPARTMENT_RECEIPT_EXCEEDS_UNRECONCILED_CUSTODY'), 'Department receipt must exclude quantities already reported short');
assert.ok(/rpc\(['"]sleepee_v205_report_department_material_shortage['"]/.test(read('src/api/supplyChainApi.ts')), 'Department shortage RPC must be wired through API');
assert.ok(read('src/components/MaterialDepartmentHandoffPanel.tsx').includes('reportShortage') && read('src/components/MaterialDepartmentHandoffPanel.tsx').includes('Report shortage'), 'Department shortage action must be exposed in the handoff UI');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261208_032_department_material_shortage_preflight_READ_ONLY.sql')) && fs.existsSync(path.join(root,'supabase/verification/20261208_032_department_material_shortage_verify_REVIEW_ONLY.sql')), 'Migration 032 preflight and verifier must be present');
const createdTables = new Set([...allMigrations.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
const createdViews = new Set([...allMigrations.matchAll(/create\s+(?:or\s+replace\s+)?view\s+public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
const referencedTables = new Set([...allSource.matchAll(/\.from\(\s*['\"]([a-zA-Z_][\w]*)['\"]\s*\)/g)].map(m => m[1]));
for (const table of referencedTables) {
  if (table === 'service') continue; // Supabase Storage bucket, not a PostgreSQL relation.
  assert.ok(createdTables.has(table) || createdViews.has(table), `API relation missing from proposed schema: ${table}`);
}
const calledRpcs = new Set([...allSource.matchAll(/\.rpc\(\s*['\"]([a-zA-Z_][\w]*)['\"]\s*/g)].map(m => m[1]));
const definedRpcs = new Set([...allMigrations.matchAll(/create\s+or\s+replace\s+function\s+public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
for (const rpc of calledRpcs) assert.ok(definedRpcs.has(rpc), `API RPC has no proposed definition: ${rpc}`);
const v221Migration = v221Migrations[0];
assert.ok(v221Migration.includes('engineering_change_requests') && v221Migration.includes('engineering_change_events'), 'v2.2.1 Engineering Change schema and event ledger missing.');
assert.ok(v221Migration.includes('sleepee_v23_transition_engineering_change') && v221Migration.includes('ENGINEERING_CHANGE_STATUS_RPC_ONLY'), 'Engineering Change state transitions must be database-guarded.');
assert.ok(v221Migration.includes('engineering_snapshot_fingerprint') && v221Migration.includes('ROUTING_APPROVAL_BLOCKED_MACHINE_ASSIGNMENT'), 'Machine-aware routing release and immutable Production Version snapshot contracts missing.');
assert.ok(read('src/components/FactoryMachineManagementPanel.tsx').includes('Machine Master & Capabilities') && read('src/components/EngineeringChangeManagementPanel.tsx').includes('Engineering Change Management'), 'v2.2.1 machine and Engineering Change screens missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261208_037_engineering_change_machine_routing_snapshots_preflight_READ_ONLY.sql')) && fs.existsSync(path.join(root,'supabase/operations/20261208_037_engineering_change_machine_routing_snapshots_rollback_PLAN_AR.md')), 'v2.2.1 Migration 037 preflight and rollback plan missing.');

const v110Migration = v110Migrations[0];
assert.ok(v110Migration.includes('sleepee_v110_save_scenario_line_cost_model'), 'v1.10 planning cost model RPC missing');
assert.ok(v110Migration.includes("'cost_scope'") && v110Migration.includes("'planning_estimate_only'"), 'Planning cost model must be explicitly non-accounting');
assert.ok(v110Migration.includes('sleepee_v110_get_bom_mapping_candidates'), 'v1.10 unique SAP candidate review RPC missing');
assert.ok(v110Migration.includes("FROM PUBLIC, anon"), 'v1.10 review/cost RPCs must revoke public and anon execution');
assert.ok(fs.existsSync(path.join(root,'src/utils/xlsxExport.js')), 'OOXML XLSX exporter missing');
assert.ok(fs.existsSync(path.join(root,'scripts/test-xlsx-export.mjs')), 'XLSX structural test missing');
assert.ok(fs.existsSync(path.join(root,'src/components/DesignCanvasEditor.tsx')), '2D design editor missing');
assert.ok(fs.existsSync(path.join(root,'docs/quality/ENGINEERING_SOURCE_REVIEW_REGISTER_V1_10_AR.md')), 'Engineering source review register missing');
assert.ok(fs.existsSync(path.join(root,'docs/quality/OWNER_DECISIONS_REQUIRED_V1_10_AR.md')), 'Owner decision register missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_016_planning_cost_model_and_bom_candidate_review_preflight_REVIEW_ONLY.sql')), 'v1.10 read-only preflight missing');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_016_planning_cost_model_and_bom_candidate_review_verify_REVIEW_ONLY.sql')), 'v1.10 verifier missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_016_planning_cost_model_and_bom_candidate_review_rollback_REVIEW_ONLY.sql')), 'v1.10 scoped rollback missing');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v110-contracts.mjs')), 'v1.10 SQL contract test missing');
assert.ok(notificationMigration.includes('sleepee_notifications') && notificationMigration.includes('recipient_user_id = auth.uid()'), 'In-app notifications must be user-scoped by RLS.');
assert.ok(notificationMigration.includes('trg_sleepee_notify_production_orders') && notificationMigration.includes('trg_sleepee_notify_service_cases') && notificationMigration.includes('trg_sleepee_notify_replacements') && notificationMigration.includes('trg_sleepee_notify_print_jobs') && notificationMigration.includes('trg_sleepee_notify_warranty_activations'), 'Operational notification event triggers are incomplete.');
assert.ok(notificationMigration.includes('AFTER INSERT OR UPDATE OF job_metadata ON public.print_jobs') && notificationMigration.includes("v_old->'job_metadata'->>'status'"), 'Print job notification trigger must observe real status changes.');
assert.ok(notificationMigration.includes("'warranty_activation'"), 'Warranty activation notification type is missing.');
assert.ok(notificationMigration.includes('REVOKE ALL ON public.sleepee_notifications FROM PUBLIC, anon, authenticated') && notificationMigration.includes('GRANT SELECT ON public.sleepee_notifications TO authenticated'), 'Notifications must not allow client inserts or broad updates.');
assert.ok(notificationMigration.includes('sleepee_v111_mark_notification_read') && notificationMigration.includes('sleepee_v111_mark_all_notifications_read'), 'Notification read-state RPCs are missing.');
assert.ok(workflowMigration.includes("WHEN 'open' THEN 'assigned'") && workflowMigration.includes("WHEN 'assigned' THEN 'inprogress'") && workflowMigration.includes("WHEN 'inprogress' THEN 'resolved'") && workflowMigration.includes("WHEN 'resolved' THEN 'closed'"), 'Service case workflow must enforce the ordered status sequence.');
assert.ok(workflowMigration.includes("v_role IN ('Administrator','Customer Service User')"), 'Service case transitions must remain limited to the canonical service roles.');
assert.ok(workflowMigration.includes("v_role IN ('Administrator','Customer Service User')") && !/AND v_role IN \('Administrator','Customer Service User','Warranty Manager'\)/.test(workflowMigration), 'Global search customer/case scope must align with UI role routes.');
assert.ok(fs.existsSync(path.join(root,'src/components/NotificationsBell.tsx')) && fs.existsSync(path.join(root,'src/api/notificationsApi.ts')), 'In-app notification UI/API are missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_017_in_app_notifications_preflight_READ_ONLY.sql')), 'Migration 017 read-only preflight is missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_017_in_app_notifications_verify_REVIEW_ONLY.sql')), 'Migration 017 verifier is missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_017_in_app_notifications_rollback_KEEP_DATA_REVIEW_ONLY.sql')), 'Migration 017 data-preserving rollback is missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_018_service_case_workflow_and_search_alignment_preflight_READ_ONLY.sql')), 'Migration 018 read-only preflight is missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/verification/20261207_018_service_case_workflow_and_search_alignment_verify_REVIEW_ONLY.sql')), 'Migration 018 verifier is missing.');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/20261207_018_service_case_workflow_and_search_alignment_rollback_REVIEW_ONLY.sql')), 'Migration 018 exact-function rollback is missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v111-notifications-search.mjs')), 'v1.11 notification/search contract test is missing.');
assert.ok(workflowMigration.includes('FROM public.replacement_requests rr') && workflowMigration.includes('FROM public.print_jobs pj'), 'v1.11 global search must include replacement requests and print jobs');
assert.ok(read('supabase/operations/20261207_018_service_case_workflow_and_search_alignment_preflight_READ_ONLY.sql').includes("to_regclass('public.replacement_requests')") && read('supabase/operations/20261207_018_service_case_workflow_and_search_alignment_preflight_READ_ONLY.sql').includes("to_regclass('public.print_jobs')"), 'v1.11 search-source preflight missing replacement or print-job table checks');
assert.ok(read('supabase/verification/20261207_018_service_case_workflow_and_search_alignment_verify_REVIEW_ONLY.sql').includes('print_job_search_branch_present'), 'v1.11 SQL verifier must cover print-job search branch');

const rolePermissions = read('src/security/permissions.ts');
const dashboardSource = read('src/components/DashboardView.tsx');
assert.ok(rolePermissions.includes("'/supply-chain'") && rolePermissions.includes("'Production Manager':"), 'Production Manager Sidebar and ProtectedRoute permissions must include Supply Chain.');
assert.ok(dashboardSource.includes('currentRole: string') && dashboardSource.includes('canSeeCustomerService &&'), 'Dashboard must be role-aware and hide customer case details from unauthorized roles.');
assert.ok(dashboardSource.includes('canSeeProduction &&') && dashboardSource.includes('canSeeWarranty &&') && dashboardSource.includes('canSeePrinting &&'), 'Dashboard KPIs must be filtered by the active role.');
assert.ok(dashboardSource.includes('Quick Actions') && dashboardSource.includes('Recent Operations') && dashboardSource.includes('notificationsApi.getRecent(8)'), 'Operational Center dashboard must include permission-aware actions and database-backed recent events.');


const lockPath = path.join(root, 'package-lock.json');
assert.ok(fs.existsSync(lockPath), 'package-lock.json is missing. Generate it with npm install --package-lock-only in a network-enabled environment; do not create it manually.');
const lock = JSON.parse(read('package-lock.json'));
const pkg = JSON.parse(read('package.json'));
assert.equal(lock.name, pkg.name, 'Lockfile name differs from package.json');
assert.equal(lock.version, pkg.version, 'Lockfile version differs from package.json');
assert.equal(lock.packages[''].version, pkg.version, 'Lockfile root version differs from package.json');
for (const section of ['dependencies','devDependencies']) {
  assert.deepEqual(lock.packages[''][section] || {}, pkg[section] || {}, `Lockfile root ${section} differs from package.json`);
}
const packages = lock.packages;
const resolvePackage = (parent, dependency) => {
  let current = parent;
  for (;;) {
    const candidate = (current ? `${current}/` : '') + `node_modules/${dependency}`;
    if (packages[candidate]) return candidate;
    if (!current) return null;
    const marker = current.lastIndexOf('/node_modules/');
    current = marker >= 0 ? current.slice(0, marker) : '';
  }
};
const visited = new Set(['']);
const pending = [''];
while (pending.length) {
  const parent = pending.pop();
  const item = packages[parent] || {};
  const deps = {...(item.dependencies || {}), ...(item.optionalDependencies || {})};
  if (parent === '') Object.assign(deps, item.devDependencies || {});
  for (const [dependency, range] of Object.entries(deps)) {
    const target = resolvePackage(parent, dependency);
    if (!target) {
      if ((item.optionalDependencies || {})[dependency]) continue;
      assert.fail(`Lockfile dependency is missing: ${parent || '<root>'} -> ${dependency}@${range}`);
    }
    if (!visited.has(target)) { visited.add(target); pending.push(target); }
  }
}
assert.ok(!fs.existsSync(path.join(root,'.env.local')), 'Local environment secrets must not be packaged');
assert.ok(!fs.existsSync(path.join(root,'supabase/migrations')), 'Review-only SQL must not be moved into auto-deploy migrations');
for (const releaseDoc of ['docs/quality/V1_11_1_VERIFICATION_RESULTS_AR.md','docs/quality/V1_11_1_SCOPE_AND_REMAINING_REGISTER_AR.md','docs/quality/OWNER_DECISIONS_REQUIRED_V1_11_AR.md','docs/quality/V1_11_3_RELEASE_CONTINUITY_AND_CONTROL_AR.md','docs/quality/V1_11_3_AUDIT_AND_REMAINING_REGISTER_AR.md','docs/quality/V1_11_4_AUDIT_AND_REMAINING_REGISTER_AR.md','docs/quality/V1_11_4_VERIFICATION_RESULTS_AR.md','docs/quality/V1_11_6_AUDIT_AND_REMAINING_REGISTER_AR.md','docs/quality/V1_11_6_VERIFICATION_RESULTS_AR.md','docs/quality/V1_12_0_AUDIT_AND_REMAINING_REGISTER_AR.md','docs/quality/V1_12_0_VERIFICATION_RESULTS_AR.md']) {
  assert.ok(fs.existsSync(path.join(root, releaseDoc)), `Current release document missing: ${releaseDoc}`);
}

const redundantRootReports = fs.readdirSync(root).filter(name => /^(?:APPLICATION_|DATABASE_|PHASE_|.*_AUDIT|.*_VERIFICATION|ROLE_PERMISSION_MATRIX|ROUTE_PERMISSION_MATRIX)/i.test(name));
assert.deepEqual(redundantRootReports, [], `Duplicate root reports remain: ${redundantRootReports.join(', ')}`);
const reportsView = read('src/components/ReportsView.tsx');
const sidebar = read('src/components/Sidebar.tsx');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v111-reports.mjs')) && pkg.scripts?.['test:v111-reports'] === 'node scripts/test-v111-reports.mjs', 'v1.11.1 reporting contract test/script missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/verify-all.mjs')) && pkg.scripts?.['verify:all'] === 'node scripts/verify-all.mjs', 'Consolidated local verification runner missing.');
assert.ok(pkg.scripts?.['test:v1133-qc-serial-ui'] === 'node scripts/test-v1133-qc-serial-ui.mjs', 'v1.13.3 QC serial UI contract test missing.');
assert.ok(pkg.scripts?.['test:v1134-scrap-execution'] === 'node scripts/test-v1134-scrap-execution.mjs', 'v1.13.4 scrap execution contract test missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1135-production-reconciliation.mjs')), 'v1.13.5 production reconciliation contract test missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1140-integrated-control-tower.mjs')), 'v1.14.0 integrated control tower contract test missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1141-supply-chain-pipeline.mjs')) && pkg.scripts?.['test:v1141-supply-chain-pipeline'] === 'node scripts/test-v1141-supply-chain-pipeline.mjs', 'v1.14.1 supply-chain pipeline test/script missing.');
assert.ok(read('src/components/ProcurementWorkbench.tsx').includes('summarizeSupplyChainPipeline') && read('src/components/ProcurementWorkbench.tsx').includes('canManageSupplyChain'), 'v1.14.1 supply-chain pipeline UI and role-aware controls missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1142-plan-readiness.mjs')) && pkg.scripts?.['test:v1142-plan-readiness'] === 'node scripts/test-v1142-plan-readiness.mjs', 'v1.14.2 plan readiness test/script missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('assessPlanReleaseReadiness') && read('src/components/SupplyChainPlanningView.tsx').includes('Potential source warehouses'), 'v1.14.2 integrated plan readiness UI is not wired.');
assert.ok(read('src/api/supplyChainApi.ts').includes('production_versions(status,version_code,routing_version_id)'), 'v1.14.2 plan lines do not load engineering/routing readiness metadata.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1143-schedule-integrity.mjs')) && pkg.scripts?.['test:v1143-schedule-integrity'] === 'node scripts/test-v1143-schedule-integrity.mjs', 'v1.14.3 schedule integrity test/script missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewProductionSchedule') && read('src/api/supplyChainApi.ts').includes('production_schedule_slots'), 'v1.14.3 schedule integrity board is not wired to persisted schedule slots.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1144-material-procurement-timing.mjs')) && pkg.scripts?.['test:v1144-material-timing'] === 'node scripts/test-v1144-material-procurement-timing.mjs', 'v1.14.4 material procurement timing test/script missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewMaterialProcurementTiming') && read('src/utils/materialProcurementTiming.js').includes('expected_receipts_date_not_verified'), 'v1.14.4 material need-date and lead-time review is not wired or does not expose unverified expected receipts.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1146-warehouse-reservation-review.mjs')) && pkg.scripts?.['test:v1146-warehouse-review'] === 'node scripts/test-v1146-warehouse-reservation-review.mjs', 'v1.14.6 warehouse reservation review test/script missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1150-production-material-readiness.mjs')) && pkg.scripts?.['test:v1150-material-readiness'] === 'node scripts/test-v1150-production-material-readiness.mjs', 'v1.15.0 production material readiness test/script missing.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1151-material-pick-traceability.mjs')) && pkg.scripts?.['test:v1151-pick-traceability'] === 'node scripts/test-v1151-material-pick-traceability.mjs', 'v1.15.1 pick traceability test/script missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewMaterialPickTraceability') && read('src/utils/materialPickTraceability.js').includes('reservation_is_warehouse_level_not_location_or_lot_level'), 'v1.15.1 pick traceability must preserve warehouse-level reservation boundary.');
const paginationUtility = read('src/utils/supabasePagination.js');
assert.ok(paginationUtility.includes('queryFactory().range(offset, offset + pageSize - 1)') && read('src/api/supplyChainApi.ts').includes('fetchAllSupabasePages') && read('src/api/supplyChainApi.ts').includes('inventory_transactions') && read('src/api/supplyChainApi.ts').includes('inventory_reservations'), 'Large inventory, reservation, BOM and MRP datasets must use deterministic paginated reads.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-supabase-pagination.mjs')) && pkg.scripts?.['test:supabase-pagination'] === 'node scripts/test-supabase-pagination.mjs', 'Paginated Supabase read regression test missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewProductionMaterialReadiness') && read('src/utils/productionMaterialReadiness.js').includes('unlinked_reservations_are_not_assigned_to_order_line'), 'v1.15.0 order-line material readiness must remain explicitly linked and read-only.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewWarehouseReservations') && read('src/utils/warehouseReservationReview.js').includes('freeAvailable'), 'v1.14.6 warehouse reservation review is not wired.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1145-mrp-supply-coverage.mjs')) && pkg.scripts?.['test:v1145-supply-coverage'] === 'node scripts/test-v1145-mrp-supply-coverage.mjs', 'v1.14.5 MRP supply coverage test/script missing.');
assert.ok(read('src/components/SupplyChainPlanningView.tsx').includes('reviewMrpSupplyCoverage') && read('src/api/supplyChainApi.ts').includes('getMrpSupplyTrace') && read('src/utils/mrpSupplyCoverage.js').includes('reconciliationWarning'), 'v1.14.5 MRP-to-PR-to-PO-to-GRN trace is not wired.');
assert.ok(v1134Migrations[0].includes('PRODUCTION_SCRAP_ALREADY_EXECUTED') && v1134Migrations[0].includes('UNIQUE') && v1134Migrations[0].includes('audit_logs'), 'Scrap execution must be one-time, unique and audited.');
assert.ok(reportsView.includes('filteredReplacements.map') && reportsView.includes('filteredPrintJobs.map') && reportsView.includes("format === 'json'"), 'Replacement and print-job reports must render and export filtered operational rows.');
assert.ok(reportsView.includes("const permissionKey = dataType === 'cs' ? 'service' : dataType;") && reportsView.includes('if (!reportTabRoles[permissionKey]?.includes(currentRole)) return;'), 'Report exports must enforce per-report role authorization.');
assert.ok(appShell.includes("<ReportsView orders={orders} serials={serials} cases={cases} replacements={replacements} currentRole={user?.role || 'Unassigned'}"), 'ReportsView must receive replacement rows and the authenticated role.');
assert.ok(sidebar.includes("userRole === ROLE.print\n    ? '/reports/printing'") && sidebar.includes("userRole === ROLE.cs\n      ? '/reports/service'"), 'The report workspace must route each role to an allowed default tab.');


const supplyApi = read('src/api/supplyChainApi.ts');
const inventoryValidation = read('src/utils/inventoryValidation.js');
assert.ok(supplyApi.includes('validateInventoryReservation(payload)') && supplyApi.includes('validateReservedIssue(payload)') && supplyApi.includes('validateInventoryTransfer(payload)') && supplyApi.includes('validateInventoryCount(payload, { bucket: true })') && supplyApi.includes('validateReservationRelease(id,quantity,reason)'), 'Inventory execution API must validate reservation, issue, transfer, count and release inputs before RPC calls.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1119-inventory-validation.mjs')) && inventoryValidation.includes('Source and destination inventory buckets must be different.'), 'v1.11.9 inventory validation tests and transfer-bucket guard are required.');
const planOrderValidation = read('src/utils/productionPlanOrderValidation.js');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1120-plan-order-readiness.mjs')) && supplyApi.includes('validateProductionPlanOrderReadiness') && planOrderValidation.includes('LINE_') && supplyApi.includes('sleepee_v18_create_order_from_plan'), 'Plan-to-order readiness preflight and contract test are required.');
const bomReservationMigration = read('supabase/proposed-migrations/20261207_021_order_line_bom_reservations_REVIEW_ONLY.sql');
const routingIssueMigration = read('supabase/proposed-migrations/20261207_022_routing_stage_material_issue_REVIEW_ONLY.sql');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1121-order-line-bom-reservations.mjs')) && supplyApi.includes('reserveOrderLineBom') && bomReservationMigration.includes('sleepee_v26_reserve_order_line_bom') && bomReservationMigration.includes('FOR UPDATE OF pol, po'), 'Atomic BOM-driven order-line reservation API/RPC and test are required.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1122-routing-stage-issue.mjs')) && supplyApi.includes('issueReservedMaterialAtRoutingStep') && routingIssueMigration.includes('sleepee_v27_issue_reserved_material_at_step') && routingIssueMigration.includes('routing_step_id'), 'Routing-stage-aware issue RPC/API and traceable ledger fields are required.');
const wasteReturnMigration = v1123Migrations[0];
const materialReconciliationMigration = v1124Migrations[0];
assert.ok(wasteReturnMigration.includes('sleepee_v28_record_production_material_waste') && wasteReturnMigration.includes('sleepee_v28_return_unused_production_material') && wasteReturnMigration.includes('production_material_waste') && wasteReturnMigration.includes('production_material_returns'), 'Production waste and unused-material return RPCs/tables are required.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1123-waste-returns.mjs')) && supplyApi.includes('recordProductionMaterialWaste') && supplyApi.includes('returnUnusedProductionMaterial'), 'Waste/return test and API contracts are required.');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1124-material-reconciliation.mjs')) && materialReconciliationMigration.includes('sleepee_v29_get_production_material_reconciliation') && supplyApi.includes('getProductionMaterialReconciliation') && fs.readFileSync(path.join(root,'src/components/InventoryOperationsPanel.tsx'),'utf8').includes('تسوية استهلاك الخامات حسب أمر الإنتاج'), 'Production material reconciliation report migration, API, UI and test are required.');
const stageExecutionMigration = v1125Migrations[0];
const productionExecutionApi = read('src/api/productionExecutionApi.ts');
assert.ok(fs.existsSync(path.join(root,'scripts/test-v1125-production-stage-execution.mjs')) && stageExecutionMigration.includes('sleepee_v30_record_production_stage_event') && stageExecutionMigration.includes('production_stage_events') && productionExecutionApi.includes('recordStageEvent') && productionExecutionApi.includes('getBatchLineEvents'), 'Routing-stage production execution ledger migration, API and test are required.');

console.log(JSON.stringify({status:'PASS', checks:[
  `canonical role names (${roles.length})`,
  `active source files inspected (${sourceFiles.length})`,
  `runtime RPC contracts (${definedRpcs.size})`,
  `API database contracts (${referencedTables.size} relations/buckets; ${calledRpcs.size} RPCs)`,
  'no destructive SQL in proposed migrations',
  'no direct warranty/serial/print-success writes',
  'controlled print-state RPC wired from API',
  'guarded production-order state RPC wired from API',
  'atomic production-order creation and batch creation with partial line allocations',
  'order partial/completed status derived from completed batch allocations',
  'multi-model serial generation and sale-gated warranty activation',
  'global search customer/service and production scopes enforced',
  'profile visibility narrowed to self/Administrator',
  'print job metadata normalized into JSONB while preserving legacy reads',
  'Realtime subscription tables covered by a guarded additive publication migration and read-only verifier',
  'canonical SSoT SHA-256 matches the preserved original',
  `lockfile dependency closure (${visited.size} package paths)`,
  `release metadata aligned at ${pkg.version}`,
  'critical inventory/MRP/engineering reads use deterministic pagination to avoid silent PostgREST row-cap truncation',
  'v1.11.9 inventory reservation, issue, transfer, count and release validation wired before RPC calls',
  'v1.12.0 plan-to-order readiness preflight with transactional database recheck',
  'v1.12.1 atomic BOM-driven material reservations per production order line',
  'v1.12.2 routing-stage material issue with immutable ledger traceability',
  'v1.12.3 waste classification and unused-material return controls',
  'v1.12.4 order-line BOM material reconciliation report',
  'v1.12.5 append-only routing-stage execution events for processed, good, defective and rework quantities; approved-version and batch-allocation guards',
  'v1.12.7 batch progress summary grouped by allocation and routing step; cross-stage totals explicitly non-additive',
  'v1.12.8 defect dispositions are append-only, defect-event scoped, quantity-capped, row-locked, role-gated and audited',
  'v1.12.9 batch serial coverage is read-only and explicitly separate from quality acceptance',
  'v1.13.0 rework execution and QC events are disposition-scoped, quantity-capped, append-only, row-locked and audited',
  'v1.13.1 QC acceptance can be explicitly posted once as good output through a unique immutable posting ledger; original defect routing trace and audit retained',
  'v1.13.2 QC-accepted good output can be explicitly linked to existing same-batch/model serials with exact quantity, uniqueness, immutable ledger and audit; no serial generation',
  'v1.13.3 production UI loads existing eligible same-batch/model serials, requires exact quantity and exposes immutable assignment status',
  'v1.13.4 physical scrap execution is one-time, disposition-linked, role-gated, immutable and audited; it does not post finished-goods inventory',
  'v1.13.5 read-only production reconciliation covers defects, dispositions, scrap execution, rework, QC outcomes and accepted-good posting without cross-stage double counting',
  'v1.14.0 integrated production control tower loads daily batch-stage events in one query and exposes order-line BOM/material reconciliation with explicit non-certified metric boundaries',
  'v1.14.1 integrated PR/PO/GRN pipeline exposes approval, overdue, outstanding quantity, inspection and posting queues without automatic workflow transitions',
  'v1.14.2 plan release preflight combines approved Production Version, routing coverage, MRP mapping and warehouse-level stock sourcing without performing reservations or transfers',
  'v1.14.3 persisted production schedule slots are reviewed for machine-time overlaps, malformed windows and quantity over-allocation; read-only and not a capacity re-simulation',
  'v1.14.4 MRP requirement need-by dates are compared with material lead-time master; undated expected receipts remain explicitly unverified',
  'v1.14.5 MRP requirement supply coverage traces PR, PO and posted GRN quantities without double-counting receipts',
  'v1.14.6 warehouse position reports free stock net of all active reservations and attributes only explicit plan-line reservations',
  'v1.15.0 per-order-line BOM material readiness is advisory, aggregates free stock across warehouses, and does not attribute unlinked reservations',
  'v1.15.1 reservation location/lot traceability is read-only and does not allocate warehouse-level reservations to stock buckets',
  'consolidated verify:all runner and continuity/handoff controls included',
  'no local environment secrets or duplicate root audit reports',
  'editable SVG diagrams and admin bootstrap instructions present',
  'v1.8 inventory, batch-progress and plan-progress aggregate fan-out guards',
  'operational 251-material seed remains blocked pending Arabic-name, BOM-code and engineering approval review',
  'v1.8 MRP, inspected-GRN posting and reservation-release RPC contracts present',
  'v1.8 additive operational-engine migration and verifier included',
  'v1.8.3 multi-line planning scenarios, scenario comparison, machine-alternative analysis and label-editor undo/redo included',
  'v1.8.4 inventory reserve/issue/transfer/count RPCs and controlled UI included',
  'v1.8.5 source-data quality review UI reads private staging via manager-only read RPCs',
  'source quality review remains read-only and cannot approve or seed operational masters',
  'v1.8.6 audited Raw Material Master panel uses manager-only RPC and blocks direct table writes',
  'v1.8.7 BOM/Routing/CAD/Production Version lifecycle approval RPCs and immutable version-header controls included',
  'v1.8.8 standalone public warranty search aligned with uploaded visual reference and privacy-safe public RPC',
  'v1.8.8 camera and image QR/barcode scanning decoded locally without uploading camera frames',
  'v1.8.9 browser voice input added as opt-in transcript entry with manual search confirmation',
  'v1.8.9 inventory counts support warehouse/location/lot buckets and retain zero-variance count events',
  'v1.9.0 cancellation/hold triggers release outstanding order/plan-line reservations while preserving issued stock and audit history',
  'v1.9.0 dashboard printer status is unverified until hardware confirmation and report exports exclude customer PII',
  'v1.9.0 reports support browser print/save-to-PDF and customer-service dashboard navigation is routed correctly',
  'inventory write privileges hardened and location/lot traceability safeguards included',
  'read-only SQL preflight and scoped migration-006 rollback scripts included',
  'v1.9.0 migration 015 preflight, verifier and function-only rollback included',
  'v1.9.0 plan-line hold/cancel/resume controls are role restricted; linked order lines are managed only through their production order',
  'v1.9.0 plan-line hold/cancel/resume controls require explicit re-reservation after resume',
  'v1.9.0 reservation and plan-to-order operations serialize against cancellation/line transitions; rollback restores exact pre-015 RPC bodies',
  'v1.10 2D CAD layer geometry editor persists source-bounded layout in existing JSONB payload; schematic 3D preview is data-gated',
  'v1.10 planning-only cost model requires source reference and stores assumptions without financial ledger postings',
  'v1.10 source data review exposes unique SAP candidates as unapproved candidates; no source rows are promoted automatically',
  'v1.10 genuine XLSX reports are generated with OOXML workbook structure and exclude customer PII',
  'v1.10 SQL migration has read-only preflight, verifier and function-only rollback; all remain REVIEW_ONLY',
  'v1.11 in-app notifications are generated from production, service, replacement and print events and scoped to the recipient',
  'v1.11 service cases enforce Open → Assigned → In Progress → Resolved → Closed server-side',
  'v1.11 global search includes serial, customer, case, warranty, production, replacement and print-job branches with role-scoped deep links',
  'v1.11 dashboard quick actions, KPIs and recent operational events are role-gated and backed by database events',
  'v1.11 notification and workflow migrations include read-only preflights and verification; SQL remains REVIEW_ONLY',
  'v1.11.1 Customer Service 360 provides searchable case-list deep links, awaited writes, committed-state optimistic updates, private attachment listings and temporary case-scoped signed URLs',
  'v1.11.1 replacement and print-job registers support filtered CSV/XLSX/JSON exports with role-scoped routes and privacy-safe fields'
]}, null, 2));
