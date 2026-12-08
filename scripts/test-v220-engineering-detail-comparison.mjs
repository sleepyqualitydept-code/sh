import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compareEngineeringRows } from '../src/utils/engineeringVersionComparison.js';
const bomLeft = [
  { sequence_no: 1, component_code: 'FOAM-A', component_name_ar: 'فوم', quantity: 2, unit_of_measure: 'pcs', length_cm: 100 },
  { sequence_no: 2, component_code: 'FAB-B', component_name_ar: 'قماش', quantity: 1, unit_of_measure: 'm' }
];
const bomRight = [
  { sequence_no: 1, component_code: 'FOAM-A', component_name_ar: 'فوم', quantity: 2.5, unit_of_measure: 'pcs', length_cm: 100 },
  { sequence_no: 3, component_code: 'ZIP-C', component_name_ar: 'سوستة', quantity: 1, unit_of_measure: 'pcs' }
];
const bomDiff = compareEngineeringRows(bomLeft, bomRight, 'bom');
assert.equal(bomDiff.length, 3);
assert.equal(bomDiff.find(x => x.left?.component_code === 'FOAM-A')?.status, 'changed');
assert.equal(bomDiff.find(x => x.left?.component_code === 'FAB-B')?.status, 'removed');
assert.equal(bomDiff.find(x => x.right?.component_code === 'ZIP-C')?.status, 'added');
assert.ok(bomDiff.find(x => x.left?.component_code === 'FOAM-A').changedFields.includes('quantity'));
const routingDiff = compareEngineeringRows(
  [{ step_sequence: 1, department_code: 'wire_chassis', operation_name_ar: 'تجهيز السلك', estimated_minutes: 10 }],
  [{ step_sequence: 1, department_code: 'wire_chassis', operation_name_ar: 'تجهيز السلك', estimated_minutes: 12 }],
  'routing'
);
assert.equal(routingDiff[0].status, 'changed');
assert.deepEqual(routingDiff[0].changedFields, ['estimated_minutes']);
const view = fs.readFileSync('src/components/ManufacturingEngineeringView.tsx', 'utf8');
assert.match(view, /Engineering revision detail comparison/);
assert.match(view, /مقارنة تفصيلية بين الإصدارات الهندسية/);
assert.match(view, /runEngineeringComparison/);
assert.match(view, /لا يتم استنتاج قيم مفقودة أو اعتماد أي إصدار/);
console.log('PASS: v2.2.0 read-only BOM/Routing detail comparison; changed/added/removed detection and source-value preservation.');
