const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const time = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

/** Read-only integrity review for persisted finite-capacity schedule slots. */
export function reviewProductionSchedule(slots = []) {
  const rows = (Array.isArray(slots) ? slots : []).map((slot) => ({
    ...slot,
    startMs: time(slot.scheduled_start),
    endMs: time(slot.scheduled_end),
    quantity: n(slot.scheduled_quantity),
    machineLabel: slot.factory_machines?.machine_code || slot.machine_id || 'UNKNOWN_MACHINE',
    lineNo: slot.production_plan_lines?.line_no ?? null,
    planNumber: slot.production_plan_lines?.production_plans?.plan_number || '—'
  }));
  const issues = [];
  const conflicts = [];
  for (const row of rows) {
    if (!row.startMs || !row.endMs || row.endMs <= row.startMs) issues.push({ code: 'invalid_slot_window', slotId: row.id });
    if (!(row.quantity > 0)) issues.push({ code: 'invalid_scheduled_quantity', slotId: row.id });
    if (!row.machine_id) issues.push({ code: 'machine_missing', slotId: row.id });
  }
  const byMachine = new Map();
  rows.filter((r) => r.startMs && r.endMs && r.endMs > r.startMs).forEach((r) => {
    const group = byMachine.get(r.machine_id) || []; group.push(r); byMachine.set(r.machine_id, group);
  });
  for (const [machineId, group] of byMachine) {
    group.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length && group[j].startMs < group[i].endMs; j++) {
        if (group[i].status === 'cancelled' || group[j].status === 'cancelled') continue;
        conflicts.push({ machineId, machineLabel: group[i].machineLabel, firstSlotId: group[i].id, secondSlotId: group[j].id, firstPlan: group[i].planNumber, secondPlan: group[j].planNumber, overlapMinutes: Math.max(0, (Math.min(group[i].endMs, group[j].endMs) - Math.max(group[i].startMs, group[j].startMs)) / 60000) });
      }
    }
  }
  const byMachineSummary = [...byMachine.entries()].map(([machineId, group]) => ({
    machineId,
    machineLabel: group[0]?.machineLabel || machineId,
    department: group[0]?.factory_machines?.department_code || '—',
    slotCount: group.length,
    scheduledQuantity: group.reduce((sum, r) => sum + r.quantity, 0),
    scheduledMinutes: group.reduce((sum, r) => sum + Math.max(0, r.endMs - r.startMs) / 60000, 0),
    conflictCount: conflicts.filter((c) => c.machineId === machineId).length
  })).sort((a, b) => b.conflictCount - a.conflictCount || b.scheduledMinutes - a.scheduledMinutes);
  const byPlanLine = new Map();
  rows.forEach((r) => { const key = r.plan_line_id; if (!key) return; const current = byPlanLine.get(key) || { planLineId: key, lineNo: r.lineNo, planNumber: r.planNumber, scheduledQuantity: 0, plannedQuantity: n(r.production_plan_lines?.planned_quantity), slots: 0 }; current.scheduledQuantity += r.quantity; current.slots++; byPlanLine.set(key, current); });
  const quantityOverages = [...byPlanLine.values()].filter((r) => r.plannedQuantity > 0 && r.scheduledQuantity > r.plannedQuantity);
  quantityOverages.forEach((r) => issues.push({ code: 'scheduled_quantity_exceeds_plan', ...r, excessQuantity: r.scheduledQuantity - r.plannedQuantity }));
  return { rows, conflicts, issues, machineSummary: byMachineSummary, lineSummary: [...byPlanLine.values()], summary: { slotCount: rows.length, machineCount: byMachine.size, conflictCount: conflicts.length, issueCount: issues.length, overallocatedLines: quantityOverages.length, scheduledQuantity: rows.reduce((sum, r) => sum + r.quantity, 0) } };
}
