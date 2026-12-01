import test from 'node:test';
import assert from 'node:assert/strict';
import {CLASSIC_MOVEMENT,normaliseMovementProfile,validateMovementProfile,gameSimulationOptions} from './movement-profile.mjs';
import {compileCourse,getCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {ReplayRecorder,validateRunIdentity,verifyReplay} from './replay.mjs';
import {makeReplayBundle} from './replay-session.mjs';
import {makeRaceHandoff,verifyRaceReplay} from './replay-race.mjs';
import {saveSettings,loadSettings} from './settings.mjs';

const runtime='movement-profile-test';
const course=getCourse('training-ridge'),compiled=compileCourse(course);
const makeID=options=>makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:options.hz,settings:{...options,numericRuntime:runtime}});
const custom=validateMovementProfile({...CLASSIC_MOVEMENT,gravity:600,airAcceleration:1,airSpeedCap:90});
test('Classic options and run identity remain exactly the historical shape at both tick rates',()=>{
  for(const hz of [66,100]) {
    const old={hz,launch:compiled.launch,gravity:800,killY:compiled.killY},stock=gameSimulationOptions(compiled,hz);
    assert.deepEqual(stock,old); assert.deepEqual(makeID(stock),makeID(old)); assert.equal(Object.hasOwn(makeID(stock),'movementProfile'),false);
    const a=createSimulation(compiled,old),b=createSimulation(compiled,stock);
    for(let i=0;i<120;i++){const input={strafe:i%3===0?1:-1,yaw:i*.002,forward:0};assert.deepEqual(a.step(input),b.step(input));}
  }
});
test('bounded profiles migrate safely and tampered identity is rejected',()=>{
  assert.deepEqual(normaliseMovementProfile({gravity:Infinity,airAcceleration:800}),{...CLASSIC_MOVEMENT,airAcceleration:500});
  assert.throws(()=>validateMovementProfile({...custom,gravity:9999}),/gravity/);
  assert.throws(()=>validateMovementProfile({...custom,arbitrary:1}),/Invalid/);
  const options=gameSimulationOptions(compiled,66,custom),identity=makeID(options);
  assert.notEqual(identity.key,makeID(gameSimulationOptions(compiled,66)).key);
  assert.deepEqual(identity.movementProfile,custom);
  assert.throws(()=>validateRunIdentity({...identity,movementProfile:{...custom,gravity:700}}),/identity/);
  assert.throws(()=>createSimulation(compiled,{...options,gravity:800}),/gravity mismatch/);
  const storage={value:null,getItem(){return this.value},setItem(k,v){this.value=v}};
  saveSettings({tickRate:100,movementProfile:custom},storage);
  const loaded=loadSettings(storage).settings;assert.equal(loaded.tickRate,100);assert.deepEqual(loaded.movementProfile,custom);
});
test('actual movement changes and custom replay verifies and races through portable identity',async()=>{
  for(const hz of [66,100]) {
    const options=gameSimulationOptions(compiled,hz,custom),identity=makeID(options),a=createSimulation(compiled,options),b=createSimulation(compiled,gameSimulationOptions(compiled,hz));
    const recorder=new ReplayRecorder(identity,{initialState:a.state});
    for(let i=0;i<60&&!a.state.done;i++){const input={strafe:1,forward:0,yaw:.1,pitch:0};a.step(input);b.step(input);recorder.record(input,a.state);}
    assert.notDeepEqual(a.state.position,b.state.position);
    const replay=recorder.finish(a.state);
    assert.equal(verifyReplay(replay,()=>createSimulation(compiled,options),identity).ok,true);
    const bundle=makeReplayBundle({course,replay}),handoff=makeRaceHandoff({bundle,source:'Custom test'});
    const checked=await verifyRaceReplay(handoff,{numericRuntime:runtime,schedule:()=>Promise.resolve()});
    assert.equal(checked.ok,true,checked.reason);assert.deepEqual(checked.target.options.movementProfile,custom);
    assert.equal(checked.target.identity.key,identity.key);
  }
});
