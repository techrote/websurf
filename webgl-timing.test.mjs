import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebGLTimer } from './webgl-timing.mjs';

function fakeContext({supported = true} = {}) {
  const queries = new Set(); let active = null, nextId = 0;
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, available: false, disjoint: false, lost: false, deleted: 0, results: [],
    getExtension: () => supported ? {TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4} : null,
    isContextLost: () => gl.lost, getParameter: () => gl.disjoint,
    createQuery() { const query = {id: ++nextId, result: 0}; queries.add(query); return query; },
    deleteQuery(query) { assert.ok(queries.delete(query), 'query destroyed exactly once'); gl.deleted++; },
    beginQuery(type, query) { assert.equal(active, null, 'elapsed queries never nest'); active = query; },
    endQuery() { assert.ok(active, 'end has a matching start'); active.result = gl.results.shift() ?? 1e6; active = null; },
    getQueryParameter(query, field) { assert.ok(queries.has(query)); return field === gl.QUERY_RESULT_AVAILABLE ? gl.available : query.result; },
    get allocationCount() { return queries.size; }, get active() { return active; }
  };
  return gl;
}
function frame(timer, number, names = ['Foreground', 'SkySynth generation', 'FXAA']) {
  const profiler = timer.beginFrame(number);
  if (profiler) for (const name of names) { profiler.begin(name); profiler.end(); }
  timer.endFrame(); return profiler;
}

test('WebGL unavailable timing stays explicit and performs no query work', () => {
  const gl = fakeContext({supported: false}), timer = createWebGLTimer(gl);
  assert.equal(timer.beginFrame(0), null); assert.equal(timer.stats().available, false); assert.equal(timer.stats().latest, null);
  timer.endFrame(); timer.dispose(); assert.equal(gl.allocationCount, 0);
});

test('WebGL timing reads only completed work and reports separate pass sums', () => {
  const gl = fakeContext(), timer = createWebGLTimer(gl, {cadence: 1}); gl.results = [2e6, 3e6, 4e6];
  frame(timer, 0); assert.equal(timer.stats().samples, 0); assert.equal(timer.stats().pending, 1);
  gl.available = true; const stats = timer.stats();
  assert.deepEqual(stats.latest, {sample: 1, sceneMs: 2, environmentAndPresentationMs: 7, submittedGpuSpanMs: null, gpuPassSumMs: 9, measurement: 'elapsed-query pass sums', passes: {Foreground: 2, 'SkySynth generation': 3, FXAA: 4}});
  assert.equal(stats.passes.FXAA.p50, 4); assert.equal(stats.submittedGpuSpan, null);
  const firstAllocation = gl.allocationCount; frame(timer, 1); timer.poll(); assert.equal(gl.allocationCount, firstAllocation);
  timer.dispose(); timer.dispose(); assert.equal(gl.allocationCount, 0);
});

test('WebGL timing bounds pending queries and rejects disjoint results', () => {
  const gl = fakeContext(), timer = createWebGLTimer(gl, {cadence: 1, maxFrames: 2, maxPasses: 3});
  frame(timer, 0); frame(timer, 1); assert.equal(frame(timer, 2), null);
  assert.equal(timer.stats().skipped, 1); assert.equal(gl.allocationCount, 6);
  gl.disjoint = true; assert.equal(timer.stats().latest, null); assert.equal(gl.allocationCount, 0); assert.equal(timer.stats().rejected, 2);
  gl.disjoint = false; gl.available = true; frame(timer, 3); assert.equal(timer.stats().samples, 1);
  gl.lost = true; frame(timer, 4); assert.equal(timer.stats().available, false); timer.dispose(); assert.equal(gl.allocationCount, 0);
});

test('WebGL abandoned or nested profiling cannot leak an active query or publish partial timing', () => {
  const gl = fakeContext(), timer = createWebGLTimer(gl, {cadence: 1, maxPasses: 2});
  const profiler = timer.beginFrame(0); profiler.begin('Foreground'); profiler.begin('Nested'); profiler.end(); profiler.end(); timer.endFrame();
  gl.available = true; assert.equal(timer.stats().samples, 0); assert.equal(timer.stats().rejected, 1); assert.equal(gl.active, null);
  const abandoned = timer.beginFrame(1); abandoned.begin('Foreground'); timer.endFrame();
  assert.equal(gl.active, null); assert.equal(timer.stats().rejected, 2);
  frame(timer, 2, ['Foreground', 'One', 'Two']); assert.equal(timer.stats().samples, 0); assert.equal(timer.stats().rejected, 3);
  timer.dispose(); assert.equal(gl.allocationCount, 0);
});
