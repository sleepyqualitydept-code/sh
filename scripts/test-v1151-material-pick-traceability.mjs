import assert from 'node:assert/strict';
import { reviewMaterialPickTraceability } from '../src/utils/materialPickTraceability.js';
const reservations=[
 {material_id:'m1',warehouse_id:'w1',quantity_reserved:12,quantity_issued:2,quantity_released:1,status:'partially_issued',production_order_line_id:'l1'},
 {material_id:'m1',warehouse_id:'w1',quantity_reserved:5,quantity_issued:0,quantity_released:0,status:'reserved'},
 {material_id:'m2',warehouse_id:'w2',quantity_reserved:4,quantity_issued:0,quantity_released:0,status:'reserved'}
];
const transactions=[
 {material_id:'m1',warehouse_id:'w1',location_id:'loc1',lot_id:'lot1',quantity_delta:10,base_uom:'kg'},
 {material_id:'m1',warehouse_id:'w1',location_id:'loc1',lot_id:'lot1',quantity_delta:-2,base_uom:'kg'},
 {material_id:'m1',warehouse_id:'w1',location_id:null,lot_id:null,quantity_delta:6,base_uom:'kg'},
 {material_id:'m2',warehouse_id:'w2',location_id:null,lot_id:null,quantity_delta:8,base_uom:'pc'}
];
const result=reviewMaterialPickTraceability({reservations,transactions,warehouses:[{id:'w1',warehouse_code:'WH1'},{id:'w2',warehouse_code:'WH2'}],locations:[{id:'loc1',location_code:'A-01'}],lots:[{id:'lot1',lot_number:'LOT-1',quality_status:'accepted'}]});
assert.equal(result.rows.length,2);
const m1=result.rows.find(r=>r.materialId==='m1');
assert.equal(m1.reserved,14);
assert.equal(m1.bucketOnHand,14);
assert.equal(m1.fullyTraceableQuantity,8);
assert.equal(m1.status,'partially_traceable');
const m2=result.rows.find(r=>r.materialId==='m2');
assert.equal(m2.fullyTraceableQuantity,0);
assert.equal(m2.status,'traceability_missing');
assert.equal(result.summary.groupsMissingTraceability,1);
assert.ok(result.boundaries.includes('reservation_is_warehouse_level_not_location_or_lot_level'));
console.log('v1.15.1 material pick traceability: PASS');
