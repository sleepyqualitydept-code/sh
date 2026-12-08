const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const dayMs = 86400000;
const parseDay = (value) => {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === `${match[1]}-${match[2]}-${match[3]}` ? date.getTime() : null;
};

/**
 * Advisory material procurement timing review. Uses the saved MRP snapshot and
 * raw-material lead-time master only; it does not infer PO coverage or mutate data.
 */
export function reviewMaterialProcurementTiming(requirements = [], materials = [], asOfDate = new Date().toISOString().slice(0, 10)) {
  const materialById = new Map((Array.isArray(materials) ? materials : []).map((m) => [m.id, m]));
  const asOf = parseDay(asOfDate);
  const rows = (Array.isArray(requirements) ? requirements : []).map((r) => {
    const material = materialById.get(r.material_id);
    const needBy = parseDay(r.need_by_date);
    const leadTime = material?.lead_time_days == null ? null : num(material.lead_time_days);
    const netShortage = Math.max(0, num(r.net_requirement));
    const daysAvailable = asOf !== null && needBy !== null ? Math.floor((needBy - asOf) / dayMs) : null;
    const mapped = r.mapping_status === 'mapped' && Boolean(r.material_id);
    let status = 'covered_in_mrp_snapshot';
    const flags = [];
    if (!mapped) { status = 'mapping_blocked'; flags.push(r.mapping_status || 'material_mapping_missing'); }
    else if (netShortage > 0 && needBy === null) { status = 'date_unknown'; flags.push('need_by_date_missing_or_invalid'); }
    else if (netShortage > 0 && leadTime === null) { status = 'lead_time_unknown'; flags.push('supplier_lead_time_missing'); }
    else if (netShortage > 0 && leadTime !== null && daysAvailable !== null && leadTime > daysAvailable) { status = 'lead_time_risk'; flags.push('lead_time_exceeds_time_to_need'); }
    else if (netShortage > 0) { status = 'shortage_within_lead_time_window'; flags.push('purchase_or_supply_action_required'); }
    if (num(r.expected_receipts) > 0) flags.push('expected_receipts_date_not_verified');
    if (needBy !== null && asOf !== null && needBy < asOf && netShortage > 0) { status = 'past_due_shortage'; flags.push('need_by_date_already_passed'); }
    return {
      requirementId: r.id,
      materialId: r.material_id || null,
      materialCode: material?.material_code || r.source_component_code || 'UNMAPPED',
      materialName: material?.name_ar || r.source_component_name || '—',
      uom: r.base_uom || material?.base_uom || '',
      needByDate: r.need_by_date || null,
      leadTimeDays: leadTime,
      daysAvailable,
      netShortage,
      expectedReceipts: Math.max(0, num(r.expected_receipts)),
      status,
      flags
    };
  });
  const count = (status) => rows.filter((r) => r.status === status).length;
  return {
    rows,
    summary: {
      requirementCount: rows.length,
      mappingBlocked: count('mapping_blocked'),
      leadTimeRisk: count('lead_time_risk'),
      pastDueShortages: count('past_due_shortage'),
      dateUnknown: count('date_unknown'),
      leadTimeUnknown: count('lead_time_unknown'),
      shortagesWithinWindow: count('shortage_within_lead_time_window'),
      coveredInMrpSnapshot: count('covered_in_mrp_snapshot'),
      expectedReceiptsDateUnverified: rows.filter((r) => r.flags.includes('expected_receipts_date_not_verified')).length,
      totalNetShortage: rows.reduce((sum, r) => sum + r.netShortage, 0)
    },
    scope: 'MRP snapshot advisory; expected receipts are not date-confirmed and open PO lines are not allocated to requirements.'
  };
}
