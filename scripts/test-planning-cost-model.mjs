import assert from 'node:assert/strict';
import { calculatePlanningCostModel } from '../src/utils/planningCostModel.js';
const model = calculatePlanningCostModel({
  material_cost_per_unit: '100', packaging_cost_per_unit: '10',
  machine_minutes_per_unit: '5', machine_cost_per_minute: '2',
  labor_minutes_per_unit: '4', labor_cost_per_minute: '3',
  scrap_percent: '5', overhead_percent: '10', currency_code: 'EGP',
  source_reference: 'Approved internal rate card v1'
});
assert.equal(model.material_scrap_cost_per_unit, 5);
assert.equal(model.machine_cost_per_unit, 10);
assert.equal(model.labor_cost_per_unit, 12);
assert.equal(model.direct_cost_per_unit, 137);
assert.equal(model.overhead_cost_per_unit, 13.7);
assert.equal(model.estimated_unit_cost, 150.7);
assert.equal(model.cost_scope, 'planning_estimate_only');
assert.equal(calculatePlanningCostModel({}), null);
assert.equal(calculatePlanningCostModel({ ...model, source_reference: '' }), null);
assert.equal(calculatePlanningCostModel({ ...model, scrap_percent: 101 }), null);
console.log('PASS: planning cost model calculation, missing-source guard and range guards');
