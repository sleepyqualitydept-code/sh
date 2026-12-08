const ALLOWED_DEPARTMENTS = new Set([
  'wire_chassis',
  'quilting_tailoring',
  'upholstery_assembly',
  'tape_edge',
  'packaging'
]);

function positive(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

/**
 * Client-side engineering release preflight. Supabase RPC/RLS remains authoritative.
 * No dimensions, quantities, routing steps, or operating times are inferred.
 */
export function assessBomReleaseReadiness(components, activeMaterials) {
  const blockers = [];
  const warnings = [];
  const rows = Array.isArray(components) ? components : [];
  const materials = new Map((Array.isArray(activeMaterials) ? activeMaterials : []).map((m) => [m.id, m]));
  if (rows.length === 0) blockers.push('BOM_EMPTY');

  const sequences = new Set();
  rows.forEach((row, index) => {
    const label = row.component_code || row.component_name_ar || `ROW_${index + 1}`;
    const sequence = Number(row.sequence_no);
    if (!Number.isInteger(sequence) || sequence <= 0) blockers.push(`BOM_${label}_SEQUENCE_INVALID`);
    else if (sequences.has(sequence)) blockers.push(`BOM_SEQUENCE_DUPLICATE_${sequence}`);
    else sequences.add(sequence);
    if (!String(row.component_name_ar || '').trim()) blockers.push(`BOM_${label}_NAME_MISSING`);
    if (!positive(Number(row.quantity))) blockers.push(`BOM_${label}_QUANTITY_INVALID`);
    if (!String(row.unit_of_measure || '').trim()) blockers.push(`BOM_${label}_UOM_MISSING`);
    if (row.is_required && (!row.material_id || materials.get(row.material_id)?.is_active !== true)) {
      blockers.push(`BOM_${label}_REQUIRED_MATERIAL_UNMAPPED`);
    } else if (!row.material_id) {
      warnings.push(`BOM_${label}_OPTIONAL_MATERIAL_UNMAPPED`);
    }
    for (const dimension of ['length_cm', 'width_cm', 'height_cm']) {
      if (row[dimension] !== null && row[dimension] !== undefined && row[dimension] !== '' && !positive(Number(row[dimension]))) {
        blockers.push(`BOM_${label}_${dimension.toUpperCase()}_INVALID`);
      }
    }
    if (!String(row.source_reference || '').trim()) warnings.push(`BOM_${label}_SOURCE_REFERENCE_MISSING`);
  });
  return { ready: blockers.length === 0, blockers, warnings, componentCount: rows.length };
}

export function assessRoutingReleaseReadiness(steps, machineMaster = []) {
  const blockers = [];
  const warnings = [];
  const rows = Array.isArray(steps) ? steps : [];
  const machines = new Map((Array.isArray(machineMaster) ? machineMaster : []).map((machine) => [machine.id, machine]));
  if (rows.length === 0) blockers.push('ROUTING_EMPTY');
  const sequences = new Set();
  rows.forEach((row, index) => {
    const label = row.operation_name_ar || `STEP_${index + 1}`;
    const sequence = Number(row.step_sequence);
    if (!Number.isInteger(sequence) || sequence <= 0) blockers.push(`ROUTING_${label}_SEQUENCE_INVALID`);
    else if (sequences.has(sequence)) blockers.push(`ROUTING_SEQUENCE_DUPLICATE_${sequence}`);
    else sequences.add(sequence);
    if (!String(row.operation_name_ar || '').trim()) blockers.push(`ROUTING_STEP_${index + 1}_NAME_MISSING`);
    if (!ALLOWED_DEPARTMENTS.has(row.department_code)) blockers.push(`ROUTING_${label}_DEPARTMENT_INVALID`);
    for (const field of ['estimated_minutes', 'measured_minutes']) {
      if (row[field] !== null && row[field] !== undefined && row[field] !== '' && !positive(Number(row[field]))) {
        blockers.push(`ROUTING_${label}_${field.toUpperCase()}_INVALID`);
      }
    }
    if (!row.is_optional && !row.machine_id) blockers.push(`ROUTING_${label}_MACHINE_NOT_ASSIGNED`);
    if (row.machine_id) {
      const machine = machines.get(row.machine_id);
      if (!machine) blockers.push(`ROUTING_${label}_MACHINE_NOT_FOUND`);
      else {
        if (machine.status !== 'active') blockers.push(`ROUTING_${label}_MACHINE_NOT_ACTIVE`);
        if (!String(machine.source_reference || '').trim()) blockers.push(`ROUTING_${label}_MACHINE_SOURCE_REFERENCE_MISSING`);
        if (machine.department_code !== row.department_code) blockers.push(`ROUTING_${label}_MACHINE_DEPARTMENT_MISMATCH`);
        if (row.production_line_type && row.production_line_type !== 'both' && machine.production_line_type !== 'both' && machine.production_line_type !== row.production_line_type) blockers.push(`ROUTING_${label}_MACHINE_LINE_TYPE_MISMATCH`);
        const capabilities = Array.isArray(machine.machine_capabilities) ? machine.machine_capabilities : [];
        if (row.operation_code && !capabilities.some((capability) => capability.is_active && capability.operation_code === row.operation_code)) blockers.push(`ROUTING_${label}_MACHINE_CAPABILITY_MISMATCH`);
        if (!row.operation_code) warnings.push(`ROUTING_${label}_OPERATION_CODE_UNVERIFIED`);
      }
    }
    if (!String(row.source_reference || '').trim()) blockers.push(`ROUTING_${label}_SOURCE_REFERENCE_MISSING`);
    if (row.estimated_minutes == null && row.measured_minutes == null) warnings.push(`ROUTING_${label}_TIME_UNVERIFIED`);
  });
  return { ready: blockers.length === 0, blockers, warnings, stepCount: rows.length };
}
