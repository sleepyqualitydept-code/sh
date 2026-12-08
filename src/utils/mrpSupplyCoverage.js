const n = (v) => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0;
const activeStatus = (s) => !['cancelled','rejected'].includes(String(s || '').toLowerCase());

/** Trace MRP requirement -> PR line -> PO line -> posted GRN. Read-only snapshot. */
export function reviewMrpSupplyCoverage(requirements = [], requisitionLines = [], purchaseOrderLines = [], receiptLines = []) {
  const reqById = new Map((requirements || []).map((r) => [r.id, r]));
  const prById = new Map((requisitionLines || []).map((r) => [r.id, r]));
  const poByPr = new Map();
  for (const po of purchaseOrderLines || []) {
    if (!activeStatus(po.purchase_orders?.status)) continue;
    const key = po.requisition_line_id;
    if (!key) continue;
    if (!poByPr.has(key)) poByPr.set(key, []);
    poByPr.get(key).push(po);
  }
  const postedGrnByPo = new Map();
  for (const grn of receiptLines || []) {
    if (grn.goods_receipts?.status !== 'posted') continue;
    const key = grn.purchase_order_line_id;
    if (!postedGrnByPo.has(key)) postedGrnByPo.set(key, []);
    postedGrnByPo.get(key).push(grn);
  }
  return (requirements || []).map((r) => {
    const prs = (requisitionLines || []).filter((line) => line.mrp_requirement_id === r.id || line.id === r.linked_requisition_line_id);
    const poLines = prs.flatMap((pr) => poByPr.get(pr.id) || []);
    const requested = prs.filter((pr) => activeStatus(pr.purchase_requisitions?.status)).reduce((s, pr) => s + n(pr.requested_quantity), 0);
    const ordered = poLines.reduce((s, po) => s + n(po.ordered_quantity), 0);
    // PO line received/rejected counters are advanced only by the posted-GRN RPC.
    // GRN rows are used for trace evidence, never added again to these counters.
    const acceptedPosted = poLines.reduce((s, po) => s + n(po.received_quantity), 0);
    const rejectedPosted = poLines.reduce((s, po) => s + n(po.rejected_quantity), 0);
    const openOrdered = Math.max(0, ordered - acceptedPosted - rejectedPosted);
    const linkedPostedReceipts = poLines.flatMap((po) => postedGrnByPo.get(po.id) || []);
    const grnAcceptedEvidence = linkedPostedReceipts.reduce((s, line) => s + n(line.accepted_quantity), 0);
    const grnRejectedEvidence = linkedPostedReceipts.reduce((s, line) => s + n(line.rejected_quantity), 0);
    const shortage = n(r.net_requirement);
    return {
      requirementId: r.id,
      requestedQuantity: requested,
      orderedQuantity: ordered,
      acceptedPostedQuantity: acceptedPosted,
      rejectedPostedQuantity: rejectedPosted,
      openOrderedQuantity: openOrdered,
      unrequestedShortage: Math.max(0, shortage - requested),
      notYetOrderedQuantity: Math.max(0, requested - ordered),
      shortageAfterOpenSupply: Math.max(0, shortage - acceptedPosted - openOrdered),
      requisitionLineCount: prs.length,
      purchaseOrderLineCount: poLines.length,
      postedReceiptLineCount: linkedPostedReceipts.length,
      grnAcceptedEvidence,
      grnRejectedEvidence,
      reconciliationWarning: Math.abs(grnAcceptedEvidence - acceptedPosted) > 0.00001 || Math.abs(grnRejectedEvidence - rejectedPosted) > 0.00001
    };
  });
}
