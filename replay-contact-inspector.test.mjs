import test from 'node:test';
import assert from 'node:assert/strict';
import {getCourse, compileCourse} from './courses.mjs';
import {createSimulation, PHYSICS_VERSION} from './simulation.mjs';
import {createLabExperiment} from './lab-experiments.mjs';
import {ReplayRecorder, stateFingerprint} from './replay.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {inspectReplayContacts, contactComponents, contactInspectionCSV, REPLAY_CONTACT_LIMITS} from './replay-contact-inspector.mjs';

function recordCourse(hz = 66, ticks = 100) {
  const course = getCourse(0), compiled = compileCourse(course), options = {hz, launch: course.launch};
  const identity = makeRunIdentity({course, physicsVersion: PHYSICS_VERSION, hz, settings: options}), simulation = createSimulation(compiled, options);
  const recorder = new ReplayRecorder(identity, {initialState: simulation.state}), history = [];
  for (let tick = 0; tick < ticks; tick++) { const input = {strafe: 1, yaw: simulation.state.yaw}; simulation.step(input); recorder.record(input, simulation.state); history.push(stateFingerprint(simulation.state)); }
  return {replay: recorder.finish(simulation.state), identity, history, factory: trace => createSimulation(compiled, {...options, trace})};
}
const immediate = () => Promise.resolve();

test('a verified course window contains exact detached solver observations at both rates', async () => {
  for (const hz of [66, 100]) {
    const recorded = recordCourse(hz), before = structuredClone(recorded.replay);
    const result = await inspectReplayContacts(recorded.replay, () => recorded.factory(true), recorded.identity, {tick: 80, radiusTicks: 16, schedule: immediate});
    assert.equal(result.ok, true); assert.equal(result.inspection.rows.length, 33); assert.ok(result.inspection.totals.contacts > 0);
    for (const row of result.inspection.rows) assert.equal(stateFingerprint(row.state), recorded.history[row.replayTick - 1]);
    assert.deepEqual(recorded.replay, before);
    const first = result.inspection.rows.find(row => row.contacts.length), later = result.inspection.rows.filter(row => row.contacts.length).at(-1);
    const original = structuredClone(later.contacts); first.contacts[0].normal[0] = 999; assert.deepEqual(later.contacts, original);
  }
});

test('moving-surface contact decomposition uses relative velocity and retains exact surface motion', async () => {
  const hz = 100, initial = createLabExperiment('carrier', {hz, trace: true});
  const identity = makeRunIdentity({course: {id: 'carrier-fixture'}, physicsVersion: PHYSICS_VERSION, hz, settings: {fixture: 'carrier'}});
  const recorder = new ReplayRecorder(identity, {initialState: initial.sim.state});
  for (let tick = 1; tick <= 100; tick++) { const input = initial.script(tick, initial.sim.state); initial.sim.step(input); recorder.record(input, initial.sim.state); }
  const result = await inspectReplayContacts(recorder.finish(initial.sim.state), () => createLabExperiment('carrier', {hz, trace: true}).sim, identity, {tick: 40, radiusTicks: 5, schedule: immediate});
  assert.equal(result.ok, true); const contact = result.inspection.rows.flatMap(row => row.contacts).find(contact => Math.hypot(...contact.bodyVelocity) > 1); assert.ok(contact);
  const components = contactComponents(contact); assert.ok(components.surfaceSpeed > 1);
  assert.deepEqual(components.relativeIn, contact.incoming.map((value, i) => value - contact.bodyVelocity[i]));
  assert.ok(components.relativeNormalIn < 0); assert.ok(components.relativeNormalOut >= -1e-6);
  const csv = contactInspectionCSV(result.inspection); assert.match(csv, /relative_tangent_in/); assert.match(csv, /carrier/); assert.match(csv, /websurf-surf-renaissance-/);
});

test('tampered, cancelled, missing-trace and out-of-range requests discard all partial contacts', async () => {
  const recorded = recordCourse(), bad = structuredClone(recorded.replay); bad.frames[0][4] += .01;
  const tampered = await inspectReplayContacts(bad, () => recorded.factory(true), recorded.identity, {tick: 50, schedule: immediate});
  assert.equal(tampered.ok, false); assert.equal(tampered.inspection, null);
  const controller = new AbortController();
  const cancelled = await inspectReplayContacts(recorded.replay, () => recorded.factory(true), recorded.identity, {tick: 10, chunkTicks: 5, signal: controller.signal, schedule: async () => controller.abort()});
  assert.equal(cancelled.ok, false); assert.equal(cancelled.verification.cancelled, true); assert.equal(cancelled.inspection, null);
  for (const options of [{tick: -1}, {tick: 101}, {tick: .5}, {tick: 1, radiusTicks: 33}]) assert.equal((await inspectReplayContacts(recorded.replay, () => recorded.factory(true), recorded.identity, options)).ok, false);
  assert.match((await inspectReplayContacts(recorded.replay, () => recorded.factory(false), recorded.identity)).verification.reason, /trace/);
});

test('observation budgets are explicit and cannot grow with duplicate trace records', async () => {
  const recorded = recordCourse(66, 100);
  const factory = () => {
    const simulation = recorded.factory(true), step = simulation.step;
    simulation.step = input => {
      const result = step(input), contact = result.trace.contacts[0];
      if (contact) { result.trace.contacts = Array.from({length: 256}, () => structuredClone(contact)); result.trace.omitted.contacts = 7; }
      return result;
    };
    return simulation;
  };
  const result = await inspectReplayContacts(recorded.replay, factory, recorded.identity, {tick: 65, radiusTicks: 32, schedule: immediate});
  assert.equal(result.ok, true); assert.equal(result.inspection.rows.length, REPLAY_CONTACT_LIMITS.rows);
  assert.equal(result.inspection.totals.contacts, REPLAY_CONTACT_LIMITS.contacts); assert.ok(result.inspection.totals.omitted.contacts > 0);
  assert.equal(result.inspection.rows.reduce((sum, row) => sum + row.omitted.contacts, 0), result.inspection.totals.omitted.contacts);
});

test('contact components reject nonphysical normals and describe tangent retention', () => {
  const components = contactComponents({normal: [0, 1, 0], incoming: [100, -20, 400], outgoing: [100, 0, 400], bodyVelocity: [50, 0, 0]});
  assert.equal(components.relativeNormalIn, -20); assert.equal(components.relativeNormalOut, 0); assert.equal(components.tangentChange, 0); assert.equal(components.horizontalChange, 0);
  assert.throws(() => contactComponents({normal: [0, 2, 0], incoming: [0, 0, 0], outgoing: [0, 0, 0], bodyVelocity: [0, 0, 0]}), /unit/);
});
