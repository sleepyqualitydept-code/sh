const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const active = new Set(['reserved', 'partially_issued']);

/** Read-only stock-bucket trace. Reservations are warehouse-level, never allocated to a location or lot here. */
export function reviewMaterialPickTraceability({ reservations = [], transactions = [], warehouses = [], locations = [], lots = [] } = {}) {
  const buckets = new Map();
  for (const tx of transactions || []) {
    const key = [tx.material_id, tx.warehouse_id, tx.location_id || 'NO_LOCATION', tx.lot_id || 'NO_LOT'].join(':');
    const row = buckets.get(key) || { materialId: tx.material_id, warehouseId: tx.warehouse_id, locationId: tx.location_id || null, lotId: tx.lot_id || null, onHand: 0, baseUom: tx.base_uom || '', transactionCount: 0 };
    row.onHand += num(tx.quantity_delta); row.transactionCount += 1; buckets.set(key, row);
  }
  const warehouseById = new Map((warehouses || []).map((w) => [w.id, w]));
  const locationById = new Map((locations || []).map((l) => [l.id, l]));
  const lotById = new Map((lots || []).map((l) => [l.id, l]));
  const activeReservations = (reservations || []).filter((r) => active.has(String(r.status || '').toLowerCase()));
  const grouped = new Map();
  for (const r of activeReservations) {
    const key = `${r.material_id}:${r.warehouse_id}`;
    const g = grouped.get(key) || { materialId: r.material_id, warehouseId: r.warehouse_id, reserved: 0, reservationCount: 0, orderLineCount: 0 };
    g.reserved += Math.max(0, num(r.quantity_reserved) - num(r.quantity_issued) - num(r.quantity_released));
    g.reservationCount += 1; if (r.production_order_line_id) g.orderLineCount += 1; grouped.set(key, g);
  }
  const rows = [...grouped.values()].map((g) => {
    const stockBuckets = [...buckets.values()].filter((b) => b.materialId === g.materialId && b.warehouseId === g.warehouseId && b.onHand > 0).map((b) => ({ ...b, warehouse: warehouseById.get(b.warehouseId)?.warehouse_code || '', location: b.locationId ? locationById.get(b.locationId)?.location_code || 'UNKNOWN_LOCATION' : 'UNASSIGNED_LOCATION', lot: b.lotId ? lotById.get(b.lotId)?.lot_number || 'UNKNOWN_LOT' : 'UNASSIGNED_LOT', lotQuality: b.lotId ? lotById.get(b.lotId)?.quality_status || 'unknown' : 'not_tracked' }));
    const bucketOnHand = stockBuckets.reduce((s, b) => s + b.onHand, 0);
    const trackedBuckets = stockBuckets.filter((b) => b.locationId && b.lotId && b.lotQuality === 'accepted');
    const fullyTraceableQuantity = trackedBuckets.reduce((s, b) => s + b.onHand, 0);
    return { ...g, warehouseCode: warehouseById.get(g.warehouseId)?.warehouse_code || 'UNKNOWN_WAREHOUSE', bucketOnHand, fullyTraceableQuantity, untraceablePositiveQuantity: Math.max(0, bucketOnHand - fullyTraceableQuantity), buckets: stockBuckets, status: !stockBuckets.length ? 'no_positive_bucket_stock' : fullyTraceableQuantity <= 0 ? 'traceability_missing' : fullyTraceableQuantity < g.reserved ? 'partially_traceable' : 'traceable_stock_exists' };
  }).sort((a,b) => a.status.localeCompare(b.status) || a.warehouseCode.localeCompare(b.warehouseCode));
  return { rows, summary: { reservationWarehouseGroups: rows.length, reservedQuantity: rows.reduce((s,r)=>s+r.reserved,0), positiveBucketQuantity: rows.reduce((s,r)=>s+r.bucketOnHand,0), fullyTraceableQuantity: rows.reduce((s,r)=>s+r.fullyTraceableQuantity,0), groupsMissingTraceability: rows.filter((r)=>r.status==='traceability_missing'||r.status==='no_positive_bucket_stock').length, groupsPartiallyTraceable: rows.filter((r)=>r.status==='partially_traceable').length }, boundaries: ['read_only_no_pick_ticket_or_inventory_issue_created','reservation_is_warehouse_level_not_location_or_lot_level','bucket_quantities_are_ledger_net_by_material_warehouse_location_lot','accepted_lot_and_nonnull_location_are_required_for_traceability_flag','positive_bucket_quantity_is_not_pickable_quantity_until_reservation_is_bound_to_bucket','no_fifo_fefo_or_quality_policy_is_assumed'] };
}
