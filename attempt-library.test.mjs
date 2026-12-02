import test from 'node:test';
import assert from 'node:assert/strict';
import {compileCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {ReplayRecorder} from './replay.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {captureAttempt,normalizeAttempt,boundAttempts,readAttemptRecords,exposeAttempt,ATTEMPT_LIMITS} from './attempt-library-model.mjs';
import {openAttemptLibrary} from './attempt-library.mjs';

function fixture(index=0,{ticks=12,mode='standard',name='Attempt test '+index}={}){
  const course={version:2,id:'attempt-test-'+index,name,theme:1,mode,launch:1000,stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false}],objects:[]};
  const compiled=compileCourse(course),options={hz:66,launch:1000},identity=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:66,settings:options}),sim=createSimulation(compiled,options),recorder=new ReplayRecorder(identity,{initialState:sim.state});
  let maxSpeed=1000;for(let i=0;i<ticks&&!sim.state.done;i++){const input={strafe:0,yaw:sim.state.yaw,pitch:0};sim.step(input);recorder.record(input,sim.state);maxSpeed=Math.max(maxSpeed,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));}
  return {course,replay:recorder.finish(sim.state),run:{status:sim.state.done?'finished':'running',maxSpeed},savedAt:1000+index};
}

test('attempt capture detaches exact course/input data and keeps source status separate',()=>{
  const source=fixture(),captured=captureAttempt(source),before=exposeAttempt(captured);
  assert.equal(captured.status,'incomplete');assert.equal(captured.peakSource,'run-observation');assert.equal(before.bundle.context.competitiveEligibility,'not-established-by-playback');
  source.course.name='Changed later';source.replay.frames[0][4]+=1;source.run.maxSpeed=0;
  assert.deepEqual(exposeAttempt(captured),before);
  before.bundle.course.name='Mutated output';assert.notEqual(exposeAttempt(captured).bundle.course.name,'Mutated output');
});
test('assisted and invalid observations take precedence over a reached finish',()=>{
  const finish=fixture(1,{ticks:150});assert.equal(finish.replay.final.done,true);assert.equal(captureAttempt(finish).status,'finished');
  assert.equal(captureAttempt({...finish,run:{status:'assisted',assistReasons:['Pause']}}).status,'assisted');
  assert.equal(captureAttempt({...finish,run:{status:'invalid',invalidReason:'Movement limit'}}).status,'invalid');
  assert.equal(captureAttempt(fixture(2,{mode:'lab'})).status,'assisted');
  const exhausted=structuredClone(finish);exhausted.replay.complete=false;exhausted.replay.reason='Recording limit';
  const captured=captureAttempt(exhausted);assert.equal(captured.status,'invalid');assert.equal(exposeAttempt(captured).playbackAvailable,false);
});
test('repeated captures deduplicate conservatively without losing an assisted label',()=>{
  const source=fixture(3,{ticks:150}),old=captureAttempt({...source,savedAt:100,run:{status:'assisted',assistReasons:['Paused']}}),recent=captureAttempt({...source,savedAt:200});
  assert.equal(old.id,recent.id);const bounded=boundAttempts([recent,old]);assert.equal(bounded.records.length,1);assert.equal(bounded.records[0].savedAt,200);assert.equal(bounded.records[0].status,'assisted');
  assert.equal(exposeAttempt(bounded.records[0]).bundle.context.status,'assisted');
});
test('recent summary and UTF-8 payload bounds evict old payloads first',()=>{
  const input=Array.from({length:15},(_,i)=>captureAttempt(fixture(i))),before=input.map(record=>record.bundleJSON);
  const bounded=boundAttempts(input,{byteBudget:input.at(-1).recordingBytes*2+1});
  assert.equal(bounded.records.length,ATTEMPT_LIMITS.entries);assert.equal(bounded.droppedSummaries,3);assert.ok(bounded.droppedRecordings>=9);assert.ok(bounded.recordingBytes<=input.at(-1).recordingBytes*2+1);
  assert.ok(bounded.records[0].bundleJSON);assert.equal(bounded.records.at(-1).bundleJSON,null);assert.deepEqual(input.map(record=>record.bundleJSON),before);
  assert.deepEqual(bounded.records.map(record=>record.savedAt),[1014,1013,1012,1011,1010,1009,1008,1007,1006,1005,1004,1003]);
  const unicode=captureAttempt(fixture(20,{name:'滑道 · 流水'}));assert.ok(unicode.recordingBytes>unicode.bundleJSON.length);assert.equal(unicode.recordingBytes,new TextEncoder().encode(unicode.bundleJSON).byteLength);
});
test('damaged payloads preserve summaries while invalid identities are discarded',()=>{
  const valid=captureAttempt(fixture()),broken={...valid,bundleJSON:'{'},result=normalizeAttempt(broken);
  assert.equal(result.record.bundleJSON,null);assert.match(result.warning,/damaged/);assert.throws(()=>normalizeAttempt(broken,{salvage:false}));
  const invalid=structuredClone(valid);invalid.identity.hz=100;
  const loaded=readAttemptRecords([invalid,valid]);assert.equal(loaded.records.length,1);assert.match(loaded.warning,/invalid/);
  assert.throws(()=>captureAttempt({...fixture(),course:null}),/course/);
  assert.throws(()=>captureAttempt({...fixture(),savedAt:Infinity}),/time/);
});
test('memory fallback is bounded, detached, queued and does not access PB storage',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let storageAccess=0;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){storageAccess++;throw Error('PB storage must not be accessed');}});
  try{
    const library=await openAttemptLibrary({indexedDB:null});assert.equal(library.status.mode,'memory');
    const captures=[captureAttempt(fixture(4)),captureAttempt(fixture(5)),captureAttempt(fixture(6))];
    const writes=captures.map(record=>library.put(record));const rows=await library.list();assert.equal(rows.length,3);assert.equal(rows[0].id,captures[2].id);
    for(const result of await Promise.all(writes)){assert.equal(result.ok,true);assert.equal(result.durable,false);assert.match(result.warning,/page session/);}
    rows[0].label='External change';assert.notEqual((await library.get(rows[0].id)).label,'External change');
    const detached=captureAttempt(fixture(7)),write=library.put(detached);detached.status='invalid';await write;assert.equal((await library.get(detached.id)).status,'incomplete');await library.remove(detached.id);
    assert.equal((await library.put({...captures[0],ticks:NaN})).ok,false);
    library.close();await library.reopen();assert.equal((await library.list()).length,3);
    await library.remove(captures[1].id);assert.equal((await library.list()).length,2);await library.clear();assert.equal((await library.list()).length,0);assert.equal(storageAccess,0);
  }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});
test('blocked or unresponsive IndexedDB opening falls back without hanging the game',async()=>{
  const blocked=await openAttemptLibrary({indexedDB:{open(){throw Object.assign(Error('Blocked'),{name:'SecurityError'});}}});assert.equal(blocked.status.mode,'memory');
  const unavailable=await openAttemptLibrary({indexedDB:{open(){return {};}} ,openTimeoutMs:100});assert.equal(unavailable.status.mode,'memory');assert.match(unavailable.status.warning,/did not respond/);
});
