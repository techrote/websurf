import test from 'node:test';
import assert from 'node:assert/strict';
import {compileCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {ReplayRecorder,hashData} from './replay.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {makeReplayBundle} from './replay-session.mjs';
import {makeRaceHandoff,parseRaceHandoff,stageRaceReplay,readRaceReplay,verifyRaceReplay,raceTargetSummary,RACE_SESSION_KEY,RACE_HANDOFF_LIMIT} from './replay-race.mjs';

const runtime='race-target-test-runtime';
const memory=()=>{const data=new Map();return {data,getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,String(value))};};
function fixture({hz=66,ticks=200,context={status:'assisted',source:'Controller demonstration',label:'A learning reference'}}={}){
  // Omit the optional mode deliberately. A handoff must preserve the document's
  // original identity rather than silently inserting normalisation defaults.
  const course={version:2,id:'race-line-test',name:'Target line fixture',theme:1,launch:650,stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false,finishDepth:120}],objects:[]};
  const compiled=compileCourse(course),options={hz,launch:compiled.launch,gravity:800,killY:compiled.killY};
  const identity=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime:runtime}}),sim=createSimulation(compiled,options),recorder=new ReplayRecorder(identity,{initialState:sim.state});
  for(let i=0;i<ticks&&!sim.state.done;i++){const input={forward:0,strafe:0,jump:false,yaw:sim.state.yaw,pitch:0};sim.step(input);recorder.record(input,sim.state);}
  return makeReplayBundle({course,replay:recorder.finish(sim.state),context});
}

test('target handoff carries a detached exact course and conservative source context',()=>{
  const bundle=fixture(),handoff=makeRaceHandoff({bundle,source:'Imported recording'}),saved=structuredClone(handoff);
  bundle.course.name='Changed afterwards';bundle.replay.frames[0][4]=1;
  assert.deepEqual(handoff,saved);assert.equal(Object.hasOwn(handoff.bundle.course,'mode'),false);
  const summary=raceTargetSummary(handoff);assert.equal(summary.source,'Controller demonstration');assert.equal(summary.assisted,true);
  assert.equal(summary.finished,true);assert.match(summary.description,/assisted reference/);assert.equal(summary.competitiveEligibility,'not-established-by-playback');
  assert.equal(Object.hasOwn(handoff,'verified'),false);assert.deepEqual(parseRaceHandoff(JSON.stringify(handoff)),handoff);
});

test('one session handoff touches no other store and never starts a live run',async()=>{
  const storage=memory();storage.setItem('websurf-runs-v2','PB sentinel');storage.setItem('websurf-workshop','draft sentinel');
  const bundle=fixture(),result=stageRaceReplay({bundle,source:'Controller demonstration'},{storage});
  assert.deepEqual(result,{ok:true,href:'index.html?race=1',transport:'session',reason:''});
  assert.deepEqual([...storage.data.keys()],['websurf-runs-v2','websurf-workshop',RACE_SESSION_KEY]);
  assert.equal(storage.getItem('websurf-runs-v2'),'PB sentinel');assert.equal(storage.getItem('websurf-workshop'),'draft sentinel');
  const read=await readRaceReplay({search:'?race=1',storage});assert.equal(read.ok,true);assert.equal(read.requested,true);
  assert.deepEqual(read.handoff.bundle,bundle);assert.equal(Object.hasOwn(read,'autoplay'),false);
  assert.deepEqual(await readRaceReplay({search:'?course=loom',storage}),{requested:false,ok:false,handoff:null,reason:''});
});

test('blocked session storage falls back only to an identical durable existing attempt',async()=>{
  const bundle=fixture({context:{status:'assisted',source:'Local attempt',reason:'Focus lost'}}),id='attempt1-'+hashData(bundle.replay);
  const fallback={id,durable:true,playbackAvailable:true,bundle},blocked={setItem(){throw Error('Blocked');}};
  const result=stageRaceReplay({bundle,source:'Local attempt'},{storage:blocked,fallbackAttempt:fallback});
  assert.equal(result.ok,true);assert.equal(result.transport,'attempt');assert.equal(result.href,'index.html?race-attempt='+id);
  const read=await readRaceReplay({search:'?race-attempt='+id,storage:null,loadAttempt:async requested=>{assert.equal(requested,id);return fallback;}});
  assert.equal(read.ok,true);assert.equal(read.handoff.bundle.context.status,'assisted');assert.equal(read.handoff.bundle.context.reason,'Focus lost');
  for(const change of [entry=>{entry.durable=false;},entry=>{entry.playbackAvailable=false;},entry=>{entry.bundle.context.status='finished';},entry=>{entry.bundle.replay.frames[0][4]=1;}]){
    const altered=structuredClone(fallback);change(altered);
    const rejected=stageRaceReplay({bundle,source:'Local attempt'},{storage:null,fallbackAttempt:altered});
    assert.equal(rejected.ok,false);assert.match(rejected.reason,/recording remains open.*Export/);
  }
  assert.equal((await readRaceReplay({search:'?race-attempt='+id,storage:null,loadAttempt:async()=>({...fallback,id:'attempt1-0000000000000000'})})).ok,false);
});

test('malformed, stale, missing and exhausted target handoffs fail visibly',async()=>{
  const storage=memory();storage.setItem(RACE_SESSION_KEY,'{broken');
  assert.equal((await readRaceReplay({search:'?race=1',storage})).ok,false);
  assert.equal((await readRaceReplay({search:'?race=1',storage:null})).ok,false);
  assert.equal((await readRaceReplay({search:'?race=2',storage})).ok,false);
  assert.equal((await readRaceReplay({search:'?race=1&race-attempt=bad',storage})).ok,false);
  assert.equal((await readRaceReplay({search:'?race-attempt=bad',storage,loadAttempt:async()=>null})).ok,false);
  assert.throws(()=>parseRaceHandoff(' '.repeat(RACE_HANDOFF_LIMIT+1)),/size limit/);
  const bundle=fixture();bundle.replay.complete=false;bundle.replay.reason='Recording event limit reached';
  assert.equal(stageRaceReplay({bundle},{storage}).ok,false);assert.throws(()=>makeRaceHandoff({bundle}),/event limit/);
  const raw=fixture();raw.course=null;assert.throws(()=>makeRaceHandoff({bundle:raw}),/exact original course/);
});

test('both rates verify real inputs before creating a non-colliding ghost without PB access',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let storageAccess=0;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){storageAccess++;throw Error('No PB or draft access allowed');}});
  try{
    const identities=[];
    for(const hz of [66,100]){
      const handoff=makeRaceHandoff({bundle:fixture({hz}),source:'Controller demonstration'}),before=structuredClone(handoff);
      const result=await verifyRaceReplay(handoff,{numericRuntime:runtime,schedule:()=>Promise.resolve()});
      assert.equal(result.ok,true);assert.equal(result.verification.ok,true);assert.deepEqual(handoff,before);
      const target=result.target;identities.push(target.identity.key);assert.equal(target.options.hz,hz);assert.equal(target.hz,hz);
      assert.equal(target.assisted,true);assert.equal(Object.hasOwn(target.course,'mode'),false);assert.equal(hashData(target.course),target.identity.courseHash);
      assert.deepEqual(target.ghost.atTick(0).position,target.replay.initial.position);assert.equal(target.ghost.atTick(target.ticks+1),null);
      const fresh=createSimulation(target.compiled,target.options);assert.equal(fresh.state.tick,0);assert.equal(fresh.state.assisted,false,'source assistance must not alter the fresh player simulation');
      assert.equal(storageAccess,0);
    }
    assert.notEqual(identities[0],identities[1]);
  }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});

test('runtime mismatch, sample tampering and cancellation never expose a target ghost',async()=>{
  const handoff=makeRaceHandoff({bundle:fixture(),source:'Imported recording'});
  const differentRuntime=await verifyRaceReplay(handoff,{numericRuntime:'other-runtime'});assert.equal(differentRuntime.ok,false);assert.equal(differentRuntime.target,null);assert.match(differentRuntime.reason,/runtime settings/);
  const damaged=structuredClone(handoff);damaged.bundle.replay.samples[1][1]+=20;
  const divergence=await verifyRaceReplay(damaged,{numericRuntime:runtime,schedule:()=>Promise.resolve()});assert.equal(divergence.ok,false);assert.equal(divergence.target,null);assert.match(divergence.reason,/differs/);
  const controller=new AbortController();let progress=0;
  const cancelled=await verifyRaceReplay(handoff,{numericRuntime:runtime,signal:controller.signal,chunkTicks:1,schedule:async()=>controller.abort(),onProgress:()=>progress++});
  assert.equal(cancelled.ok,false);assert.equal(cancelled.cancelled,true);assert.equal(cancelled.target,null);assert.ok(progress>=2);
});

test('unfinished prefixes retain their scope and exact course practice policy',async()=>{
  const unfinished=makeRaceHandoff({bundle:fixture({ticks:12,context:{status:'incomplete',label:'First transfer'}}),source:'Local attempt'});
  const result=await verifyRaceReplay(unfinished,{numericRuntime:runtime});assert.equal(result.ok,true);assert.equal(result.target.finished,false);assert.equal(result.target.ticks,12);assert.match(result.target.description,/unfinished reference/);
  const assisted=structuredClone(unfinished);assisted.bundle.context.status='assisted';
  assert.equal(raceTargetSummary(assisted).assisted,true);assert.equal(raceTargetSummary(assisted).finished,false);assert.match(raceTargetSummary(assisted).description,/assisted.*unfinished/);
  const practice=structuredClone(unfinished);practice.bundle.course.runPolicy='practice';
  assert.equal(raceTargetSummary(practice).assisted,true,'source policy is displayed independently of playback');
  assert.equal((await verifyRaceReplay(practice,{numericRuntime:runtime})).ok,false,'changing the course policy cannot preserve replay identity');
});
