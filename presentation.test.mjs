import assert from 'node:assert/strict';
import {createPresentationBuffer} from './presentation.mjs';
const state = (tick, patch = {}) => ({tick, time: tick / 66, hz: 66, position: [tick * 10, tick * 2, -tick * 5],
  velocity: [10, 2, -5], yaw: 0, pitch: 0, teleports: 0, falls: 0, done: false, events: [], normal: [0, 1, 0], ...patch});
const buffer = createPresentationBuffer(state(0));
buffer.advance(state(1));
assert.deepEqual(buffer.sample(.5).position, [5, 1, -2.5]);
assert.equal(buffer.sample(.5).fractionalTick, .5);
assert.equal(buffer.sample(.5).time, .5 / 66);
assert.deepEqual(buffer.sample(.1, false).position, [10, 2, -5]);
assert.deepEqual(buffer.sample(-10).position, state(0).position);
assert.deepEqual(buffer.sample(10).position, [10, 2, -5]);
const authoritative = state(2), expected = structuredClone(authoritative);
buffer.advance(authoritative); authoritative.position[0] = -500;
const view = buffer.sample(.5); view.position[0] = 900; view.normal[1] = 0;
assert.deepEqual(buffer.sample(1).position, expected.position);
assert.deepEqual(buffer.sample(1).normal, expected.normal);
for (const event of ['teleport', 'recover', 'respawn', 'fall']) {
  buffer.reset(state(0)); buffer.advance(state(1, {position: [1000, 2000, 3000], events: [{type: event}]}));
  assert.deepEqual(buffer.sample(0).position, [1000, 2000, 3000], event + ' must snap');
}
for (const patch of [{teleports: 1}, {falls: 1}, {done: true}]) {
  buffer.reset(state(0)); buffer.advance(state(1, patch)); assert.equal(buffer.sample(0).fractionalTick, 1);
}
buffer.reset(state(10)); buffer.advance(state(0)); assert.equal(buffer.sample(.5).fractionalTick, 0);
buffer.advance(state(40)); assert.equal(buffer.sample(.5).fractionalTick, 40);
for (const hz of [66, 100]) {
  buffer.reset(state(0, {hz})); buffer.advance(state(1, {hz, time: 1 / hz}));
  for (const refresh of [60, 120, 144, 240]) {
    const samples = Array.from({length: refresh}, (_, i) => buffer.sample(i / refresh));
    assert.ok(samples.every((v, i) => !i || v.time >= samples[i - 1].time));
    assert.ok(samples.every(v => v.fractionalTick >= 0 && v.fractionalTick <= 1));
  }
}
console.log('Presentation PASS: interpolation, immutable state, fixed-time bounds, teleport/recovery/finish snaps, multiple render cadences');
