const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const active = new Set(['reserved', 'partially_issued']);

/** Read-only warehouse sourcing view. Inventory position already nets all active reservations. */
export function reviewWarehouseReservations({ inventory = [], reservations = [], planLines = [], selectedPlanId = null } = {}) {
  const selectedLineIds = new Set((planLines || []).filter((line) => line.plan_id === selectedPlanId).map((line) => line.id));
  const selectedReservations = (reservations || []).filter((row) => active.has(String(row.status || '').toLowerCase()) &&
    (row.plan_line_id && selectedLineIds.has(row.plan_line_id)));
  const reservedByBucket = new Map();
  for (const row of selectedReservations) {
    const key = `${row.material_id}::${row.warehouse_id}`;
    const remaining = Math.max(0, num(row.quantity_reserved) - num(row.quantity_issued) - num(row.quantity_released));
    const current = reservedByBucket.get(key) || { quantity: 0, count: 0, planLineIds: new Set() };
    current.quantity += remaining; current.count += 1;
    if (row.plan_line_id) current.planLineIds.add(row.plan_line_id);
    reservedByBucket.set(key, current);
  }
  const positions = (inventory || []).map((row) => {
    const key = `${row.material_id}::${row.warehouse_id}`;
    const linked = reservedByBucket.get(key) || { quantity: 0, count: 0, planLineIds: new Set() };
    return {
      materialId: row.material_id, materialCode: row.material_code, materialName: row.material_name_ar,
      warehouseId: row.warehouse_id, warehouseCode: row.warehouse_code || row.warehouse_name,
      onHand: Math.max(0, num(row.on_hand_quantity)), reservedAll: Math.max(0, num(row.reserved_quantity)),
      freeAvailable: Math.max(0, num(row.available_quantity)), selectedPlanReserved: linked.quantity,
      selectedPlanReservationCount: linked.count, selectedPlanLineCount: linked.planLineIds.size,
      baseUom: row.base_uom
    };
  });
  return {
    positions,
    summary: {
      warehouseCount: new Set(positions.map((row) => row.warehouseId)).size,
      materialWarehouseBuckets: positions.length,
      freeAvailableTotal: positions.reduce((sum, row) => sum + row.freeAvailable, 0),
      selectedPlanReservedTotal: positions.reduce((sum, row) => sum + row.selectedPlanReserved, 0),
      selectedPlanReservationCount: positions.reduce((sum, row) => sum + row.selectedPlanReservationCount, 0),
      selectedPlanId
    },
    boundaries: ['inventory_view_already_deducts_all_active_reservations', 'reservation_to_plan_link_required_for_exact_plan_attribution', 'no_lot_location_allocation_inferred']
  };
}
