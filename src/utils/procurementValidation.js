const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
const nonNegative = (value) => Number.isFinite(Number(value)) && Number(value) >= 0;
const closeEnough = (a, b) => Math.abs(Number(a) - Number(b)) <= Math.max(1e-8, Math.abs(Number(b)) * 1e-8);
export function validatePurchaseOrderInput({ requisitionId, supplierId, quoteId, number, currency }) {
  if (![requisitionId, supplierId, quoteId].every((v) => UUID.test(String(v || '')))) throw new Error('Valid requisition, supplier and quotation IDs are required.');
  if (!String(number || '').trim() || String(number).trim().length > 60) throw new Error('Purchase order number is required and must not exceed 60 characters.');
  if (!/^[A-Z]{3}$/.test(String(currency || '').toUpperCase())) throw new Error('Currency must be a three-letter ISO-style code.');
}
export function validateGoodsReceiptInput({ poId, warehouseId, number, lines }) {
  if (![poId, warehouseId].every((v) => UUID.test(String(v || '')))) throw new Error('Valid purchase order and warehouse IDs are required.');
  if (!String(number || '').trim() || String(number).trim().length > 60) throw new Error('Receipt number is required and must not exceed 60 characters.');
  if (!Array.isArray(lines) || lines.length === 0) throw new Error('At least one receipt line is required.');
  const seen = new Set();
  for (const line of lines) {
    const lineId = String(line.purchase_order_line_id || '');
    if (!UUID.test(lineId) || seen.has(lineId)) throw new Error('Receipt lines must contain unique valid purchase-order line IDs.');
    if (!positive(line.received_quantity)) throw new Error('Received quantities must be positive finite numbers.');
    if (line.remaining_quantity !== undefined && (!nonNegative(line.remaining_quantity) || Number(line.received_quantity) - Number(line.remaining_quantity) > 1e-8)) throw new Error('Receipt quantity cannot exceed the remaining open purchase-order quantity.');
    seen.add(lineId);
  }
}
export function validateReceiptInspection(receiptId, inspections) {
  if (!UUID.test(String(receiptId || ''))) throw new Error('A valid goods-receipt ID is required.');
  if (!Array.isArray(inspections) || inspections.length === 0) throw new Error('At least one inspection result is required.');
  const seen = new Set();
  for (const row of inspections) {
    const lineId = String(row.line_id || '');
    if (!UUID.test(lineId) || seen.has(lineId)) throw new Error('Inspection rows must contain unique valid receipt-line IDs.');
    if (!nonNegative(row.accepted_quantity) || !nonNegative(row.rejected_quantity)) throw new Error('Accepted and rejected quantities must be non-negative finite numbers.');
    const inspected = Number(row.accepted_quantity) + Number(row.rejected_quantity);
    if (inspected <= 0) throw new Error('Inspection quantity must be greater than zero.');
    if (row.received_quantity !== undefined && (!positive(row.received_quantity) || inspected - Number(row.received_quantity) > 1e-8)) throw new Error('Accepted plus rejected quantity cannot exceed the received quantity.');
    if (row.received_quantity !== undefined && !closeEnough(inspected, row.received_quantity)) throw new Error('Every received unit must be classified as accepted or rejected before inspection can be completed.');
    if (String(row.quality_notes || '').length > 1000) throw new Error('Quality notes must not exceed 1000 characters.');
    seen.add(lineId);
  }
}
