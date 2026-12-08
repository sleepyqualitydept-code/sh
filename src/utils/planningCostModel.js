const numericFields = [
  'material_cost_per_unit', 'packaging_cost_per_unit', 'machine_minutes_per_unit',
  'machine_cost_per_minute', 'labor_minutes_per_unit', 'labor_cost_per_minute',
  'scrap_percent', 'overhead_percent'
];

export function calculatePlanningCostModel(input = {}) {
  const parsed = {};
  for (const field of numericFields) {
    const raw = input[field];
    if (raw === '' || raw === null || raw === undefined) return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return null;
    parsed[field] = value;
  }
  if (parsed.scrap_percent > 100 || parsed.overhead_percent > 100) return null;
  const currency = String(input.currency_code || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || !String(input.source_reference || '').trim()) return null;
  const materialScrap = parsed.material_cost_per_unit * parsed.scrap_percent / 100;
  const machine = parsed.machine_minutes_per_unit * parsed.machine_cost_per_minute;
  const labor = parsed.labor_minutes_per_unit * parsed.labor_cost_per_minute;
  const direct = parsed.material_cost_per_unit + materialScrap + parsed.packaging_cost_per_unit + machine + labor;
  const overhead = direct * parsed.overhead_percent / 100;
  return {
    ...parsed,
    currency_code: currency,
    source_reference: String(input.source_reference).trim(),
    material_scrap_cost_per_unit: materialScrap,
    machine_cost_per_unit: machine,
    labor_cost_per_unit: labor,
    direct_cost_per_unit: direct,
    overhead_cost_per_unit: overhead,
    estimated_unit_cost: direct + overhead,
    cost_scope: 'planning_estimate_only'
  };
}
