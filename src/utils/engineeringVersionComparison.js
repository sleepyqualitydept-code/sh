/**
 * Read-only, source-preserving comparison for engineering revision rows.
 * No dimensions, quantities, timings or missing values are inferred.
 */
export function compareEngineeringRows(leftRows = [], rightRows = [], kind = 'bom') {
  const fields = kind === 'routing'
    ? ['step_sequence', 'department_code', 'operation_name_ar', 'operation_name_en', 'machine_or_line', 'estimated_minutes', 'measured_minutes', 'repeat_group', 'is_optional', 'source_reference', 'notes']
    : ['sequence_no', 'component_type', 'component_code', 'component_name_ar', 'component_name_en', 'material_id', 'quantity', 'unit_of_measure', 'length_cm', 'width_cm', 'height_cm', 'face_scope', 'attachment_method', 'is_required', 'source_reference', 'source_description', 'notes'];
  const identity = (row) => kind === 'routing'
    ? `step:${row.step_sequence ?? ''}:${row.department_code ?? ''}:${row.operation_name_ar ?? ''}`
    : `component:${row.sequence_no ?? ''}:${row.component_code ?? ''}:${row.component_name_ar ?? ''}`;
  const leftMap = new Map(leftRows.map((row) => [identity(row), row]));
  const rightMap = new Map(rightRows.map((row) => [identity(row), row]));
  const keys = [...new Set([...leftMap.keys(), ...rightMap.keys()])];
  return keys.map((key) => {
    const left = leftMap.get(key) || null;
    const right = rightMap.get(key) || null;
    const changedFields = fields.filter((field) => (left?.[field] ?? null) !== (right?.[field] ?? null));
    return { key, left, right, changedFields, status: !left ? 'added' : !right ? 'removed' : changedFields.length ? 'changed' : 'unchanged' };
  }).sort((a, b) => {
    const aSeq = Number(a.left?.step_sequence ?? a.left?.sequence_no ?? a.right?.step_sequence ?? a.right?.sequence_no ?? 0);
    const bSeq = Number(b.left?.step_sequence ?? b.left?.sequence_no ?? b.right?.step_sequence ?? b.right?.sequence_no ?? 0);
    return aSeq - bSeq || a.key.localeCompare(b.key);
  });
}
