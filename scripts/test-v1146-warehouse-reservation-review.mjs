import assert from 'node:assert/strict';
import { reviewWarehouseReservations } from '../src/utils/warehouseReservationReview.js';
const inventory = [
 {material_id:'m1',warehouse_id:'w1',material_code:'RM-1',on_hand_quantity:100,reserved_quantity:30,available_quantity:70},
 {material_id:'m1',warehouse_id:'w2',material_code:'RM-1',on_hand_quantity:20,reserved_quantity:5,available_quantity:15}
];
const reservations = [
 {id:'r1',material_id:'m1',warehouse_id:'w1',plan_line_id:'l1',quantity_reserved:20,quantity_issued:5,quantity_released:0,status:'partially_issued'},
 {id:'r2',material_id:'m1',warehouse_id:'w1',plan_line_id:'l2',quantity_reserved:10,quantity_issued:0,quantity_released:0,status:'reserved'},
 {id:'r3',material_id:'m1',warehouse_id:'w2',plan_line_id:'other',quantity_reserved:5,quantity_issued:0,quantity_released:0,status:'reserved'},
 {id:'r4',material_id:'m1',warehouse_id:'w1',plan_line_id:'l1',quantity_reserved:99,quantity_issued:0,quantity_released:0,status:'released'}
];
const result = reviewWarehouseReservations({inventory,reservations,planLines:[{id:'l1',plan_id:'p1'},{id:'l2',plan_id:'p2'}],selectedPlanId:'p1'});
assert.equal(result.positions.length,2);
assert.equal(result.positions[0].freeAvailable,70); // view already nets all active reservations
assert.equal(result.positions[0].selectedPlanReserved,15);
assert.equal(result.positions[0].selectedPlanReservationCount,1);
assert.equal(result.summary.selectedPlanReservedTotal,15);
assert.equal(result.summary.warehouseCount,2);
assert.ok(result.boundaries.includes('no_lot_location_allocation_inferred'));
console.log('v1.14.6 warehouse reservation review: PASS');
