import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

const globalSearch = read('src/components/GlobalSearchModal.tsx');
const app = read('src/App.tsx');
const notifications = read('src/components/NotificationsBell.tsx');
const notificationsApi = read('src/api/notificationsApi.ts');
const customerService = read('src/components/CustomerServiceView.tsx');
const production = read('src/components/ProductionView.tsx');
const serialization = read('src/components/SerializationView.tsx');
const warranty = read('src/components/WarrantyView.tsx');
const dashboard = read('src/components/DashboardView.tsx');
const permissions = read('src/security/permissions.ts');
const notificationSql = read('supabase/proposed-migrations/20261207_017_in_app_notifications_REVIEW_ONLY.sql');
const workflowSql = read('supabase/proposed-migrations/20261207_018_service_case_workflow_and_search_alignment_REVIEW_ONLY.sql');
const rollbackSql = read('supabase/operations/20261207_018_service_case_workflow_and_search_alignment_rollback_REVIEW_ONLY.sql');
const runtimeBase = read('supabase/proposed-migrations/20261010_002_sleepee_runtime_contracts_v1_6_REVIEW_ONLY.sql');

for (const [kind, route] of Object.entries({
  customer: '/customer-service/customers',
  service_case: '/customer-service/cases',
  warranty: '/warranty/search',
  order: '/production/orders',
  batch: '/production/batches'
})) {
  assert.ok(globalSearch.includes(`${kind}: '${route}'`), `Global search route missing for ${kind}`);
}
assert.ok(globalSearch.includes("serial: ['Administrator', 'Production Manager', 'Production Operator'].includes(currentRole) ? '/serialization/search' : '/warranty/activations'"), 'Serial search route must respect whether the role uses production serialization or warranty workspace');
assert.ok(globalSearch.includes("replacement: '/replacement/requests'") && globalSearch.includes("print_job: '/printing/jobs'"), 'Global search must route replacement requests and print jobs to their workspaces');
assert.ok(globalSearch.includes('`${routes[item.match_type]}?q=${encodeURIComponent(item.display_text)}`'), 'Replacement deep-link query must be passed to the replacement workspace filter');
assert.ok(globalSearch.includes("case 'replacement'") && globalSearch.includes("case 'print_job'"), 'Global search must provide distinct icons for replacement and print-job results');
assert.ok(app.includes("currentRole={user?.role || 'Unassigned'}"), 'Global search modal must receive the authenticated role');
assert.ok(globalSearch.includes('recordId: item.record_id') && globalSearch.includes('query: item.display_text'), 'Global search must pass target record ID and query');
assert.ok(/navigate\(path, state \? \{ state \} : undefined\)/.test(app), 'App must forward global-search route state');
assert.ok(/globalSearch/.test(customerService) && /seed\.recordId/.test(customerService), 'Customer Service must open searched customer/case records');
assert.ok(/globalSearch/.test(production) && /recordId/.test(production), 'Production must open searched order/batch records');
assert.ok(/globalSearch/.test(serialization) && /recordId/.test(serialization), 'Serialization must open searched serial records');
assert.ok(/globalSearch/.test(warranty) && /recordId/.test(warranty), 'Warranty must open searched warranty records');
assert.ok(/globalSearch/.test(read('src/components/PrintView.tsx')) && /seed\.recordId/.test(read('src/components/PrintView.tsx')) && /setSelectedJobDetails/.test(read('src/components/PrintView.tsx')), 'Print View must open the exact print-job details from a search deep link');
const replacementView = read('src/components/ReplacementsView.tsx');
assert.ok(replacementView.includes("new URLSearchParams(location.search).get('q')") && replacementView.includes('filteredReplacements.map'), 'Replacement workspace must apply the query passed from global search');
assert.ok(warranty.includes("currentSubTab === 'activations'") && warranty.includes('handleValidateSerialForActivation(seed.query)'), 'Warranty users must be able to open a searched serial in the activation/validation workspace');

assert.ok(app.includes('<NotificationsBell userId={user?.id || null} lang={lang} />'), 'Notifications bell must be mounted in the authenticated header');

assert.ok(/currentRole=\{user\?\.role \|\| 'Unassigned'\}/.test(app), 'Dashboard must receive the authenticated role');
assert.ok(dashboard.includes("['Administrator', 'Production Manager', 'Production Operator'].includes(currentRole)"), 'Production KPIs must be restricted to production roles');
assert.ok(dashboard.includes("['Administrator', 'Production Manager', 'Printing Operator', 'Read Only User'].includes(currentRole)"), 'Printing KPI must be restricted to print-capable roles');
assert.ok(dashboard.includes("['Administrator', 'Customer Service User'].includes(currentRole)"), 'Customer case details must be restricted to Administrator and Customer Service');
assert.ok(dashboard.includes('Quick Actions') && dashboard.includes('Recent Operations') && dashboard.includes('notificationsApi.getRecent(8)'), 'Operational Center dashboard must show role-based quick actions and recent DB-backed operations');
assert.ok(dashboard.includes("item.status !== 'resolved' && item.status !== 'closed'"), 'Dashboard intervention list must exclude resolved/closed cases');
assert.ok(dashboard.includes('{canSeeCustomerService && <div') && dashboard.includes('{(canSeePrinting || canSeeCustomerService) && <div'), 'Dashboard panels must be conditional by role');
assert.ok(permissions.includes("'Production Manager': ['/dashboard', '/master-data', '/manufacturing-engineering', '/supply-chain'"), 'Production Manager must be allowed to open the Supply Chain workspace shown in Sidebar');
assert.ok(globalSearch.includes('const handleClearSearch') && globalSearch.includes('requestSequence.current += 1;'), 'Clearing global search must invalidate in-flight results');
assert.ok(globalSearch.includes("if (!supabase) throw new Error('Supabase client is not configured.')"), 'Global search must distinguish missing Supabase from a genuine empty result');
assert.ok(notifications.includes('Supabase is not configured for this workspace.'), 'Notification center must not silently claim an empty inbox when Supabase is unavailable');

assert.ok(notifications.includes("table: 'sleepee_notifications'") && notifications.includes('recipient_user_id=eq.${userId}'), 'Realtime notifications must be scoped to the authenticated recipient');
assert.ok(notifications.includes("item.action_path.startsWith('/')") && notifications.includes("!item.action_path.startsWith('//')"), 'Notification paths must be restricted to local app paths');
assert.ok(notificationsApi.includes("'warranty_activation'"), 'Warranty activation notifications must be part of the typed client contract');
assert.ok(notificationsApi.includes("rpc('sleepee_v111_mark_notification_read'") && notificationsApi.includes("rpc('sleepee_v111_mark_all_notifications_read'"), 'Notification read-state APIs missing');
assert.ok(notifications.includes("print_job: 'تحديث مهمة طباعة'"), 'Print job notifications must describe both new jobs and status updates');
assert.ok(dashboard.includes("print_job: 'تحديث مهمة طباعة'"), 'Dashboard recent activity must describe print job status updates accurately');
assert.ok(notificationSql.includes('CREATE TABLE public.sleepee_notifications'), 'Notification persistence table missing');
assert.ok(notificationSql.includes("v_roles := ARRAY['Administrator','Customer Service User','Warranty Manager','Read Only User']") && notificationSql.includes("v_path := '/warranty/activations'"), 'Warranty activation alerts must route only to roles allowed to open the warranty workspace');
assert.ok(notificationSql.includes("v_roles := ARRAY['Administrator','Customer Service User']") && !notificationSql.includes("v_roles := ARRAY['Administrator','Customer Service User','Warranty Manager']"), 'Notifications must not route service/replacement alerts to roles blocked from those views');
assert.ok(notificationSql.includes("v_roles := ARRAY['Administrator','Production Manager','Production Operator']") && !notificationSql.includes("v_roles := ARRAY['Administrator','Production Manager','Production Operator','Printing Operator']"), 'Production order alerts must only go to roles allowed to open production');
assert.ok(notificationSql.includes('trg_sleepee_notify_warranty_activations') && notificationSql.includes('trg_sleepee_notify_production_orders') && notificationSql.includes('trg_sleepee_notify_service_cases') && notificationSql.includes('trg_sleepee_notify_replacements') && notificationSql.includes('trg_sleepee_notify_print_jobs'), 'Notification source triggers incomplete');
assert.ok(notificationSql.includes('AFTER INSERT OR UPDATE OF job_metadata ON public.print_jobs') && notificationSql.includes("v_old->'job_metadata'->>'status'") && notificationSql.includes('Print job status changed'), 'Print-job notifications must include actual job-metadata status changes and retry attempts');
assert.ok(notificationSql.includes("v_path := '/printing/jobs'"), 'Print-job notification must open the job detail/list workspace');
assert.ok(notificationSql.includes('recipient_user_id = auth.uid()'), 'Notification SELECT policy must be recipient-owned');
assert.ok(notificationSql.includes('REVOKE ALL ON public.sleepee_notifications FROM PUBLIC, anon, authenticated'), 'Clients must not directly insert/update/delete notifications');

assert.ok(workflowSql.includes("AND v_role IN ('Administrator','Production Manager','Production Operator','Customer Service User','Warranty Manager','Read Only User')"), 'Serial search must be limited to roles allowed to open production serialization or warranty validation');
assert.ok(workflowSql.includes("AND v_role IN ('Administrator','Customer Service User')") && workflowSql.includes('FROM public.replacement_requests rr'), 'Replacement global search must remain restricted to Administrator and Customer Service');
assert.ok(workflowSql.includes("AND v_role IN ('Administrator','Printing Operator','Production Manager','Read Only User')") && workflowSql.includes('FROM public.print_jobs pj'), 'Print-job global search must remain restricted to print-workspace roles');
assert.ok(workflowSql.includes("OR pj.id::text ILIKE '%' || v_query || '%'"), 'Print-job search must support both job number and stable UUID lookup');
assert.ok(workflowSql.includes("OR pj.printer_name ILIKE '%' || v_query || '%'"), 'Print-job search must support printer-name filtering');
assert.ok(workflowSql.includes("OR pj.printer_name ILIKE '%' || v_query || '%')\n       AND v_role IN"), 'Print-job OR predicates must be parenthesized before role filtering');
assert.ok(/SELECT 'print_job'[\s\S]*?WHERE \([\s\S]*?\)\s+AND v_role IN \('Administrator','Printing Operator','Production Manager','Read Only User'\)/.test(workflowSql), 'Print-job search role filter must gate the complete OR predicate');
assert.ok(workflowSql.includes("AND v_role IN ('Administrator','Production Manager','Production Operator')"), 'Production order/batch searches must exclude Printing Operator');
assert.ok(workflowSql.includes("WHEN 'open' THEN 'assigned'") && workflowSql.includes("WHEN 'assigned' THEN 'inprogress'") && workflowSql.includes("WHEN 'inprogress' THEN 'resolved'") && workflowSql.includes("WHEN 'resolved' THEN 'closed'"), 'Ordered service-case transitions missing');
assert.ok(customerService.includes("open: 'assigned', assigned: 'inprogress', inprogress: 'resolved', resolved: 'closed'"), 'Customer-service UI must offer only the next ordered workflow transition');
assert.ok(customerService.includes('caseListMatches') && customerService.includes('All service cases') && customerService.includes('handleSearch(item.caseNumber || item.id, item.id)'), 'Customer Service cases workspace must provide a searchable status-filtered all-cases list with deep links');
assert.ok(customerService.includes('await onAddCase({') && customerService.includes('setCaseSubmitting(true)') && customerService.includes('caseSubmitError'), 'Service-case creation must await the write, prevent duplicate submit and preserve user input on failure');
assert.ok(customerService.includes('await onAddTimelineNote(caseId, note') && customerService.includes('setNoteSavingCaseId(caseId)') && customerService.includes('noteError'), 'Service-case timeline notes must await persistence and surface failures');
assert.ok(app.includes('await serviceCasesApi.updateStatus(caseId, status)') && app.includes('const updatedCases = await serviceCasesApi.getAll()'), 'Service-case status changes must reload the server-authored history after RPC completion');
assert.ok(app.includes('setCases((previous) => [newCase, ...previous.filter') && app.includes('noteId = await serviceCasesApi.insertTimelineNote') && app.includes('status RPC succeeded; keep the committed state visible'), 'Service-case successful writes must remain visible if the follow-up SELECT fails, avoiding false failure messages and duplicate submissions');
assert.ok(read('src/api/serviceCasesApi.ts').includes('Return a local optimistic row; the caller refreshes separately.') && read('src/api/serviceCasesApi.ts').includes('return fallback;'), 'Service-case creation must return a local committed-operation fallback after the RPC, without depending on a follow-up SELECT');
assert.ok(customerService.includes('serviceAttachmentsApi.getForCase(serviceCase.id)') && customerService.includes('serviceAttachmentsApi.createSignedUrl(caseId, attachment.file_path)') && customerService.includes('attachmentUrls[attachment.id]'), 'Service-case attachments must be listed from Supabase and opened with case-scoped temporary URLs');
assert.ok(customerService.includes('setCaseAttachments(previous =>') && customerService.includes('attachmentError'), 'Service-case attachment upload must update the list and surface errors without browser alerts');
assert.ok(read('src/api/serviceAttachmentsApi.ts').includes('filePath.startsWith(`${caseId}/`)') && read('src/api/serviceAttachmentsApi.ts').includes('createSignedUrl'), 'Attachment URLs must be restricted to the owning case folder');
assert.ok(rollbackSql.includes('Migration 018') && rollbackSql.includes('No business rows or tables are deleted'), 'Migration 018 rollback safety note missing');
for (const fn of ['update_service_case_status_v2','global_search']) {
  const findFunction = (source) => {
    const start = source.toLowerCase().indexOf(`create or replace function public.${fn}`);
    assert.ok(start >= 0, `Function ${fn} missing in one of the compared SQL files`);
    const end = source.indexOf('$$;', start) + 3;
    assert.ok(end > start, `Function ${fn} is not terminated`);
    return source.slice(start, end).replace(/\s+/g, ' ').trim().toLowerCase();
  };
  assert.equal(findFunction(rollbackSql), findFunction(runtimeBase), `Rollback must restore the exact baseline function body: ${fn}`);
}
assert.ok(exists('supabase/operations/20261207_018_service_case_workflow_and_search_alignment_preflight_READ_ONLY.sql'), 'Migration 018 preflight missing');
assert.ok(exists('supabase/verification/20261207_018_service_case_workflow_and_search_alignment_verify_REVIEW_ONLY.sql'), 'Migration 018 verification missing');
const workflowPreflight = read('supabase/operations/20261207_018_service_case_workflow_and_search_alignment_preflight_READ_ONLY.sql');
assert.ok(workflowPreflight.includes("to_regclass('public.replacement_requests')") && workflowPreflight.includes("to_regclass('public.print_jobs')"), 'Migration 018 preflight must verify the additional search source tables');
const workflowVerifier = read('supabase/verification/20261207_018_service_case_workflow_and_search_alignment_verify_REVIEW_ONLY.sql');
assert.ok(workflowVerifier.includes('replacement_search_branch_present') && workflowVerifier.includes('print_job_search_branch_present') && workflowVerifier.includes('serial_search_role_scope_present'), 'Migration 018 verification must validate all new search branches and scopes');

console.log('PASS: v1.11 role dashboards, quick actions, recent activity, global-search deep links, notification ownership/events, ordered service workflow and exact rollback restoration.');
