const asArray = (value) => Array.isArray(value) ? value : [];
const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

/** Read-only procurement pipeline summary. It never changes workflow or stock state. */
export function summarizeSupplyChainPipeline(workbench, today = new Date().toISOString().slice(0, 10)) {
  const requisitions = asArray(workbench?.requisitions);
  const purchaseOrders = asArray(workbench?.purchaseOrders);
  const receipts = asArray(workbench?.receipts);
  const pendingApproval = requisitions.filter((row) => ['submitted', 'under_review'].includes(row.status));
  const approvedRequisitions = requisitions.filter((row) => ['approved', 'partially_ordered'].includes(row.status));
  const openOrders = purchaseOrders.filter((row) => ['approved', 'sent', 'partially_received'].includes(row.status));
  const overdueOrders = openOrders.filter((row) => row.expected_delivery_date && row.expected_delivery_date < today);
  const outstandingQuantity = openOrders.reduce((sum, order) => sum + asArray(order.purchase_order_lines).reduce((lineSum, line) => {
    return lineSum + Math.max(0, num(line.ordered_quantity) - num(line.received_quantity) - num(line.rejected_quantity));
  }, 0), 0);
  const inspectionQueue = receipts.filter((row) => row.status === 'draft');
  const readyToPost = receipts.filter((row) => row.status === 'under_inspection');
  const postedReceipts = receipts.filter((row) => row.status === 'posted');
  const rejectedReceipts = receipts.filter((row) => ['rejected', 'cancelled'].includes(row.status));
  const actions = [
    ...pendingApproval.map((row) => ({ id: row.id, code: row.requisition_number, stage: 'PR_APPROVAL', severity: 'warning', date: row.required_by || null })),
    ...overdueOrders.map((row) => ({ id: row.id, code: row.purchase_order_number, stage: 'PO_OVERDUE', severity: 'critical', date: row.expected_delivery_date })),
    ...inspectionQueue.map((row) => ({ id: row.id, code: row.receipt_number, stage: 'GRN_INSPECTION', severity: 'warning', date: row.received_at || null })),
    ...readyToPost.map((row) => ({ id: row.id, code: row.receipt_number, stage: 'GRN_POSTING', severity: 'info', date: row.received_at || null }))
  ];
  return {
    requisitions: requisitions.length,
    pendingApproval: pendingApproval.length,
    approvedRequisitions: approvedRequisitions.length,
    openPurchaseOrders: openOrders.length,
    overduePurchaseOrders: overdueOrders.length,
    outstandingQuantity,
    receipts: receipts.length,
    awaitingInspection: inspectionQueue.length,
    awaitingPosting: readyToPost.length,
    postedReceipts: postedReceipts.length,
    rejectedReceipts: rejectedReceipts.length,
    actions
  };
}
