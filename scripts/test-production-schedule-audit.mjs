import assert from 'node:assert/strict';
import { findMachineScheduleOverlaps } from '../src/utils/productionScheduleAudit.js';

const slot = (id, machine_id, start, end, status = 'scheduled') => ({
  id, machine_id, scheduled_start: start, scheduled_end: end, status,
});

const rows = [
  slot('a', 'm1', '2026-12-09T08:00:00Z', '2026-12-09T10:00:00Z'),
  slot('b', 'm1', '2026-12-09T09:30:00Z', '2026-12-09T11:00:00Z'),
  slot('c', 'm1', '2026-12-09T11:00:00Z', '2026-12-09T12:00:00Z'),
  slot('d', 'm2', '2026-12-09T09:00:00Z', '2026-12-09T12:00:00Z'),
  slot('done', 'm1', '2026-12-09T08:30:00Z', '2026-12-09T09:00:00Z', 'completed'),
  slot('bad', 'm1', 'not-a-date', '2026-12-09T09:00:00Z'),
  slot('zero', 'm1', '2026-12-09T09:00:00Z', '2026-12-09T09:00:00Z'),
  slot('cancelled', 'm1', '2026-12-09T08:45:00Z', '2026-12-09T09:15:00Z', 'cancelled'),
];

const result = findMachineScheduleOverlaps(rows);
assert.equal(result.conflicts.length, 1, 'Only the two active same-machine windows overlap');
assert.equal(result.conflicts[0].machineId, 'm1');
assert.equal(result.conflicts[0].first.id, 'a');
assert.equal(result.conflicts[0].second.id, 'b');
assert.equal(result.conflicts[0].overlapMinutes, 30);
assert.deepEqual([...result.conflictSlotIds].sort(), ['a', 'b']);

const triple = findMachineScheduleOverlaps([
  slot('x1', 'm3', '2026-12-09T08:00:00Z', '2026-12-09T12:00:00Z'),
  slot('x2', 'm3', '2026-12-09T09:00:00Z', '2026-12-09T11:00:00Z'),
  slot('x3', 'm3', '2026-12-09T10:00:00Z', '2026-12-09T13:00:00Z'),
]);
assert.equal(triple.conflicts.length, 3, 'Three concurrent intervals must report all conflicting pairs');
assert.deepEqual([...triple.conflictSlotIds].sort(), ['x1', 'x2', 'x3']);

console.log(JSON.stringify({ status: 'PASS', assertions: 8, scenarios: 2 }, null, 2));
