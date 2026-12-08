import assert from 'node:assert/strict';
import { reviewMrpProcurement } from '../src/utils/mrpProcurementReview.js';
const material = { id: 'mat-1', base_uom: 'kg', minimum_order_qty: 12, purchase_pack_qty: 5, lead_time_days: 9 };
const result = reviewMrpProcurement([
  { id: 'r1', material_id: 'mat-1', mapping_status: 'mapped', base_uom: 'kg', net_requirement: 11, need_by_date: '2026-12-20' },
  { id: 'r2', material_id: 'mat-1', mapping_status: 'mapped', base_uom: 'kg', net_requirement: 2, need_by_date: '2026-12-09' },
  { id: 'r3', material_id: null, mapping_status: 'unmapped_material', base_uom: 'm', net_requirement: 8, need_by_date: '2026-12-30' },
  { id: 'r4', material_id: 'mat-1', mapping_status: 'mapped', base_uom: 'piece', net_requirement: 6, need_by_date: '2026-12-30' }
], [material], '2026-12-07');
assert.equal(result[0].advisoryPurchaseQuantity, 15, 'MOQ then pack multiple should be applied');
assert.equal(result[0].actionable, true);
assert.ok(result[1].flags.includes('lead_time_risk'));
assert.ok(result[2].flags.includes('unmapped_material'));
assert.equal(result[2].actionable, false);
assert.ok(result[3].flags.includes('uom_conflict'));
assert.equal(result[3].advisoryPurchaseQuantity, 15);
assert.equal(reviewMrpProcurement([], []).length, 0);
console.log('PASS: MRP advisory purchase sizing, MOQ/pack rounding, lead-time risk, mapping and UOM conflict guards.');
