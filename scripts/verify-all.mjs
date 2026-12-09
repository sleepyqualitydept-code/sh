import { spawnSync } from 'node:child_process';
import process from 'node:process';

const checks = [
  ['Release structure and canonical contracts', 'scripts/verify-release.mjs'],
  ['Factory source staging audit', 'scripts/test-source-staging-audit.mjs'],
  ['Label geometry', ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', 'scripts/test-label-geometry.mjs']],
  ['TypeScript source syntax check', 'scripts/test-source-syntax.mjs'],
  ['Supabase paginated reads', 'scripts/test-supabase-pagination.mjs'],
  ['Operational guardrails', 'scripts/test-operational-guardrails.mjs'],
  ['XLSX package generation', 'scripts/test-xlsx-export.mjs'],
  ['Planning cost model', 'scripts/test-planning-cost-model.mjs'],
  ['v1.10 SQL contracts', 'scripts/test-v110-contracts.mjs'],
  ['v1.11 search, notifications and service workflows', 'scripts/test-v111-notifications-search.mjs'],
  ['v1.11.1 reports and privacy boundaries', 'scripts/test-v111-reports.mjs'],
  ['Migration and verification package integrity', 'scripts/test-migration-pairing.mjs'],
  ['v1.11.4 service attachment hardening', 'scripts/test-v1114-attachment-hardening.mjs'],
  ['Procurement input validation', 'scripts/test-procurement-validation.mjs'],
  ['MRP procurement advisory review', 'scripts/test-mrp-procurement-review.mjs'],
  ['v1.11.8 MRP to PR server quantity alignment', 'scripts/test-v1118-mrp-pr-alignment.mjs'],
  ['v1.11.9 inventory execution input validation', 'scripts/test-v1119-inventory-validation.mjs'],
  ['v1.12.0 production plan to order readiness', 'scripts/test-v1120-plan-order-readiness.mjs'],
  ['v1.12.1 order-line BOM reservations', 'scripts/test-v1121-order-line-bom-reservations.mjs'],
  ['v1.12.2 routing-stage material issue', 'scripts/test-v1122-routing-stage-issue.mjs'],
  ['v1.12.3 production material waste and returns', 'scripts/test-v1123-waste-returns.mjs'],
  ['v1.12.4 production material reconciliation report', 'scripts/test-v1124-material-reconciliation.mjs'],
  ['v1.12.5 production routing-stage execution ledger', 'scripts/test-v1125-production-stage-execution.mjs'],
  ['v1.12.6 production stage execution UI', 'scripts/test-v1126-production-stage-ui.mjs'],
  ['v1.12.7 production progress by routing stage', 'scripts/test-v1127-production-progress-summary.mjs'],
  ['v1.12.8 production defect disposition controls', 'scripts/test-v1128-defect-disposition.mjs'],
  ['v1.12.9 production batch serial coverage', 'scripts/test-v1129-serial-coverage.mjs'],
  ['v1.13.0 controlled rework execution and QC', 'scripts/test-v1130-rework-qc.mjs'],
  ['v1.13.1 explicit QC accepted good-output posting', 'scripts/test-v1131-qc-good-output-posting.mjs'],
  ['v1.13.2 explicit QC accepted serial assignment', 'scripts/test-v1132-qc-serial-assignment.mjs'],
  ['v1.13.3 QC serial assignment UI', 'scripts/test-v1133-qc-serial-ui.mjs'],
  ['v1.13.4 controlled physical scrap execution', 'scripts/test-v1134-scrap-execution.mjs'],
  ['v1.13.5 production, defect, rework and scrap reconciliation', 'scripts/test-v1135-production-reconciliation.mjs'],
  ['v1.14.0 integrated production control tower and material reconciliation UI', 'scripts/test-v1140-integrated-control-tower.mjs'],
  ['v1.14.1 integrated PR/PO/GRN pipeline visibility and action queue', 'scripts/test-v1141-supply-chain-pipeline.mjs'],
  ['v1.14.2 integrated plan release readiness and cross-warehouse sourcing review', 'scripts/test-v1142-plan-readiness.mjs'],
  ['v1.14.3 finite-capacity production schedule integrity', 'scripts/test-v1143-schedule-integrity.mjs'],
  ['v1.14.4 MRP material need-date and procurement lead-time risk review', 'scripts/test-v1144-material-procurement-timing.mjs'],
  ['v1.14.5 traceable MRP-to-PR-to-PO-to-posted-GRN supply coverage', 'scripts/test-v1145-mrp-supply-coverage.mjs'],
  ['v1.14.6 warehouse position and plan-linked reservation review', 'scripts/test-v1146-warehouse-reservation-review.mjs'],
  ['v1.15.0 per-production-order-line BOM material readiness', 'scripts/test-v1150-production-material-readiness.mjs'],
  ['v1.15.1 reservation location and lot traceability review', 'scripts/test-v1151-material-pick-traceability.mjs'],
  ['v2.0 five-bundle factory operational readiness matrix', 'scripts/test-v200-operational-readiness.mjs'],
  ['v2.0.1 ledger-based inventory pick planning', 'scripts/test-v201-inventory-pick-planning.mjs'],
  ['v2.0.4 hardened material pick, dispatch and department custody', 'scripts/test-v202-material-handoff.mjs'],
  ['v2.0.5 department material shortage and receipt reconciliation', 'scripts/test-v205-department-shortage.mjs'],
  ['v2.0.7 model-specific BOM and routing release preflight', 'scripts/test-v207-engineering-release-readiness.mjs'],
  ['v2.0.8 authoritative database-side engineering release guards', 'scripts/test-v208-engineering-server-guards.mjs'],
  ['v2.1.3 engineering review decision validation', 'scripts/test-engineering-review-decisions.mjs'],
  ['v2.1.4 identity-bound engineering review approval ledger', 'scripts/test-v214-engineering-review-ledger.mjs'],
  ['v2.1.5 engineering review workbench UI and navigation', 'scripts/test-v215-engineering-review-ui.mjs'],
  ['v2.1.6 BOM/Routing copy-to-draft workbench and database mutation guards', 'scripts/test-v216-engineering-workbench-clone-guards.mjs'],
  ['v2.1.7 draft-only component/operation duplication and completeness indicators', 'scripts/test-v217-engineering-editing.mjs'],
  ['v2.1.8 Production Version comparison', 'scripts/test-v218-production-version-comparison.mjs'],
  ['v2.1.9 Production Version draft editing and server validation', 'scripts/test-v219-production-version-draft-edit.mjs'],
  ['v2.2.0 BOM/Routing engineering detail comparison', 'scripts/test-v220-engineering-detail-comparison.mjs'],
  ['v2.2.1 machine master, machine-aware routing, immutable snapshots and Engineering Change', 'scripts/test-v221-machine-change-snapshot.mjs'],
  ['v2.2.2 SECURITY DEFINER fail-closed hardening', 'scripts/test-v222-security-hardening.mjs'],
  ['Authenticated-first core-table checks and RLS diagnostics', 'scripts/test-core-table-check-auth.mjs'],
  ['Centralized application version consistency', 'scripts/test-version-consistency.mjs'],
  ['Public warranty portal navigation and privacy', 'scripts/test-public-portal-navigation.mjs'],
  ['Read-only release schema inventory contract', 'scripts/test-release-schema-inventory-read-only.mjs'],
  ['Visual production planning workspace and read-only Gantt contracts', 'scripts/test-production-planning-workspace.mjs'],
  ['Machine schedule overlap audit scenarios', 'scripts/test-production-schedule-audit.mjs'],
  ['Unified industrial ERP shell and workspace contracts', 'scripts/test-industrial-erp-ui-contract.mjs'],
];

let failed = 0;
console.log('\nSLEEPEE CONSOLIDATED LOCAL VERIFICATION\n');
for (const [label, file] of checks) {
  console.log(`\n[RUN] ${label}`);
  const args = Array.isArray(file) ? file : [file];
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (result.status === 0) console.log(`[PASS] ${label}`);
  else {
    failed++;
    console.error(`[FAIL] ${label} (exit=${result.status ?? 'signal'})`);
  }
}
console.log(`\nRESULT: ${checks.length - failed}/${checks.length} local checks passed.`);
console.log('LIMIT: This suite does not run TypeScript typecheck/build, live Supabase, RLS/Auth/Storage/Realtime, external providers, or physical printer/device tests.');
if (failed) process.exit(1);
