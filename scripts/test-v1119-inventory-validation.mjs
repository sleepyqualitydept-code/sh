import assert from 'node:assert/strict';
import { validateInventoryCount, validateInventoryReservation, validateInventoryTransfer, validateReservedIssue, validateReservationRelease } from '../src/utils/inventoryValidation.js';
const ids = {
  material: '11111111-1111-4111-8111-111111111111', warehouse: '22222222-2222-4222-8222-222222222222',
  warehouse2: '33333333-3333-4333-8333-333333333333', plan: '44444444-4444-4444-8444-444444444444',
  order: '55555555-5555-4555-8555-555555555555', reservation: '66666666-6666-4666-8666-666666666666',
  location: '77777777-7777-4777-8777-777777777777', location2: '88888888-8888-4888-8888-888888888888', lot: '99999999-9999-4999-8999-999999999999'
};
assert.doesNotThrow(() => validateInventoryReservation({ material_id:ids.material, warehouse_id:ids.warehouse, quantity:10, plan_line_id:ids.plan, reason:'Production reservation' }));
assert.throws(() => validateInventoryReservation({ material_id:ids.material, warehouse_id:ids.warehouse, quantity:0, plan_line_id:ids.plan, reason:'x' }));
assert.throws(() => validateInventoryReservation({ material_id:ids.material, warehouse_id:ids.warehouse, quantity:1, reason:'x' }));
assert.throws(() => validateInventoryReservation({ material_id:ids.material, warehouse_id:ids.warehouse, quantity:1, plan_line_id:ids.plan, production_order_id:'bad', reason:'x' }));
assert.doesNotThrow(() => validateReservedIssue({ reservation_id:ids.reservation, quantity:2, location_id:ids.location, lot_id:ids.lot, reason:'Issue to line' }));
assert.throws(() => validateReservedIssue({ reservation_id:ids.reservation, quantity:Infinity, reason:'x' }));
assert.doesNotThrow(() => validateInventoryTransfer({ material_id:ids.material, source_warehouse_id:ids.warehouse, destination_warehouse_id:ids.warehouse, source_location_id:ids.location, destination_location_id:ids.location2, quantity:1, reason:'Relocation' }));
assert.throws(() => validateInventoryTransfer({ material_id:ids.material, source_warehouse_id:ids.warehouse, destination_warehouse_id:ids.warehouse, source_location_id:ids.location, destination_location_id:ids.location, quantity:1, reason:'Relocation' }));
assert.throws(() => validateInventoryTransfer({ material_id:ids.material, source_warehouse_id:ids.warehouse, destination_warehouse_id:ids.warehouse2, source_location_id:ids.location, destination_location_id:ids.location2, quantity:-1, reason:'Relocation' }));
assert.doesNotThrow(() => validateInventoryCount({ material_id:ids.material, warehouse_id:ids.warehouse, counted_quantity:0, reason:'Zero balance verified' }));
assert.throws(() => validateInventoryCount({ material_id:ids.material, warehouse_id:ids.warehouse, counted_quantity:-1, reason:'Count' }));
assert.throws(() => validateInventoryCount({ material_id:ids.material, warehouse_id:ids.warehouse, counted_quantity:1, reason:' ' }));
assert.doesNotThrow(() => validateInventoryCount({ material_id:ids.material, warehouse_id:ids.warehouse, location_id:ids.location, lot_id:ids.lot, counted_quantity:5, reason:'Bucket count' }, { bucket:true }));
assert.throws(() => validateInventoryCount({ material_id:ids.material, warehouse_id:ids.warehouse, location_id:'bad', counted_quantity:5, reason:'Bucket count' }, { bucket:true }));
assert.doesNotThrow(() => validateReservationRelease(ids.reservation, 1, 'Release unused quantity'));
assert.throws(() => validateReservationRelease(ids.reservation, 0, 'Release'));
assert.throws(() => validateReservationRelease(ids.reservation, 1, 'x'.repeat(501)));
console.log('PASS: inventory reservation, issue, transfer, count and release input guards (16 scenarios).');
