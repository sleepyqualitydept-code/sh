import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = (file) => fs.readFileSync(file, 'utf8');

const dashboard = read('src/components/DashboardView.tsx');
const reports = read('src/components/ReportsView.tsx');
const sidebar = read('src/components/Sidebar.tsx');
const production = read('src/components/ProductionView.tsx');
const app = read('src/App.tsx');
const procurement = read('src/components/ProcurementWorkbench.tsx');
const supplyChainApi = read('src/api/supplyChainApi.ts');
const autoReleaseMigration = read('supabase/proposed-migrations/20261207_015_auto_release_cancelled_order_reservations_v1_9_REVIEW_ONLY.sql');

assert.ok(dashboard.includes('new Date()') && dashboard.includes('todayLabel'), 'Dashboard date must be dynamic, not hard-coded.');
assert.ok(!dashboard.includes('Oct 5, 2026'), 'Stale hard-coded dashboard date remains.');
assert.ok(dashboard.includes('Connection not verified') && dashboard.includes('الاتصال غير متحقق'), 'Printer must not be presented as connected without hardware verification.');
assert.ok(dashboard.includes('awaiting print confirmation') && dashboard.includes('بانتظار تأكيد الطباعة'), 'Generated serials must be distinguished from confirmed physical print jobs.');
assert.ok(!dashboard.includes('USB Connection'), 'Dashboard must not assert an unverified USB connection.');
assert.ok(dashboard.includes("onNavigateTo('/customer-service/cases')"), 'Customer service dashboard shortcut must use the registered absolute route.');
assert.ok(!dashboard.includes("onNavigateTo('cs')"), 'Broken /cs dashboard navigation shortcut remains.');
assert.ok(sidebar.includes('__APP_VERSION__') && sidebar.includes('displayVersion'), 'Sidebar release marker must use centralized application version metadata.');

const exportSection = reports.split('// Export helper')[1]?.split('// Aggregation of orders by Brand')[0] || '';
for (const field of ['customerName','customerPhone','customerGovernorate']) {
  assert.ok(!exportSection.includes(field), `Reports CSV export must not expose ${field}.`);
}
assert.ok(exportSection.includes('filteredSerials.map'), 'Warranty CSV must honor selected brand/category filters.');
assert.ok(reports.includes("window.print()") && reports.includes('sleepee-report-print-root'), 'Report print/PDF path or print root is missing.');
assert.ok(production.includes('فك الكميات المحجوزة') && production.includes('window.confirm'), 'Order cancellation must warn about automatic release of unissued reservations.');
assert.ok(procurement.includes('transitionPlanLineStatus') && procurement.includes('فك الكميات المحجوزة غير المصروفة') && procurement.includes('إعادة حجز الخامات'), 'Plan line hold/cancel/resume workflow must warn about reservation release and explicit re-reservation.');
assert.ok(supplyChainApi.includes('sleepee_v25_transition_plan_line_status'), 'Plan line status changes must use the controlled status RPC.');
assert.ok(autoReleaseMigration.includes('trg_sleepee_v25_auto_release_held_or_cancelled_plan_line_reservations') && autoReleaseMigration.includes('sleepee_v25_transition_plan_line_status'), 'Database must auto-release plan-line reservations on hold/cancel through a guarded flow.');
assert.ok(autoReleaseMigration.includes('FOR SHARE') && autoReleaseMigration.includes('serialized_parent_locks'), 'Reservation creation must serialize with parent order/plan-line hold/cancel transitions.');
assert.ok(autoReleaseMigration.includes('PLAN_LINE_ALREADY_LINKED_TO_PRODUCTION_ORDER'), 'Plan-line state changes must be blocked after conversion into a production order.');
assert.ok(supplyChainApi.includes('production_order_lines(id,production_order_id,production_orders(order_number,status))'), 'Plan workbench must identify lines already linked to production orders.');
assert.ok(autoReleaseMigration.includes('PERFORM 1 FROM public.production_plan_lines WHERE plan_id=p_plan_id ORDER BY line_no FOR SHARE'), 'Plan-to-order conversion must serialize with plan-line transitions.');
assert.ok(autoReleaseMigration.includes('WHERE id=p_plan_id FOR UPDATE'), 'Concurrent plan-to-order conversions must serialize on the plan header.');

const publicRoute = app.indexOf("if (location.pathname.startsWith('/verify'))");
const authProvider = app.indexOf('<AuthProvider>', publicRoute);
assert.ok(publicRoute >= 0 && authProvider > publicRoute, 'Public warranty route must remain mounted outside employee AuthProvider.');

process.stdout.write(`${JSON.stringify({ status: 'PASS', checks: 21 }, null, 2)}\n`);
