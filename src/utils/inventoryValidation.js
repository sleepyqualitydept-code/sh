const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const finitePositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
const finiteNonNegative = (value) => Number.isFinite(Number(value)) && Number(value) >= 0;
const validId = (value) => UUID.test(String(value || ''));
const validReason = (value) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 500;

export function validateInventoryReservation(payload) {
  if (!validId(payload.material_id) || !validId(payload.warehouse_id)) throw new Error('A valid material and warehouse are required.');
  if (!finitePositive(payload.quantity)) throw new Error('Reservation quantity must be a positive finite number.');
  if (!validId(payload.plan_line_id) && !validId(payload.production_order_id)) throw new Error('A valid production plan line or production order is required.');
  if (payload.plan_line_id != null && !validId(payload.plan_line_id)) throw new Error('Plan line ID is invalid.');
  if (payload.production_order_id != null && !validId(payload.production_order_id)) throw new Error('Production order ID is invalid.');
  if (!validReason(payload.reason)) throw new Error('A reason of 1–500 characters is required.');
}

export function validateReservedIssue(payload) {
  if (!validId(payload.reservation_id)) throw new Error('A valid inventory reservation ID is required.');
  if (!finitePositive(payload.quantity)) throw new Error('Issue quantity must be a positive finite number.');
  if (payload.location_id != null && !validId(payload.location_id)) throw new Error('Inventory location ID is invalid.');
  if (payload.lot_id != null && !validId(payload.lot_id)) throw new Error('Inventory lot ID is invalid.');
  if (!validReason(payload.reason)) throw new Error('A reason of 1–500 characters is required.');
}

export function validateInventoryTransfer(payload) {
  const requiredIds = [payload.material_id, payload.source_warehouse_id, payload.destination_warehouse_id, payload.source_location_id, payload.destination_location_id];
  if (!requiredIds.every(validId)) throw new Error('Valid material, warehouse and source/destination location IDs are required.');
  if (!finitePositive(payload.quantity)) throw new Error('Transfer quantity must be a positive finite number.');
  if (payload.lot_id != null && !validId(payload.lot_id)) throw new Error('Inventory lot ID is invalid.');
  if (payload.source_warehouse_id === payload.destination_warehouse_id && payload.source_location_id === payload.destination_location_id) throw new Error('Source and destination inventory buckets must be different.');
  if (!validReason(payload.reason)) throw new Error('A reason of 1–500 characters is required.');
  if (payload.reference != null && String(payload.reference).length > 100) throw new Error('Transfer reference must not exceed 100 characters.');
}

export function validateInventoryCount(payload, { bucket = false } = {}) {
  if (!validId(payload.material_id) || !validId(payload.warehouse_id)) throw new Error('A valid material and warehouse are required.');
  if (!finiteNonNegative(payload.counted_quantity)) throw new Error('Counted quantity must be a non-negative finite number.');
  if (bucket && payload.location_id != null && !validId(payload.location_id)) throw new Error('Inventory location ID is invalid.');
  if (bucket && payload.lot_id != null && !validId(payload.lot_id)) throw new Error('Inventory lot ID is invalid.');
  if (!validReason(payload.reason)) throw new Error('A reason of 1–500 characters is required.');
}

export function validateReservationRelease(id, quantity, reason) {
  if (!validId(id)) throw new Error('A valid inventory reservation ID is required.');
  if (!finitePositive(quantity)) throw new Error('Release quantity must be a positive finite number.');
  if (!validReason(reason)) throw new Error('A reason of 1–500 characters is required.');
}
