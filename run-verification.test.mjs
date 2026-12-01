import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulation, PHYSICS_VERSION} from './simulation.mjs';
import {RunStore, RunTracker, makeRunIdentity} from './run-system.mjs';
import {validateReplay, verifyReplay, hashData} from './replay.mjs';

const input = {forward: 0, strafe: 0, jump: false, yaw: 0, pitch: 0};
function memory() {
  const values = new Map();
  return {getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)};
}
function fixture(hz = 66, id = 'async-run-fixture') {
  const course = {id, spawn: [0, 200, 0], yaw: 0, objects: [
    {kind: 'split', id: 'entry', pos: [0, 200, -200], size: [400, 400, 10]},
    {kind: 'checkpoint', id: 'exit', pos: [0, 200, -1400], size: [400, 400, 10]},
    {kind: 'finish', id: 'finish', pos: [0, 200, -2000], size: [400, 400, 10]},
  ]};
  const options = Object.freeze({hz, launch: 650, gravity: 0});
  const identity = makeRunIdentity({course, physicsVersion: PHYSICS_VERSION, hz, settings: options});
  return {course, options, identity, factory: () => createSimulation(course, options)};
}
function firstYield() {
  let release, calls = 0;
  const wait = new Promise(resolve => { release = resolve; });
  return {schedule: () => ++calls === 1 ? wait : Promise.resolve(), release, get calls() { return calls; }};
}
function finish(f, run, beforeStep) {
  const sim = f.factory(); run.reset(sim.state);
  while (!sim.state.done && sim.state.tick < 1000) {
    beforeStep?.(sim.state.tick, run);
    sim.step(input); run.update(input, sim.state);
  }
  assert.equal(sim.state.done, true, 'the actual simulation must cross its finish gate');
  return sim;
}
const facts = result => Object.fromEntries(['identity', 'ticks', 'time', 'maxSpeed', 'splits', 'route', 'clean', 'verified', 'status',
  'newBest', 'durable', 'ghostStored', 'falls', 'assists', 'resets', 'speedTrace', 'peakTick', 'losses', 'delta'].map(key => [key, result[key]]));

test('both rates yield before checking and commit the same clean result as synchronous verification', async () => {
  for (const hz of [66, 100]) {
    const f = fixture(hz), gate = firstYield(), store = new RunStore(memory());
    let factoryCalls = 0;
    const run = new RunTracker({identity: f.identity, store, simulationFactory: () => { factoryCalls++; return f.factory(); },
      verificationMode: 'async', verificationOptions: {chunkTicks: 16, schedule: gate.schedule}});
    const sim = finish(f, run), pending = run.whenVerified(), exported = validateReplay(run.exportReplay(), f.identity);
    assert.equal(run.finished, true); assert.equal(run.status, 'verifying'); assert.equal(run.result, null);
    assert.equal(run.snapshot().clean, false); assert.equal(run.snapshot().verifying, true);
    assert.deepEqual(run.snapshot().verificationProgress, {tick: 0, total: sim.state.tick, fraction: 0});
    assert.equal(factoryCalls, 0); assert.equal(store.get(f.identity), null);
    assert.equal(exported.complete, true); assert.equal(exported.final.done, true);
    sim.state.position[0] += 500; // Live presentation/state cannot change the finished recording.
    assert.deepEqual(JSON.parse(run.exportReplay()), exported);
    gate.release(); const result = await pending;
    assert.equal(result.clean, true); assert.equal(result.verification.ok, true); assert.equal(factoryCalls, 1);
    assert.ok(gate.calls > 2, 'verification must use multiple bounded cooperative slices');
    assert.equal(run.snapshot().verifying, false); assert.equal(run.snapshot().verificationProgress.fraction, 1);
    assert.equal(store.get(f.identity).ticks, exported.ticks);
    const sync = new RunTracker({identity: f.identity, store: new RunStore(memory()), simulationFactory: f.factory});
    finish(f, sync); assert.deepEqual(facts(result), facts(sync.result));
    assert.equal(hashData(store.getReplay(f.identity)), hashData(sync.replay));
  }
});

test('post-finish focus changes do not alter eligibility; a pre-finish pause remains assisted', async () => {
  const f = fixture(), gate = firstYield();
  const run = new RunTracker({identity: f.identity, store: new RunStore(memory()), simulationFactory: f.factory,
    verificationMode: 'async', verificationOptions: {schedule: gate.schedule}});
  finish(f, run); const ticks = run.ticks;
  run.pause('Finished dialog released pointer lock'); run.assist('Late focus loss'); run.invalidate('Late signal');
  run.update(input, {...f.factory().state, tick: ticks + 1});
  assert.equal(run.assists, 0); assert.equal(run.invalidReason, ''); assert.equal(run.ticks, ticks);
  gate.release(); assert.equal((await run.whenVerified()).clean, true);
  let attempted = false;
  const assisted = new RunTracker({identity: f.identity, store: new RunStore(memory()), simulationFactory: () => { attempted = true; return f.factory(); }, verificationMode: 'async'});
  finish(f, assisted, (tick, tracker) => { if (tick === 20) tracker.pause('Focus lost during the run'); });
  const result = await assisted.whenVerified();
  assert.equal(attempted, false); assert.equal(result.status, 'assisted'); assert.equal(result.clean, false);
  assert.equal(assisted.store.get(f.identity), null); assert.equal(assisted.verifying, false);
});

test('cancellation settles immediately, retains complete inputs and never replaces an existing PB', async () => {
  const f = fixture(), store = new RunStore(memory()), previous = new RunTracker({identity: f.identity, store, simulationFactory: f.factory});
  finish(f, previous); const best = store.export(), gate = firstYield();
  const run = new RunTracker({identity: f.identity, store, simulationFactory: f.factory, verificationMode: 'async', verificationOptions: {schedule: gate.schedule}});
  finish(f, run); const pending = run.whenVerified(), recording = run.exportReplay();
  assert.equal(run.cancelVerification('Player cancelled the check'), true);
  const result = await pending;
  assert.equal(result.status, 'invalid'); assert.equal(result.verified, false); assert.equal(result.clean, false);
  assert.equal(result.verification.cancelled, true); assert.match(result.reason, /cancelled.*Player cancelled/i);
  assert.equal(run.exportReplay(), recording); assert.equal(JSON.parse(recording).complete, true);
  assert.equal(store.export(), best); assert.equal(run.cancelVerification(), false);
  gate.release(); await Promise.resolve(); await Promise.resolve();
  assert.equal(store.export(), best); assert.equal(run.result, result);
});

test('reset supersedes a pending run and stale completion cannot write or replace a newer result', async () => {
  const f = fixture(), store = new RunStore(memory()), releases = [];
  let calls = 0, saves = 0;
  const originalSave = store.save.bind(store); store.save = (...args) => { saves++; return originalSave(...args); };
  const schedule = () => ++calls <= 2 ? new Promise(resolve => releases.push(resolve)) : Promise.resolve();
  const run = new RunTracker({identity: f.identity, store, simulationFactory: f.factory, verificationMode: 'async', verificationOptions: {schedule, chunkTicks: 16}});
  finish(f, run); const stale = run.whenVerified(), previousReplay = JSON.parse(run.exportReplay());
  finish(f, run); const current = run.whenVerified();
  assert.equal(await stale, null); assert.equal(run.status, 'verifying'); assert.equal(store.get(f.identity), null);
  assert.deepEqual(run.previousReplay, previousReplay);
  releases[1](); const result = await current;
  assert.equal(result.clean, true); assert.equal(result.resets, 1); assert.equal(saves, 1);
  releases[0](); await Promise.resolve(); await Promise.resolve();
  assert.equal(run.result, result); assert.equal(run.status, 'finished'); assert.equal(saves, 1);
});

test('course and rate replacement cannot commit the cancelled tracker into the shared PB store', async () => {
  const first = fixture(66, 'old-course'), next = fixture(100, 'new-course'), store = new RunStore(memory()), gate = firstYield();
  const old = new RunTracker({identity: first.identity, store, simulationFactory: first.factory, verificationMode: 'async', verificationOptions: {schedule: gate.schedule}});
  finish(first, old); const pending = old.whenVerified(); old.cancelVerification('Course or tick rate changed');
  const replacement = new RunTracker({identity: next.identity, store, simulationFactory: next.factory, verificationMode: 'async', verificationOptions: {schedule: () => Promise.resolve()}});
  finish(next, replacement); const result = await replacement.whenVerified();
  gate.release(); await pending; await Promise.resolve();
  assert.equal(result.clean, true); assert.equal(store.get(first.identity), null);
  assert.equal(store.list().length, 1); assert.equal(store.get(next.identity).identity.hz, 100);
});

test('the factory and authoritative recording are captured before a yielding check', async () => {
  const f = fixture(), gate = firstYield(), store = new RunStore(memory());
  const run = new RunTracker({identity: f.identity, store, simulationFactory: f.factory, verificationMode: 'async', verificationOptions: {schedule: gate.schedule}});
  finish(f, run); const original = JSON.parse(run.exportReplay());
  run.simulationFactory = () => { throw Error('Replacement factory must not be used for the completed run'); };
  run.replay.frames[0][2] = 1; run.replay.samples[1][1] += 200;
  gate.release(); const result = await run.whenVerified();
  assert.equal(result.clean, true); assert.deepEqual(run.replay, original); assert.deepEqual(store.getReplay(f.identity), original);
  assert.equal(verifyReplay(store.getReplay(f.identity), f.factory, f.identity).ok, true);
});

test('cancellation queued at the final authoritative step wins before a successful verifier can save', async () => {
  const f = fixture(), store = new RunStore(memory()); let run;
  const factory = () => {
    const sim = f.factory(), step = sim.step.bind(sim);
    return {state: sim.state, step(value) { const state = step(value); if (state.done) queueMicrotask(() => run.cancelVerification('Cancelled at final slice')); return state; }};
  };
  run = new RunTracker({identity: f.identity, store, simulationFactory: factory, verificationMode: 'async', verificationOptions: {schedule: () => Promise.resolve(), chunkTicks: 1000}});
  finish(f, run); const result = await run.whenVerified();
  assert.equal(result.clean, false); assert.equal(result.verification.cancelled, true); assert.equal(store.get(f.identity), null);
});

test('divergence, verifier errors and unavailable factories fail closed; blocked storage remains visible after exact success', async () => {
  const f = fixture();
  for (const factory of [() => createSimulation(f.course, {...f.options, launch: 651}), () => { throw Error('Fixture verifier failed'); }, undefined]) {
    const store = new RunStore(memory()), run = new RunTracker({identity: f.identity, store, simulationFactory: factory, verificationMode: 'async', verificationOptions: {schedule: () => Promise.resolve()}});
    finish(f, run); const result = await run.whenVerified();
    assert.equal(result.clean, false); assert.equal(result.status, 'invalid'); assert.equal(result.verification.ok, false); assert.equal(store.get(f.identity), null);
  }
  const blocked = new RunStore({getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); }});
  const run = new RunTracker({identity: f.identity, store: blocked, simulationFactory: f.factory, verificationMode: 'async', verificationOptions: {schedule: () => Promise.resolve()}});
  finish(f, run); const result = await run.whenVerified();
  assert.equal(result.clean, true); assert.equal(result.newBest, true); assert.equal(result.durable, false);
  assert.match(run.storageWarning, /blocked|full/); assert.ok(blocked.get(f.identity));
});
