const qty = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

/**
 * Advisory release-readiness review. It never mutates plans, stock, reservations,
 * procurement documents, or engineering approvals.
 *
 * @typedef {Object} PlanReleaseReadinessOptions
 * @property {any} [plan]
 * @property {any[]} [lines]
 * @property {any[] | null} [requirements]
 * @property {any[]} [inventory]
 * @property {any[]} [routingSteps]
 *
 * @param {PlanReleaseReadinessOptions} [options]
 */
export function assessPlanReleaseReadiness({ plan, lines = [], requirements = null, inventory = [], routingSteps = [] } = {}) {
  const mrpEvaluated = Array.isArray(requirements);
  const blockers = [];
  const warnings = [];
  const lineResults = (lines || []).map((line) => {
    const version = Array.isArray(line.production_versions) ? line.production_versions[0] : line.production_versions;
    const versionApproved = version?.status === 'approved';
    const routingVersionId = version?.routing_version_id || line.routing_version_id || null;
    const steps = routingVersionId ? routingSteps.filter((step) => step.routing_version_id === routingVersionId) : [];
    const lineBlockers = [];
    if (!versionApproved) lineBlockers.push('approved_production_version_missing');
    if (!routingVersionId || steps.length === 0) lineBlockers.push('routing_steps_missing');
    if (line.status === 'on_hold' || line.status === 'cancelled') lineBlockers.push(`line_${line.status}`);
    if (lineBlockers.length) blockers.push({ lineId: line.id, lineNo: line.line_no, codes: lineBlockers });
    return { lineId: line.id, lineNo: line.line_no, modelName: line.models?.name_ar || line.models?.name_en || '—', quantity: qty(line.planned_quantity), versionApproved, routingStepCount: steps.length, blockers: lineBlockers };
  });

  const materialResults = (requirements || []).map((requirement) => {
    const materialId = requirement.material_id;
    const stockRows = materialId ? (inventory || []).filter((row) => row.material_id === materialId) : [];
    const sources = stockRows.map((row) => ({
      warehouseId: row.warehouse_id,
      warehouseCode: row.warehouse_code || row.warehouse_name || 'WAREHOUSE',
      available: Math.max(0, qty(row.available_quantity))
    })).filter((row) => row.available > 0).sort((a, b) => b.available - a.available);
    const required = Math.max(0, qty(requirement.net_requirement));
    const networkAvailable = sources.reduce((sum, row) => sum + row.available, 0);
    const mappable = requirement.mapping_status === 'mapped' && Boolean(materialId);
    const networkGap = mappable ? Math.max(0, required - networkAvailable) : null;
    if (!mappable) warnings.push({ requirementId: requirement.id, code: requirement.mapping_status || 'material_mapping_missing' });
    if (mappable && required > 0 && networkGap > 0) warnings.push({ requirementId: requirement.id, code: 'network_stock_shortage', quantity: networkGap });
    return {
      requirementId: requirement.id,
      materialId,
      code: requirement.source_component_code || requirement.material_id || 'UNMAPPED',
      name: requirement.source_component_name || '—',
      uom: requirement.base_uom || '',
      required,
      networkAvailable,
      networkGap,
      networkAvailabilityStatus: mappable ? (networkGap > 0 ? 'shortage' : 'covered') : 'not_assessable',
      sources,
      mappingStatus: requirement.mapping_status
    };
  });

  if (!plan) blockers.push({ code: 'production_plan_not_selected' });
  if (plan && !['approved', 'scheduled', 'in_progress', 'partially_completed'].includes(plan.status)) blockers.push({ code: 'plan_not_released', status: plan.status });
  if (!lines.length) blockers.push({ code: 'plan_has_no_active_lines' });
  const unmappedCount = materialResults.filter((row) => row.mappingStatus !== 'mapped').length;
  const networkShortageCount = materialResults.filter((row) => row.networkAvailabilityStatus === 'shortage').length;
  const ready = mrpEvaluated && blockers.length === 0 && unmappedCount === 0 && networkShortageCount === 0;
  return {
    ready,
    status: ready ? 'ready' : blockers.length ? 'blocked' : 'conditional',
    mrpEvaluated,
    blockers,
    warnings,
    lineResults,
    materialResults,
    summary: {
      lineCount: lineResults.length,
      lineBlockerCount: lineResults.filter((line) => line.blockers.length).length,
      materialCount: materialResults.length,
      unmappedCount,
      networkShortageCount,
      networkGapQuantity: materialResults.reduce((sum, row) => sum + (row.networkGap || 0), 0)
    }
  };
}
