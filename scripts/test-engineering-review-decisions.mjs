import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseCsv, stringifyCsv } from './lib/csv.mjs';

const queuePath = 'artifacts/source-data-audit/engineering-review-queue.csv';
const templatePath = 'artifacts/source-data-audit/engineering-review-decisions-template.csv';
const audit = spawnSync(process.execPath, ['scripts/audit-source-staging.mjs'], { encoding: 'utf8' });
assert.equal(audit.status, 0, audit.stderr || audit.stdout);
const queue = parseCsv(fs.readFileSync(queuePath, 'utf8'));
const template = parseCsv(fs.readFileSync(templatePath, 'utf8'));
assert.equal(queue.length, 393);
assert.equal(template.length, queue.length);
assert.deepEqual(template.map(row => row.review_id), queue.map(row => row.review_id));
assert.ok(template.every(row => row.decision === '' && row.approved_value === ''));
const headers = Object.keys(template[0]);
const valid = { ...template[0], decision: 'APPROVE_SOURCE_VALUE', approved_value: 'TEST-MATERIAL', reviewer_name: 'Test Reviewer', decision_date: '2026-12-08', rationale: 'Controlled test only', evidence_reference: 'TEST-REF-001' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sleepee-review-'));
try {
  const validPath = path.join(tmp, 'valid.csv');
  fs.writeFileSync(validPath, stringifyCsv([valid, ...template.slice(1)], headers));
  const ok = spawnSync(process.execPath, ['scripts/validate-engineering-review-decisions.mjs', validPath], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
  const invalidPath = path.join(tmp, 'invalid.csv');
  const invalid = { ...valid, reviewer_name: '', rationale: '', evidence_reference: '', decision_date: 'yesterday' };
  fs.writeFileSync(invalidPath, stringifyCsv([invalid, ...template.slice(1)], headers));
  const bad = spawnSync(process.execPath, ['scripts/validate-engineering-review-decisions.mjs', invalidPath], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0, 'Incomplete approval must be rejected');
  const dupPath = path.join(tmp, 'duplicate.csv');
  fs.writeFileSync(dupPath, stringifyCsv([valid, valid, ...template.slice(1)], headers));
  const dup = spawnSync(process.execPath, ['scripts/validate-engineering-review-decisions.mjs', dupPath], { encoding: 'utf8' });
  assert.notEqual(dup.status, 0, 'Duplicate decisions must be rejected');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log('PASS: decision template preserves all source queue IDs; validator accepts complete decisions and rejects missing evidence, invalid dates and duplicate rows.');
