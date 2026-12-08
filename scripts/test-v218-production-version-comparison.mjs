import fs from 'node:fs';
import assert from 'node:assert/strict';
const file=fs.readFileSync('src/components/ManufacturingEngineeringView.tsx','utf8');
assert.match(file,/compareProductionVersionIds/,'comparison selectors must be state-backed');
assert.match(file,/Production Version comparison/,'comparison workbench heading must exist');
for (const token of ['product_bom_versions?.version_code','manufacturing_routing_versions?.version_code','product_design_versions?.design_code','production_line_type','effective_from','effective_to']) assert.ok(file.includes(token),`missing comparison field ${token}`);
assert.match(file,/does not replace component\/operation review or approve either version/,'comparison must state its non-approval limitation');
assert.match(file,/تمييز الاختلافات لا يعني أن أحد الإصدارين صحيح أو معتمد هندسيًا/,'Arabic non-approval limitation must be visible');
console.log('PASS: v2.1.8 read-only Production Version comparison UI and limitation guards.');
