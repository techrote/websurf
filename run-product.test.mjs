import assert from 'node:assert/strict';
import { createSimulation, PHYSICS_VERSION } from './simulation.mjs';
import { ReplayRecorder, validateReplay, verifyReplay, GhostTrack, hashData, normaliseInput } from './replay.mjs';
import { makeRunIdentity, createRunTracker, RunStore, RUN_STORAGE_KEY, formatTime, formatDuration, formatDelta } from './run-system.mjs';
import { DEFAULT_SETTINGS, normaliseSettings, loadSettings, saveSettings, bindKey, movementInput } from './settings.mjs';
import { createAudioFeedback } from './audio.mjs';

let groups = 0;
function group(name, fn) { fn(); groups++; console.log('PASS', name); }
const memory = () => { const data = new Map(); return { getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) }; };
const course = { id: 'run-fixture', spawn: [0, 200, 0], yaw: 0, objects: [
  { kind: 'split', id: 'split-a', label: 'First arc', pos: [0, 200, -150], size: [400, 600, 10] },
  { kind: 'checkpoint', id: 'split-b', label: 'Second arc', pos: [0, 200, -350], size: [400, 600, 10] },
  { kind: 'finish', id: 'finish', pos: [0, 200, -550], size: [400, 600, 40] },
] };
const options = { hz: 66, launch: 650, gravity: 0 };
const identity = makeRunIdentity({ course, physicsVersion: PHYSICS_VERSION, hz: options.hz, settings: options });
const factory = () => createSimulation(course, options);
const neutral = { forward: 0, strafe: 0, jump: false, yaw: 0, pitch: 0 };
function runFixture({ store = new RunStore(memory()), simFactory = factory, extra } = {}) {
  const sim = factory(), run = createRunTracker({ identity, store, simulationFactory: simFactory }); run.reset(sim.state);
  for (let i = 0; i < 300 && !sim.state.done; i++) { if (extra) extra(i, run, sim); sim.step(neutral); run.update(neutral, sim.state); }
  assert.equal(sim.state.done, true); return { sim, run, store };
}
let clean;
group('clean finish verifies deterministic replay before saving PB and splits', () => {
  clean = runFixture(); const { run, store } = clean;
  assert.equal(run.status, 'finished'); assert.equal(run.verification.ok, true); assert.equal(run.result.newBest, true);
  assert.equal(run.result.clean, true); assert.equal(run.result.resets, 0); assert.equal(run.splits.length, 2); assert.equal(run.splits[0].label, 'First arc');
  assert.ok(run.splits[1].segment > 0); assert.equal(store.get(identity).ticks, run.ticks); assert.ok(store.getReplay(identity));
  assert.equal(run.replay.frames.length, 1, 'constant input is RLE compressed');
  assert.equal(run.replay.frames[0][0], run.ticks); assert.ok(run.speedTrace.length > 1);
});
group('PB comparison never mixes physics, courses, settings or tick rates', () => {
  const key = args => makeRunIdentity({ course, physicsVersion: PHYSICS_VERSION, hz: 66, settings: options, ...args }).key;
  assert.notEqual(key({ hz: 100 }), identity.key); assert.notEqual(key({ physicsVersion: 'next' }), identity.key);
  assert.notEqual(key({ settings: { ...options, gravity: 1 } }), identity.key);
  assert.notEqual(key({ course: { ...course, spawn: [0, 201, 0] } }), identity.key);
  const reordered = { objects: course.objects, yaw: course.yaw, spawn: course.spawn, id: course.id };
  assert.equal(key({ course: reordered }), identity.key); assert.equal(hashData({ b: 2, a: 1 }), hashData({ a: 1, b: 2 }));
  const repeat = runFixture({ store: clean.store }); assert.equal(repeat.run.result.newBest, false); assert.equal(repeat.run.splits[0].delta, 0);
});
group('mid-run pause is assisted; ready pause is harmless', () => {
  const { run, store } = runFixture({ extra: (i, run) => { if (i === 12) run.pause('Focus lost'); } });
  assert.equal(run.status, 'assisted'); assert.equal(run.finished, true); assert.equal(run.result.clean, false);
  assert.equal(store.get(identity), null); assert.equal(run.assists, 1);
  const harmless = runFixture({ extra: (i, run) => { if (i === 0) run.pause(); } }); assert.equal(harmless.run.result.clean, true);
});
group('replay divergence blocks PB and identifies the first bad checkpoint', () => {
  const { run, store } = runFixture({ simFactory: () => createSimulation(course, { ...options, launch: 651 }) });
  assert.equal(run.status, 'invalid'); assert.equal(run.verification.ok, false); assert.match(run.invalidReason, /verification failed/);
  assert.equal(store.get(identity), null);
  const tampered = structuredClone(clean.run.replay); tampered.frames[0][2] = 1;
  assert.equal(verifyReplay(tampered, factory, identity).ok, false);
});
group('ghost samples are checked against authoritative replay', () => {
  const replay = structuredClone(clean.run.replay); replay.samples[1][1] += 100;
  assert.equal(verifyReplay(replay, factory, identity).ok, false);
  const ghost = new GhostTrack(clean.run.replay, identity), p = ghost.atTick(12.5);
  assert.ok(p && p.position.every(Number.isFinite)); assert.equal(ghost.atTick(-1), null); assert.equal(ghost.atTick(1e6), null);
});
group('malformed and incompatible replay import is rejected', () => {
  assert.throws(() => validateReplay('{bad'));
  const mutate = fn => { const r = structuredClone(clean.run.replay); fn(r); assert.throws(() => validateReplay(r, identity)); };
  mutate(r => r.frames[0][0]++); mutate(r => r.frames[0][2] = Infinity); mutate(r => r.frames[0][3] = 2);
  mutate(r => r.checkpoints[0].tick = -1); mutate(r => r.final.tick++); mutate(r => r.samples[0][1] = NaN);
  mutate(r => r.frames.push([0, 0, 0, 0, 0, 0])); mutate(r => r.identity.key = 'other');
  mutate(r => r.events = [{ tick: 1, type: 'split', id: 'x'.repeat(101) }]);
  assert.equal(verifyReplay({ ...clean.run.replay, complete: false }, factory).ok, false);
});
group('blocked and corrupt browser storage does not interrupt run completion', () => {
  const blocked = new RunStore({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
  const { run } = runFixture({ store: blocked }); assert.equal(run.result.newBest, true); assert.equal(run.result.durable, false);
  assert.ok(run.storageWarning); assert.equal(blocked.get(identity).ticks, run.ticks);
  const storage = memory(); storage.setItem(RUN_STORAGE_KEY, '{broken'); const corrupt = new RunStore(storage);
  assert.ok(corrupt.warning); assert.equal(corrupt.list().length, 0);
});
group('quota fallback keeps the PB summary and drops expensive ghost data', () => {
  const storage = memory(), write = storage.setItem; storage.setItem = (key, value) => { if (value.length > 2000) throw Error('quota'); write(key, value); };
  const { run, store } = runFixture({ store: new RunStore(storage) });
  assert.equal(run.result.newBest, true); assert.equal(run.result.durable, true); assert.ok(!store.getReplay(identity));
  assert.match(run.storageWarning, /without ghosts/); assert.ok(new RunStore(storage).get(identity));
});
group('reset preserves previous-run ghost but clears competitive state', () => {
  const run = clean.run; run.reset(factory().state);
  assert.equal(run.status, 'ready'); assert.equal(run.resets, 1); assert.equal(run.ticks, 0); assert.equal(run.splits.length, 0); assert.ok(run.previousReplay);
  assert.ok(run.best); run.clearPB(); assert.equal(run.best, null);
});
group('preferences are clamped, safely persisted and have conflict-aware remapping', () => {
  const s = normaliseSettings({ fov: 500, sensitivity: -1, effects: Infinity, ghost: 'bogus' });
  assert.equal(s.fov, 115); assert.equal(s.sensitivity, 0.0002); assert.equal(s.effects, DEFAULT_SETTINGS.effects); assert.equal(s.ghost, 'pb');
  assert.equal(bindKey(s, 'jump', 'KeyW').ok, false); assert.equal(bindKey(s, 'jump', 'Escape').ok, false);
  const bound = bindKey(s, 'jump', 'KeyJ'); assert.equal(bound.ok, true);
  assert.deepEqual(movementInput(new Set(['KeyJ', 'KeyD']), bound.settings, 0.25, -0.1), { forward: 0, strafe: 1, jump: true, yaw: 0.25, pitch: -0.1 });
  const storage = memory(); assert.equal(saveSettings(bound.settings, storage).ok, true); assert.equal(loadSettings(storage).settings.keymap.jump, 'KeyJ');
  assert.equal(saveSettings(s, { setItem() { throw Error(); } }).ok, false);
  assert.ok(loadSettings({ getItem() { throw Error(); } }).warning);
  assert.deepEqual(normaliseInput({ forward: 99, strafe: NaN, jump: 1, yaw: 0.0000000000001, pitch: 0 }), { forward: 1, strafe: 0, jump: true, yaw: 0.0000000000001, pitch: 0 });
});
group('time display and muted audio API have safe defaults', () => {
  assert.equal(formatTime(65.125), '1:05.125'); assert.equal(formatDelta(-0.125), '−0.125'); assert.equal(formatTime(NaN), '—');
  assert.equal(formatTime(59.9996), '1:00.000'); assert.equal(formatTime(119.9996), '2:00.000'); assert.equal(formatTime(65.1, 0), '1:05');
  assert.equal(formatDuration(5.125), '5.125 s'); assert.equal(formatDuration(65.125), '1:05.125'); assert.equal(formatDuration(59.9996), '1:00.000'); assert.equal(formatDuration(NaN), '—');
  const audio = createAudioFeedback(); assert.equal(audio.status.enabled, false); audio.update({ speed: 1500, contact: 'SURF' }); audio.event('finish'); audio.pause();
});

group('teleport ghosts snap across discontinuities and replay the same route', () => {
  const scene = { spawn: [0, 200, 0], yaw: 0, objects: [
    { kind: 'teleport', id: 'portal', pos: [0, 200, -160], size: [100, 100, 20], dest: [0, 200, -600], arrival: 90, velocityPolicy: 'align' },
    { kind: 'finish', id: 'finish', pos: [-400, 200, -600], size: [40, 200, 200] },
  ] };
  const id = makeRunIdentity({ course: scene, physicsVersion: PHYSICS_VERSION, hz: 66, settings: options });
  const make = () => createSimulation(scene, options), sim = make(), recorder = new ReplayRecorder(id, { initialState: sim.state });
  while (!sim.state.done && sim.state.tick < 200) { const input = { ...neutral, yaw: sim.state.yaw }; sim.step(input); recorder.record(input, sim.state); }
  assert.equal(sim.state.done, true);
  const replay = recorder.finish(sim.state), ghost = new GhostTrack(replay, id), teleport = replay.events.find(e => e.type === 'teleport');
  assert.ok(teleport); assert.equal(verifyReplay(replay, make, id).ok, true);
  const prior = replay.samples.filter(s => s[0] < teleport.tick).at(-1);
  assert.deepEqual(ghost.atTick(teleport.tick - 0.5).position, prior.slice(1, 4));
  assert.equal(ghost.atTick(teleport.tick).position[2], -600);
  const corrupt = structuredClone(replay); corrupt.events.find(e => e.type === 'teleport').id = 'wrong-route';
  assert.equal(verifyReplay(corrupt, make, id).ok, false);
});
group('66 Hz and 100 Hz keep distinct identities with deterministic moving geometry', () => {
  const scene = { spawn: [0, 100, 0], yaw: 0, objects: [
    { kind: 'platform', id: 'lift', pos: [0, 0, -250], size: [500, 40, 500], motion: { type: 'oscillate', axis: 'y', amplitude: 50, period: 4, phase: 0 } },
  ] };
  const replays = [];
  for (const hz of [66, 100]) {
    const settings = { hz, launch: 200, gravity: 800 }, id = makeRunIdentity({ course: scene, physicsVersion: PHYSICS_VERSION, hz, settings });
    const make = () => createSimulation(scene, settings), sim = make(), recorder = new ReplayRecorder(id, { initialState: sim.state });
    for (let i = 0; i < hz * 3; i++) {
      const input = { ...neutral, strafe: i % 18 < 9 ? 1 : -1, yaw: Math.sin(i / 37) * 0.1234567890123, pitch: 0.01234567890123 };
      sim.step(input); recorder.record(input, sim.state);
    }
    const replay = recorder.finish(sim.state); assert.equal(verifyReplay(replay, make, id).ok, true);
    assert.ok(replay.frames[1][4] !== replay.frames[0][4]); replays.push(replay);
  }
  assert.notEqual(replays[0].identity.key, replays[1].identity.key);
  assert.throws(() => validateReplay(replays[0], replays[1].identity));
});
group('identity descriptor tampering and recording exhaustion fail clearly', () => {
  const replay = structuredClone(runFixture().run.replay); replay.identity.hz = 100;
  assert.throws(() => validateReplay(replay), /identity/);
  const sim = factory(), recorder = new ReplayRecorder(identity, { initialState: sim.state, maxSeconds: 0.05 });
  for (let i = 0; i < 8; i++) { sim.step(neutral); recorder.record(neutral, sim.state); }
  assert.equal(recorder.complete, false); assert.match(recorder.reason, /duration/);
  assert.equal(verifyReplay(recorder.finish(sim.state), factory, identity).ok, false);
});


group('invalid simulation observations cannot crash or save a run', () => {
  const sim = factory(), run = createRunTracker({ identity, store: new RunStore(memory()), simulationFactory: factory }); run.reset(sim.state);
  const bad = structuredClone(sim.state); bad.tick = 1; bad.position[0] = Infinity;
  assert.doesNotThrow(() => run.update(neutral, bad)); assert.equal(run.status, 'invalid'); assert.equal(run.store.get(identity), null);
});
console.log(`${groups} run/product regression groups passed`);
