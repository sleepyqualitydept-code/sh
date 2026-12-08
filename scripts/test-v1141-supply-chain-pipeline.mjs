import assert from 'node:assert/strict';
import { summarizeSupplyChainPipeline } from '../src/utils/supplyChainPipeline.js';
const sample = {
  requisitions: [
    { id: 'r1', requisition_number: 'PR-1', status: 'submitted' },
    { id: 'r2', requisition_number: 'PR-2', status: 'approved' }
  ],
  purchaseOrders: [
    { id: 'p1', purchase_order_number: 'PO-1', status: 'partially_received', expected_delivery_date: '2026-12-01', purchase_order_lines: [{ ordered_quantity: 100, received_quantity: 40, rejected_quantity: 10 }] },
    { id: 'p2', purchase_order_number: 'PO-2', status: 'draft', expected_delivery_date: '2026-12-01', purchase_order_lines: [{ ordered_quantity: 20, received_quantity: 0, rejected_quantity: 0 }] }
  ],
  receipts: [
    { id: 'g1', receipt_number: 'GRN-1', status: 'draft' },
    { id: 'g2', receipt_number: 'GRN-2', status: 'under_inspection' },
    { id: 'g3', receipt_number: 'GRN-3', status: 'posted' },
    { id: 'g4', receipt_number: 'GRN-4', status: 'rejected' }
  ]
};
const result = summarizeSupplyChainPipeline(sample, '2026-12-07');
assert.equal(result.pendingApproval, 1);
assert.equal(result.approvedRequisitions, 1);
assert.equal(result.openPurchaseOrders, 1);
assert.equal(result.overduePurchaseOrders, 1);
assert.equal(result.outstandingQuantity, 50);
assert.equal(result.awaitingInspection, 1);
assert.equal(result.awaitingPosting, 1);
assert.equal(result.postedReceipts, 1);
assert.equal(result.rejectedReceipts, 1);
assert.equal(result.actions.length, 4);
assert.equal(summarizeSupplyChainPipeline({}, '2026-12-07').actions.length, 0);
console.log('PASS v1.14.1 supply-chain pipeline summary, overdue logic, outstanding quantities and action queue');
