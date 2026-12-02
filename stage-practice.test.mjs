import test from 'node:test';
import assert from 'node:assert/strict';
import {getCourse, compileCourse} from './courses.mjs';
import {makeStagePractice, cleanRunsAllowed} from './stage-practice.mjs';
import {createSimulation, PHYSICS_VERSION} from './simulation.mjs';
import {makeRunIdentity, createRunTracker, createRunStore} from './run-system.mjs';
import {verifyReplay, ReplayRecorder} from './replay.mjs';
import {stageEntryPose} from './scene-compiler.mjs';
import {normalizeDocument} from './map-schema.mjs';

test('practice changes only entry metadata and preserves original geometry/topology', () => {
  const source = getCourse(13), before = structuredClone(source), practice = makeStagePractice(source, {stage: 1, side: -1, speed: 950});
  assert.deepEqual(source, before); assert.deepEqual(practice.stages, source.stages); assert.deepEqual(practice.stageProperties, source.stageProperties); assert.deepEqual(practice.objects, source.objects);
  assert.deepEqual(compileCourse(practice).objects, compileCourse(source).objects);
  const pose = stageEntryPose(source.stages[1], source.theme, source.stageProperties[1], {side: -1});
  assert.deepEqual(practice.spawn, pose.position); assert.equal(practice.yaw, pose.yaw); assert.equal(practice.launch, 950);
  assert.equal(cleanRunsAllowed(source), true); assert.equal(cleanRunsAllowed(practice), false); assert.equal(cleanRunsAllowed(getCourse(16)), false);
  assert.deepEqual(normalizeDocument(JSON.parse(JSON.stringify(practice))), practice);
});

test('practice identities and authoritative input reconstruction remain separate at both tick rates', () => {
  for (const hz of [66, 100]) {
    const source = getCourse(9), course = makeStagePractice(source, {stage: 1, speed: 800}), compiled = compileCourse(course), options = {hz, launch: compiled.launch, gravity: 800, killY: compiled.killY};
    const identity = makeRunIdentity({course, physicsVersion: PHYSICS_VERSION, hz, settings: options});
    assert.notEqual(identity.key, makeRunIdentity({course: source, physicsVersion: PHYSICS_VERSION, hz, settings: options}).key);
    const simulation = createSimulation(compiled, options), recorder = new ReplayRecorder(identity, {initialState: simulation.state});
    for (let tick = 0; tick < 45; tick++) { const input = {yaw: simulation.state.yaw, forward: .2, strafe: .1}; simulation.step(input); recorder.record(input, simulation.state); }
    assert.equal(verifyReplay(recorder.finish(simulation.state), () => createSimulation(compiled, options), identity).ok, true);
  }
});

test('a practice finish remains assisted and never enters clean PB storage', () => {
  const source = getCourse(0); source.stages[0][4] = 200; source.stageProperties[0].finishDepth = 50;
  const course = makeStagePractice(source, {speed: 650}), compiled = compileCourse(course), options = {hz: 66, launch: compiled.launch, gravity: 800, killY: compiled.killY};
  const identity = makeRunIdentity({course, physicsVersion: PHYSICS_VERSION, hz: 66, settings: options}), store = createRunStore(null), simulation = createSimulation(compiled, options);
  const run = createRunTracker({identity, store, simulationFactory: () => createSimulation(compiled, options), ranked: cleanRunsAllowed(course)}); run.reset(simulation.state); run.assist('Section practice');
  for (let tick = 0; tick < 100 && !simulation.state.done; tick++) {const input = {yaw: simulation.state.yaw}; simulation.step(input); run.update(input, simulation.state);}
  assert.equal(simulation.state.done, true); assert.equal(run.result.clean, false); assert.equal(run.result.status, 'assisted'); assert.deepEqual(store.list(), []);
});

test('practice validates stage/face/speed and retains LAB mechanical boundaries', () => {
  for (const options of [{stage: -1}, {stage: 1.2}, {stage: 1000}, {side: 0}, {speed: NaN}, {speed: 2001}]) assert.throws(() => makeStagePractice(getCourse(0), options));
  const lab = makeStagePractice(getCourse(16)); assert.equal(lab.mode, 'lab'); assert.equal(lab.runPolicy, 'practice');
});
