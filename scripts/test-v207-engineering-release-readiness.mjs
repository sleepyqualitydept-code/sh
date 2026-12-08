import assert from 'node:assert/strict';
import { assessBomReleaseReadiness, assessRoutingReleaseReadiness } from '../src/utils/engineeringReleaseReadiness.js';

const activeMaterials = [{ id: 'mat-1', is_active: true }, { id: 'mat-2', is_active: false }];
const validBom = [{ sequence_no: 1, component_name_ar: 'سوست', component_code: 'SPR-01', quantity: 1, unit_of_measure: 'set', material_id: 'mat-1', is_required: true, length_cm: 197, width_cm: 97, height_cm: 5, source_reference: 'Models BOM.xlsx / Model A' }];
assert.equal(assessBomReleaseReadiness(validBom, activeMaterials).ready, true, 'valid model-specific BOM must pass');
assert.ok(assessBomReleaseReadiness([], activeMaterials).blockers.includes('BOM_EMPTY'), 'empty BOM must block release');
assert.ok(assessBomReleaseReadiness([{ ...validBom[0], material_id: 'mat-2' }], activeMaterials).blockers.some(x => x.endsWith('REQUIRED_MATERIAL_UNMAPPED')), 'inactive required material must block release');
assert.ok(assessBomReleaseReadiness([{ ...validBom[0], sequence_no: 0 }], activeMaterials).blockers.some(x => x.endsWith('SEQUENCE_INVALID')), 'invalid BOM sequence must block release');
assert.ok(assessBomReleaseReadiness([{ ...validBom[0], length_cm: -1 }], activeMaterials).blockers.some(x => x.endsWith('LENGTH_CM_INVALID')), 'invalid dimension must block release');
assert.ok(assessBomReleaseReadiness([{ ...validBom[0], source_reference: '' }], activeMaterials).warnings.some(x => x.endsWith('SOURCE_REFERENCE_MISSING')), 'missing BOM source must warn');

const machineMaster = [{ id: 'machine-1', status: 'active', source_reference: 'Machine source register', department_code: 'wire_chassis', production_line_type: 'manual', machine_capabilities: [{ operation_code: 'FORM-CHASSIS', is_active: true }] }];
const validRouting = [{ step_sequence: 1, department_code: 'wire_chassis', operation_name_ar: 'تشكيل الشاسيه', machine_id: 'machine-1', operation_code: 'FORM-CHASSIS', production_line_type: 'manual', estimated_minutes: null, measured_minutes: null, source_reference: 'Shop route review' }];
assert.equal(assessRoutingReleaseReadiness(validRouting, machineMaster).ready, true, 'valid route with a compatible registered machine and no guessed time must pass');
assert.ok(assessRoutingReleaseReadiness([{ ...validRouting[0], machine_id: null }], machineMaster).blockers.some(x => x.endsWith('MACHINE_NOT_ASSIGNED')), 'required operation without a machine must block release');
assert.ok(assessRoutingReleaseReadiness(validRouting, [{ ...machineMaster[0], department_code: 'packaging' }]).blockers.some(x => x.endsWith('MACHINE_DEPARTMENT_MISMATCH')), 'machine from another department must block release');
assert.ok(assessRoutingReleaseReadiness([{ ...validRouting[0], operation_code: 'UNKNOWN' }], machineMaster).blockers.some(x => x.endsWith('MACHINE_CAPABILITY_MISMATCH')), 'operation must be supported by selected machine');
assert.ok(assessRoutingReleaseReadiness([]).blockers.includes('ROUTING_EMPTY'), 'empty route must block release');
assert.ok(assessRoutingReleaseReadiness([{ ...validRouting[0], department_code: 'unknown' }]).blockers.some(x => x.endsWith('DEPARTMENT_INVALID')), 'unknown department must block release');
assert.ok(assessRoutingReleaseReadiness([{ ...validRouting[0], measured_minutes: 0 }]).blockers.some(x => x.endsWith('MEASURED_MINUTES_INVALID')), 'zero measured time must block release');
assert.ok(assessRoutingReleaseReadiness([{ ...validRouting[0], source_reference: '', estimated_minutes: null }]).warnings.some(x => x.endsWith('TIME_UNVERIFIED')), 'unmeasured time must remain visible as a warning');
console.log('v2.0.7 engineering release readiness: PASS (15 assertions)');
