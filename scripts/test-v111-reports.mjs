import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const reports = read('src/components/ReportsView.tsx');
const app = read('src/App.tsx');
const permissions = read('src/security/permissions.ts');
const authz = read('supabase/proposed-migrations/20261010_003_sleepee_authorization_policies_v1_6_REVIEW_ONLY.sql');
const printApi = read('src/api/printJobsApi.ts');

assert.ok(reports.includes("replacement: ['Administrator', 'Customer Service User']"), 'Replacement reports must be limited to the two roles with replacement-request SELECT access.');
assert.ok(reports.includes("printing: ['Administrator', 'Production Manager', 'Printing Operator', 'Customer Service User', 'Warranty Manager', 'Read Only User']"), 'Printing report role list must remain explicit and aligned with print_jobs SELECT policy.');
assert.ok(reports.includes("const permissionKey = dataType === 'cs' ? 'service' : dataType;") && reports.includes('if (!reportTabRoles[permissionKey]?.includes(currentRole)) return;'), 'Every export path must enforce its own report-role policy.');
assert.ok(app.includes(`<ReportsView orders={orders} serials={serials} cases={cases} replacements={replacements} currentRole={user?.role || 'Unassigned'}`), 'App must pass replacement dataset and authenticated role into ReportsView.');
assert.ok(reports.includes("currentSubTab === 'replacement' && reportTabRoles.replacement.includes(currentRole)"), 'Replacement export controls must only render on the authorized replacement tab.');
assert.ok(reports.includes("currentSubTab === 'printing' && reportTabRoles.printing.includes(currentRole)"), 'Print export controls must only render on the authorized printing tab.');
assert.ok(app.includes("'Printing Operator', 'Customer Service User', 'Warranty Manager', 'Read Only User'") && permissions.includes("'Printing Operator': ['/dashboard', '/printing', '/label-designer', '/reports']"), 'Printing Operator must reach the print report tab with its existing print_jobs SELECT permission.');
assert.ok(read('src/components/Sidebar.tsx').includes("userRole === ROLE.print\n    ? '/reports/printing'") && read('src/components/Sidebar.tsx').includes("userRole === ROLE.cs\n      ? '/reports/service'"), 'Reports workspace must route each role to a tab it is allowed to open.');
assert.ok(reports.includes('Replacement request register') && reports.includes('filteredReplacements.map'), 'Replacement report must expose the filtered request register as well as status counts.');
assert.ok(reports.includes("triggerReportDownload('replacement', 'json')") && reports.includes("triggerReportDownload('printing', 'json')"), 'Replacement and printing reports must support JSON export.');
assert.ok(reports.includes("dataType === 'replacement' ? 'Replacements' : dataType === 'printing' ? 'Print Jobs'"), 'Replacement and printing XLSX exports must use correct worksheet names.');
assert.ok(reports.includes('filteredCases.map') && reports.includes('filteredReplacements.map') && reports.includes('filteredPrintJobs.map'), 'Exports must use the current brand/category-filtered datasets.');
assert.ok(reports.includes('models.find((model) => model.id === line.model_id)?.category === selectedCategoryFilter'), 'Brand/category filters must resolve relational category IDs through the linked model, not compare UUIDs to display labels.');
assert.ok(reports.includes('lines.filter((line: any) => line.brand_id === b.id).reduce'), 'Brand production volume must aggregate multi-model order-line quantities, not only order header fields.');
assert.ok(reports.includes("'Original Serial', 'Replacement Serial', 'Status', 'Created At'") && !reports.includes("'Reason'") && !reports.includes("'Customer Name'"), 'Replacement exports must omit customer PII and free-text reasons.');
assert.ok(reports.includes("'Job Number', 'Batch ID', 'Printer', 'Copies', 'Status', 'Total Labels', 'Printed Labels', 'Failed Labels', 'Reprint', 'Created At'"), 'Print report must contain job state and label outcome counts.');
assert.ok(/window\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/.test(reports), 'CSV/JSON Blob URLs must not be revoked before the browser consumes the download.');
assert.ok(printApi.includes(".from('print_jobs')") && authz.includes('sleepee_v16_print_jobs_select'), 'Printing report source must be the protected print_jobs relation.');
assert.ok(authz.includes("public.get_current_user_role() in ('Administrator','Customer Service User')") && permissions.includes("'Customer Service User':"), 'Replacement report must respect the authorization policy for replacement_requests.');

console.log('PASS: v1.11.1 report role-gating, filtered exports, replacement/print job CSV-XLSX-JSON contracts and privacy boundaries.');
