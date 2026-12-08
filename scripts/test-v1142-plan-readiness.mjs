import assert from 'node:assert/strict';
import { assessPlanReleaseReadiness } from '../src/utils/planReleaseReadiness.js';

const plan = { id: 'plan-1', status: 'approved' };
const lines = [
  { id: 'line-1', line_no: 1, planned_quantity: 20, status: 'approved', production_versions: { status: 'approved', routing_version_id: 'route-1' }, models: { name_ar: 'موديل أ' } },
  { id: 'line-2', line_no: 2, planned_quantity: 5, status: 'approved', production_versions: { status: 'draft', routing_version_id: 'route-2' }, models: { name_ar: 'موديل ب' } }
];
const routingSteps = [{ id: 'step-1', routing_version_id: 'route-1' }];
const requirements = [
  { id: 'req-1', material_id: 'mat-1', source_component_code: 'RM-1', net_requirement: 12, base_uom: 'kg', mapping_status: 'mapped' },
  { id: 'req-2', material_id: null, source_component_code: 'UNKNOWN', net_requirement: 4, mapping_status: 'unmapped_material' }
];
const inventory = [
  { material_id: 'mat-1', warehouse_id: 'wh-1', warehouse_code: 'WH-A', available_quantity: 5 },
  { material_id: 'mat-1', warehouse_id: 'wh-2', warehouse_code: 'WH-B', available_quantity: 4 },
  { material_id: 'mat-1', warehouse_id: 'wh-3', warehouse_code: 'WH-C', available_quantity: -2 }
];
const result = assessPlanReleaseReadiness({ plan, lines, requirements, inventory, routingSteps });
assert.equal(result.status, 'blocked');
assert.equal(result.summary.lineBlockerCount, 1);
assert.equal(result.summary.unmappedCount, 1);
assert.equal(result.summary.networkShortageCount, 1);
assert.equal(result.materialResults[0].networkAvailable, 9);
assert.equal(result.materialResults[0].networkGap, 3);
assert.equal(result.materialResults[0].sources.length, 2);
assert.equal(result.lineResults[0].routingStepCount, 1);
assert.ok(result.lineResults[1].blockers.includes('approved_production_version_missing'));
const noMrp = assessPlanReleaseReadiness({ plan, lines: [lines[0]], routingSteps });
assert.equal(noMrp.status, 'conditional');
assert.equal(noMrp.mrpEvaluated, false);
const draftPlan = assessPlanReleaseReadiness({ plan: { ...plan, status: 'draft' }, lines: [lines[0]], routingSteps });
assert.equal(draftPlan.status, 'blocked');
assert.ok(draftPlan.blockers.some((item) => item.code === 'plan_not_released'));
console.log('PASS v1.14.2 plan readiness, engineering/routing blockers, unmapped BOM components and cross-warehouse stock gap');
