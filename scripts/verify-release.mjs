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
const allSource = sourceFiles.map(read).join('\n');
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
assert.ok(runtime.includes("and v_role in ('Administrator','Production Manager','Production Operator','Printing Operator')"), 'Global search order/batch results must be production-role scoped');
assert.ok(foundation.includes("job_metadata jsonb not null default '{}'::jsonb"), 'Print jobs must store structured metadata in a JSONB column');
assert.ok(runtime.includes('select job_metadata into v_meta from public.print_jobs'), 'Print status RPC must update job_metadata, not printer_name');
assert.ok(runtime.includes('update public.print_jobs set job_metadata = v_meta'), 'Print status persistence must target job_metadata');
assert.ok(/job_metadata:\s*metaPayload/.test(read('src/api/printJobsApi.ts')), 'Print API must persist structured JSONB metadata');
assert.ok(/printer_name:\s*printerName/.test(read('src/api/printJobsApi.ts')), 'Print API must keep printer_name as a plain printer identifier');
assert.ok(/job_metadata/.test(read('src/api/printHistoryApi.ts')), 'Reprint must load immutable template snapshot from normalized job metadata');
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
assert.ok(!/\.from\(['"]warranty_activations['"]\)\s*\.update|\.from\(['"]warranty_activations['"]\)\s*\.insert/.test(allSource), 'Client writes warranty activations directly');
assert.ok(/rpc\(['"]replace_production_order_lines_v1['"]/.test(read('src/api/productionOrdersApi.ts')), 'Order line replacement is not atomic');
assert.ok(/rpc\(['"]update_production_batch_status_v1['"]/.test(read('src/api/batchesApi.ts')), 'Batch status API does not use controlled RPC');
assert.ok(fs.existsSync(path.join(root,'docs/architecture/SLEEPEE_SYSTEM_CONTEXT.svg')), 'System SVG missing');
assert.ok(fs.existsSync(path.join(root,'docs/architecture/SLEEPEE_OPERATING_FLOW.svg')), 'Operating flow SVG missing');
assert.ok(fs.existsSync(path.join(root,'supabase/operations/BOOTSTRAP_FIRST_ADMIN_TEMPLATE.sql')), 'First-admin bootstrap template missing');

// Confirm that API table/view/RPC references have a matching proposed database contract.
const allMigrations = migrations.join('\n');
const createdTables = new Set([...allMigrations.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
const createdViews = new Set([...allMigrations.matchAll(/create\s+(?:or\s+replace\s+)?view\s+public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
const referencedTables = new Set([...allSource.matchAll(/\.from\(\s*['\"]([a-zA-Z_][\w]*)['\"]\s*\)/g)].map(m => m[1]));
for (const table of referencedTables) {
  if (table === 'service') continue; // Supabase Storage bucket, not a PostgreSQL relation.
  assert.ok(createdTables.has(table) || createdViews.has(table), `API relation missing from proposed schema: ${table}`);
}
const calledRpcs = new Set([...allSource.matchAll(/\.rpc\(\s*['\"]([a-zA-Z_][\w]*)['\"]\s*/g)].map(m => m[1]));
const definedRpcs = new Set([...runtime.matchAll(/create\s+or\s+replace\s+function\s+public\.([a-zA-Z_][\w]*)/gi)].map(m => m[1]));
for (const rpc of calledRpcs) assert.ok(definedRpcs.has(rpc), `API RPC has no proposed definition: ${rpc}`);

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
const redundantRootReports = fs.readdirSync(root).filter(name => /^(?:APPLICATION_|DATABASE_|PHASE_|.*_AUDIT|.*_VERIFICATION|ROLE_PERMISSION_MATRIX|ROUTE_PERMISSION_MATRIX)/i.test(name));
assert.deepEqual(redundantRootReports, [], `Duplicate root reports remain: ${redundantRootReports.join(', ')}`);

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
  'no local environment secrets or duplicate root audit reports',
  'editable SVG diagrams and admin bootstrap instructions present'
]}, null, 2));
