import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from './lib/csv.mjs';

const root = process.cwd();
const queuePath = path.join(root, 'artifacts/source-data-audit/engineering-review-queue.csv');
const decisionPath = path.resolve(root, process.argv[2] || 'artifacts/source-data-audit/engineering-review-decisions-template.csv');
const allowed = new Set(['APPROVE_SOURCE_VALUE','REJECT_SOURCE_VALUE','REQUEST_CLARIFICATION','DUPLICATE_CONFIRMED','EXCLUDE_FROM_IMPORT']);
const fail = message => { console.error(`FAIL: ${message}`); process.exitCode = 1; };
if (!fs.existsSync(queuePath) || !fs.existsSync(decisionPath)) { fail('Queue or decision file is missing.'); process.exit(); }
let queue, decisions;
try { queue = parseCsv(fs.readFileSync(queuePath, 'utf8')); decisions = parseCsv(fs.readFileSync(decisionPath, 'utf8')); }
catch (error) { fail(error.message); process.exit(); }
const queueIds = new Set(queue.map(row => row.review_id));
const seen = new Set();
const errors = [];
for (const row of decisions) {
  const id = row.review_id;
  if (!queueIds.has(id)) errors.push(`Unknown review_id: ${id || '(blank)'}`);
  if (seen.has(id)) errors.push(`Duplicate decision row: ${id}`);
  seen.add(id);
  if (!row.decision) continue;
  if (!allowed.has(row.decision)) errors.push(`${id}: unsupported decision ${row.decision}`);
  if (!row.reviewer_name?.trim()) errors.push(`${id}: reviewer_name is required`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.decision_date || '') || Number.isNaN(Date.parse(`${row.decision_date}T00:00:00Z`))) errors.push(`${id}: decision_date must be YYYY-MM-DD`);
  if (!row.rationale?.trim()) errors.push(`${id}: rationale is required`);
  if (!row.evidence_reference?.trim()) errors.push(`${id}: evidence_reference is required`);
  if (row.decision === 'APPROVE_SOURCE_VALUE' && !row.approved_value?.trim()) errors.push(`${id}: approved_value is required for approval`);
  if (row.decision !== 'APPROVE_SOURCE_VALUE' && row.approved_value?.trim()) errors.push(`${id}: approved_value must be blank unless decision is APPROVE_SOURCE_VALUE`);
}
for (const id of queueIds) if (!seen.has(id)) errors.push(`Missing queue row: ${id}`);
const summary = { queueRows: queue.length, decisionRows: decisions.length, decidedRows: decisions.filter(row => row.decision).length, pendingRows: decisions.filter(row => !row.decision).length, errors: errors.length, valid: errors.length === 0, operationalPromotionPerformed: false };
const defaultDecisionPath = path.join(root, 'artifacts/source-data-audit/engineering-review-decisions-template.csv');
if (path.resolve(decisionPath) === path.resolve(defaultDecisionPath)) {
  const out = path.join(root, 'artifacts/source-data-audit/engineering-review-decision-validation.json');
  fs.writeFileSync(out, JSON.stringify({ ...summary, findings: errors }, null, 2) + '\n');
}
if (errors.length) { errors.slice(0, 100).forEach(item => console.error(`- ${item}`)); fail(`${errors.length} decision validation issue(s).`); }
else console.log(`PASS: ${summary.decisionRows} rows reconciled; ${summary.decidedRows} decisions recorded; ${summary.pendingRows} pending. No operational promotion performed.`);
