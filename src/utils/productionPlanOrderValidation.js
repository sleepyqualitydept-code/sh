const RELEASED_PLAN_STATUSES = new Set(['approved', 'scheduled', 'in_progress', 'partially_completed']);
const RELEASED_LINE_STATUSES = new Set(['approved', 'scheduled', 'in_progress', 'partially_completed']);

function positiveInteger(value) {
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) && n > 0;
}

/**
 * Client-side readiness check for plan-to-order conversion.
 * The database RPC remains authoritative and rechecks/locks all rows transactionally.
 */
export function validateProductionPlanOrderReadiness(plan, lines) {
  const blockers = [];
  if (!plan?.id) blockers.push('PLAN_NOT_FOUND');
  if (!RELEASED_PLAN_STATUSES.has(plan?.status)) blockers.push('PLAN_NOT_RELEASED');
  if (!Array.isArray(lines)) blockers.push('PLAN_LINES_UNAVAILABLE');

  const activeLines = (Array.isArray(lines) ? lines : []).filter((line) => RELEASED_LINE_STATUSES.has(line?.status));
  if (Array.isArray(lines) && activeLines.length === 0) blockers.push('PLAN_HAS_NO_RELEASED_LINES');

  activeLines.forEach((line, index) => {
    const lineNo = line?.line_no ?? index + 1;
    if (!line?.production_version_id || line?.production_versions?.status !== 'approved') {
      blockers.push(`LINE_${lineNo}_PRODUCTION_VERSION_NOT_APPROVED`);
    }
    for (const dimension of ['width_cm', 'length_cm', 'height_cm']) {
      if (!positiveInteger(line?.[dimension])) blockers.push(`LINE_${lineNo}_${dimension.toUpperCase()}_INVALID`);
    }
    if (!positiveInteger(line?.planned_quantity)) blockers.push(`LINE_${lineNo}_QUANTITY_INVALID`);
    for (const reference of ['product_type_id', 'category_id', 'brand_id', 'model_id']) {
      if (!line?.[reference]) blockers.push(`LINE_${lineNo}_${reference.toUpperCase()}_MISSING`);
    }
  });

  return { ready: blockers.length === 0, blockers, activeLineCount: activeLines.length };
}
