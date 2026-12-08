import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewMaterialProcurementTiming } from '../src/utils/materialProcurementTiming.js';
const requirements = [
 {id:'r1',material_id:'m1',source_component_code:'FOAM',need_by_date:'2026-12-12',net_requirement:20,expected_receipts:0,mapping_status:'mapped',base_uom:'kg'},
 {id:'r2',material_id:'m2',source_component_code:'FABRIC',need_by_date:'2026-12-06',net_requirement:10,expected_receipts:5,mapping_status:'mapped',base_uom:'m'},
 {id:'r3',material_id:null,source_component_code:'UNKNOWN',need_by_date:'2026-12-12',net_requirement:4,mapping_status:'unmapped_material'}
];
const materials=[{id:'m1',material_code:'FOAM',name_ar:'Foam',lead_time_days:7,base_uom:'kg'},{id:'m2',material_code:'FABRIC',name_ar:'Fabric',lead_time_days:5,base_uom:'m'}];
const result=reviewMaterialProcurementTiming(requirements,materials,'2026-12-07');
assert.equal(result.summary.requirementCount,3);
assert.equal(result.rows[0].status,'lead_time_risk');
assert.equal(result.rows[1].status,'past_due_shortage');
assert.ok(result.rows[1].flags.includes('expected_receipts_date_not_verified'));
assert.equal(result.rows[2].status,'mapping_blocked');
assert.equal(result.summary.totalNetShortage,34);
assert.equal(reviewMaterialProcurementTiming([],materials,'2026-12-07').summary.requirementCount,0);
assert.equal(reviewMaterialProcurementTiming([{id:'x',material_id:'m1',net_requirement:1,mapping_status:'mapped'}],materials,'2026-12-07').rows[0].status,'date_unknown');
assert.equal(reviewMaterialProcurementTiming([{id:'x',material_id:'m1',need_by_date:'2026-13-40',net_requirement:1,mapping_status:'mapped'}],materials,'2026-12-07').rows[0].status,'date_unknown');
const ui=readFileSync(new URL('../src/components/SupplyChainPlanningView.tsx',import.meta.url),'utf8');
assert.ok(ui.includes('reviewMaterialProcurementTiming') && ui.includes('r.flags.join'));
console.log('v1.14.4 material procurement timing: PASS');
