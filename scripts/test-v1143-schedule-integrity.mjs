import assert from 'node:assert/strict';
import { reviewProductionSchedule } from '../src/utils/productionScheduleIntegrity.js';
const slots = [
 {id:'a',machine_id:'m1',scheduled_start:'2026-12-08T08:00:00Z',scheduled_end:'2026-12-08T10:00:00Z',scheduled_quantity:60,status:'scheduled',plan_line_id:'l1',production_plan_lines:{line_no:1,planned_quantity:100,production_plans:{plan_number:'P1'}},factory_machines:{machine_code:'M-01',department_code:'UPH'}},
 {id:'b',machine_id:'m1',scheduled_start:'2026-12-08T09:30:00Z',scheduled_end:'2026-12-08T11:00:00Z',scheduled_quantity:50,status:'released',plan_line_id:'l1',production_plan_lines:{line_no:1,planned_quantity:100,production_plans:{plan_number:'P1'}},factory_machines:{machine_code:'M-01',department_code:'UPH'}},
 {id:'c',machine_id:'m2',scheduled_start:'2026-12-08T08:00:00Z',scheduled_end:'2026-12-08T09:00:00Z',scheduled_quantity:5,status:'scheduled',plan_line_id:'l2',production_plan_lines:{line_no:2,planned_quantity:4,production_plans:{plan_number:'P2'}},factory_machines:{machine_code:'M-02',department_code:'PKG'}}
];
const result = reviewProductionSchedule(slots);
assert.equal(result.summary.slotCount,3);
assert.equal(result.summary.machineCount,2);
assert.equal(result.conflicts.length,1);
assert.equal(result.conflicts[0].overlapMinutes,30);
assert.equal(result.issues.filter(x=>x.code==='scheduled_quantity_exceeds_plan').length,2);
assert.equal(result.machineSummary.find(x=>x.machineId==='m1').conflictCount,1);
assert.equal(reviewProductionSchedule([]).summary.conflictCount,0);
console.log('v1.14.3 schedule integrity: PASS');
