import assert from 'node:assert/strict';
import { buildReservationPickOptions, getReservationOutstanding } from '../src/utils/inventoryPickPlanning.js';

const reservation = { material_id: 'm1', warehouse_id: 'w1', quantity_reserved: 100, quantity_issued: 20, quantity_released: 10 };
const transactions = [
  { material_id:'m1', warehouse_id:'w1', location_id:'l1', lot_id:'lot1', quantity_delta:60 },
  { material_id:'m1', warehouse_id:'w1', location_id:'l1', lot_id:'lot1', quantity_delta:-15 },
  { material_id:'m1', warehouse_id:'w1', location_id:'l2', lot_id:'lot2', quantity_delta:30 },
  { material_id:'m1', warehouse_id:'w1', location_id:'l3', lot_id:'lot3', quantity_delta:90 },
  { material_id:'m2', warehouse_id:'w1', location_id:'l1', lot_id:'lot1', quantity_delta:500 },
];
const locations = [ {id:'l1',location_code:'A-01',is_active:true}, {id:'l2',location_code:'B-01',is_active:true}, {id:'l3',location_code:'C-01',is_active:true} ];
const lots = [ {id:'lot1',lot_number:'L-001',quality_status:'accepted'}, {id:'lot2',lot_number:'L-002',quality_status:'quarantine'}, {id:'lot3',lot_number:'L-003',quality_status:'accepted'} ];
const options = buildReservationPickOptions({ reservation, transactions, locations, lots });
assert.equal(options.length, 2, 'only positive accepted-lot buckets should be suggested');
assert.equal(options[0].quantity, 90, 'largest eligible bucket should rank first');
assert.equal(options[1].quantity, 45, 'ledger deltas must net within each location/lot bucket');
assert.equal(options[1].location.location_code, 'A-01');
assert.equal(getReservationOutstanding(reservation), 70);
assert.deepEqual(buildReservationPickOptions({ reservation:null, transactions, locations, lots }), []);
console.log('PASS: inventory pick planning respects material/warehouse, net ledger balances, active locations and accepted lots.');
