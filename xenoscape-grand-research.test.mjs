import assert from 'node:assert/strict';
import test from 'node:test';
import {courses} from './courses.mjs';
import {DEMONSTRATION_IDS} from './course-demonstration.mjs';
import {diagnoseCourse} from './map-schema.mjs';
import {GRAND_DESCENT_ID, makeGrandDescent} from './xenoscape-grand-descent.mjs';

test('unqualified Grand Descent remains outside the shipped and demonstration catalogues', () => {
  assert.equal(courses.some(course => course.id === GRAND_DESCENT_ID), false);
  assert.equal(DEMONSTRATION_IDS.includes(GRAND_DESCENT_ID), false);
});

test('two-lane and four-lane research geometries remain bounded distinct specimens', () => {
  const two = makeGrandDescent({lanes: 2});
  const four = makeGrandDescent({lanes: 4});
  for (const specimen of [two, four]) {
    const diagnostic = diagnoseCourse(specimen);
    assert.equal(diagnostic.valid, true, JSON.stringify(diagnostic.errors));
    assert.equal(specimen.stages.length, 63);
    assert.equal(diagnostic.flow.compiledPortalCount, 0);
    assert.deepEqual(specimen.design.routes[0].stages, Array.from({length: 63}, (_,index) => index));
  }
  assert.notDeepEqual(two.stages, four.stages);
  assert.deepEqual(makeGrandDescent().stages, four.stages);
  assert.throws(() => makeGrandDescent({lanes: 3}), /Invalid Grand Descent specimen/);
});
