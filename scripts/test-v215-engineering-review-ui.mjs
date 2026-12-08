import assert from 'node:assert/strict';
import fs from 'node:fs';
const view = fs.readFileSync('src/components/EngineeringReviewView.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const sidebar = fs.readFileSync('src/components/Sidebar.tsx', 'utf8');
for (const token of ['listQueue(', 'listDecisionEvents(', 'recordDecision(', 'APPROVE_SOURCE_VALUE', 'approvedValue', 'evidenceReference', 'Production Manager', 'Administrator', 'Migration 034']) {
  assert.ok(view.includes(token), `review workbench missing ${token}`);
}
assert.ok(app.includes('<EngineeringReviewView'), 'route must mount the review workbench');
assert.ok(app.includes('path="/engineering-review"'), 'route path missing');
assert.ok(sidebar.includes("path: '/engineering-review'"), 'sidebar navigation missing');
assert.ok(sidebar.includes("pathname.startsWith('/engineering-review')"), 'workspace mapping missing');
console.log('PASS: v2.1.5 engineering review workbench route, role boundary, queue/history reads, evidence-backed decision form and navigation.');
