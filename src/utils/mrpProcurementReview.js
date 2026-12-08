const finiteNonNegative = (value) => Number.isFinite(Number(value)) && Number(value) >= 0;

/**
 * Advisory procurement review for a calculated MRP snapshot.
 * Does not mutate MRP rows or create requisitions. Quantities stay in the
 * material's base UOM; supplier-UOM conversion is intentionally not inferred.
 */
export function reviewMrpProcurement(requirements, materialMaster, asOfDate = new Date().toISOString().slice(0, 10)) {
  const masterById = new Map((Array.isArray(materialMaster) ? materialMaster : []).map((row) => [String(row.id), row]));
  const asOf = new Date(`${asOfDate}T00:00:00Z`);
  return (Array.isArray(requirements) ? requirements : []).map((row) => {
    const net = Number(row.net_requirement || 0);
    const material = row.material_id ? masterById.get(String(row.material_id)) : null;
    const flags = [];
    if (row.mapping_status !== 'mapped' || !row.material_id) flags.push('unmapped_material');
    if (row.material_id && !material) flags.push('material_master_missing');
    if (!finiteNonNegative(net)) flags.push('invalid_net_requirement');

    let suggested = finiteNonNegative(net) ? net : 0;
    const minimum = material?.minimum_order_qty;
    const pack = material?.purchase_pack_qty;
    if (suggested > 0 && minimum != null) {
      if (!finiteNonNegative(minimum) || Number(minimum) <= 0) flags.push('invalid_minimum_order_qty');
      else suggested = Math.max(suggested, Number(minimum));
    }
    if (suggested > 0 && pack != null) {
      if (!finiteNonNegative(pack) || Number(pack) <= 0) flags.push('invalid_purchase_pack_qty');
      else suggested = Math.ceil((suggested - 1e-10) / Number(pack)) * Number(pack);
    }

    if (suggested > 0 && row.need_by_date && material?.lead_time_days != null) {
      const lead = Number(material.lead_time_days);
      const needBy = new Date(`${row.need_by_date}T00:00:00Z`);
      if (!Number.isInteger(lead) || lead < 0) flags.push('invalid_lead_time');
      else if (!Number.isNaN(asOf.getTime()) && !Number.isNaN(needBy.getTime())) {
        const daysAvailable = Math.floor((needBy - asOf) / 86400000);
        if (lead > daysAvailable) flags.push('lead_time_risk');
      }
    }
    if (material && row.base_uom && material.base_uom && row.base_uom !== material.base_uom) flags.push('uom_conflict');

    return {
      requirementId: row.id,
      materialId: row.material_id || null,
      baseUom: row.base_uom || material?.base_uom || '',
      netRequirement: finiteNonNegative(net) ? net : 0,
      advisoryPurchaseQuantity: suggested,
      flags,
      actionable: flags.length === 0 && suggested > 0
    };
  });
}
