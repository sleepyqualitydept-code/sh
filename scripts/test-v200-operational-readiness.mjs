import assert from 'node:assert/strict';
import { assessFactoryOperationalReadiness } from '../src/utils/factoryOperationalReadiness.js';

const empty = assessFactoryOperationalReadiness();
assert.equal(empty.overall, 'blocked');
assert.equal(empty.bundles.length, 5);
assert.ok(empty.totals.blocked > 0);

const sample = assessFactoryOperationalReadiness({
  plans: [{ id: 'p1', status: 'approved' }], planLines: [{ id: 'pl1' }], mrpRuns: [{ id: 'm1' }],
  requirements: [{ id: 'r1', mapping_status: 'mapped' }], supplyTraceAvailable: true,
  machines: [{ id: 'mc1' }], scheduleSlots: [{ id: 's1' }], productionOrders: [{ id: 'o1' }],
  batches: [{ id: 'b1' }], routingSteps: [{ id: 'rs1' }], warehouses: [{ id: 'w1' }],
  locations: [{ id: 'l1' }], lots: [{ id: 'lot1' }], inventory: [{ quantity_on_hand: 10 }],
  reservations: [{ id: 'res1' }], inventoryTransactions: [{ id: 't1' }], materials: [{ id: 'mat1' }],
  bomComponents: [{ id: 'c1' }], external: { executionEventsVerified: true }
});
assert.equal(sample.bundles.find((b) => b.id === 'planning').status, 'pass');
assert.equal(sample.bundles.find((b) => b.id === 'engineering').status, 'blocked');
assert.equal(sample.bundles.find((b) => b.id === 'warehouse').status, 'blocked');
assert.equal(sample.overall, 'blocked');

const approved = assessFactoryOperationalReadiness({
  plans: [{}], planLines: [{}], mrpRuns: [{}], requirements: [{ mapping_status: 'mapped' }], supplyTraceAvailable: true,
  machines: [{}], scheduleSlots: [{}], productionOrders: [{}], batches: [{}], routingSteps: [{}],
  warehouses: [{}], locations: [{}], lots: [{}], inventory: [{ on_hand_quantity: 5 }], reservations: [{}],
  inventoryTransactions: [{}], materials: [{}], bomComponents: [{}],
  external: { executionEventsVerified: true, downtimeAndProductivityVerified: true, pickingAndDeliveryVerified: true,
    finishedGoodsModelApproved: true, inventoryCountVerified: true, engineeringSourceApproved: true,
    actualCostingVerified: true, customerServiceE2EVerified: true, warrantyE2EVerified: true,
    printingVerified: true, managementReportsVerified: true, supabaseStagingVerified: true, productionBuildVerified: true }
});
assert.equal(approved.overall, 'pass');
assert.equal(approved.totals.blocked, 0);
assert.equal(approved.totals.unknown, 0);

const unmapped = assessFactoryOperationalReadiness({ requirements: [{ mapping_status: 'pending' }] });
assert.equal(unmapped.bundles[0].rows.find((r) => r.key === 'mapping').status, 'blocked');
console.log('v2.0 operational readiness tests: PASS (4 scenarios)');
