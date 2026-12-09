import assert from 'node:assert/strict';
import {
  getDefaultElements,
  getLabelElementGeometryErrors,
  assertValidLabelDimensions
} from '../src/utils/labelGeometry.ts';

// Geometry helpers are deliberately independent from Supabase. Run with Node's
// built-in TypeScript type stripping so this regression test does not depend
// on the removed TypeScript compiler API.
const validSizes = [
  [100, 50], [100, 80], [100, 100], [40, 25], [60, 30],
  [150, 80], [30, 20], [1, 1], [240, 300]
];
let generatedElementCount = 0;
for (const [width, height] of validSizes) {
  const elements = getDefaultElements({ width, height });
  assert.ok(elements.length > 0, `Expected default elements for ${width}x${height}`);
  const errors = getLabelElementGeometryErrors(elements, width, height);
  assert.deepEqual(errors, [], `${width}x${height} layout must stay inside canvas`);
  generatedElementCount += elements.length;
}

const invalidSizes = [[0, 50], [100, 0], [1.5, 50], [Infinity, 10], [-10, 20]];
for (const [width, height] of invalidSizes) {
  assert.throws(() => assertValidLabelDimensions(width, height), /TEMPLATE_VALIDATION_ERROR/);
  assert.throws(() => getDefaultElements({ width, height }), /TEMPLATE_VALIDATION_ERROR/);
}

const deliberatelyInvalid = [{ id: 'outside', name: 'Outside', type: 'text', x: 99, y: 0, width: 2, height: 5, visible: true }];
assert.ok(getLabelElementGeometryErrors(deliberatelyInvalid, 100, 50).length > 0,
  'Geometry guard must reject an element that extends beyond the label');

console.log(JSON.stringify({
  status: 'PASS',
  validSizesTested: validSizes.length,
  generatedElementsChecked: generatedElementCount,
  invalidSizesRejected: invalidSizes.length,
  outOfBoundsElementRejected: true
}, null, 2));
