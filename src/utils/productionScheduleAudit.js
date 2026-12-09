/**
 * Pure, read-only audit of persisted machine reservations.
 * Only non-terminal schedule slots participate; completed history is excluded.
 */
const ACTIVE_SLOT_STATUSES = new Set(['scheduled', 'released', 'in_progress', 'blocked']);

const timestamp = (value) => {
  if (!value) return Number.NaN;
  const parsed = new Date(String(value)).getTime();
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export function findMachineScheduleOverlaps(slots) {
  const grouped = new Map();
  for (const slot of Array.isArray(slots) ? slots : []) {
    if (!ACTIVE_SLOT_STATUSES.has(String(slot?.status || ''))) continue;
    if (!slot?.machine_id || !slot?.id) continue;
    const start = timestamp(slot.scheduled_start);
    const end = timestamp(slot.scheduled_end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const rows = grouped.get(String(slot.machine_id)) || [];
    rows.push({ slot, start, end });
    grouped.set(String(slot.machine_id), rows);
  }

  const conflicts = [];
  const conflictSlotIds = new Set();
  for (const [machineId, rows] of grouped.entries()) {
    const ordered = rows.slice().sort((a, b) => a.start - b.start || a.end - b.end || String(a.slot.id).localeCompare(String(b.slot.id)));
    for (let index = 0; index < ordered.length; index += 1) {
      const first = ordered[index];
      for (let next = index + 1; next < ordered.length; next += 1) {
        const second = ordered[next];
        if (second.start >= first.end) break;
        const overlapMs = Math.max(0, Math.min(first.end, second.end) - Math.max(first.start, second.start));
        if (overlapMs <= 0) continue;
        conflicts.push({
          machineId,
          first: first.slot,
          second: second.slot,
          overlapMinutes: Math.round(overlapMs / 60000),
        });
        conflictSlotIds.add(String(first.slot.id));
        conflictSlotIds.add(String(second.slot.id));
      }
    }
  }

  return { conflicts, conflictSlotIds };
}

export const ACTIVE_PRODUCTION_SLOT_STATUSES = Object.freeze([...ACTIVE_SLOT_STATUSES]);
