import test from 'node:test';
import assert from 'node:assert/strict';
import {ReplayRecorder,REPLAY_LIMITS,validateReplay,verifyReplay,verifyReplayAsync,stateFingerprint} from './replay.mjs';
import {makeRunIdentity,RunStore,RunTracker} from './run-system.mjs';
import {captureAttempt,exposeAttempt,normalizeAttempt} from './attempt-library-model.mjs';
import {parseReplayBundle} from './replay-session.mjs';

// This frozen simulation is a recorder-contract fixture, not movement or course
// completion evidence. It deliberately produces more discrete events than a
// normal short course and remains independent of changing physics versions.
const course={version:2,id:'event-boundary-fixture',name:'Recording contract fixture',theme:1,mode:'standard',launch:100,
  stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false}],objects:[]};
const hz=66,identity=makeRunIdentity({course,physicsVersion:'recording-contract-fixture-1',hz,settings:{fixture:true}});
const input=Object.freeze({forward:0,strafe:0,jump:false,yaw:0,pitch:0});
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value)};};

function factoryFor({finishAt=REPLAY_LIMITS.events,extraFinishEvent=false,startTick=0,eventsUntil=Infinity}={}){
  return ()=>{
    const state={tick:startTick,time:startTick/hz,position:[0,1000,0],velocity:[0,0,-100],yaw:0,pitch:0,
      contact:'AIR',normal:[0,0,0],surface:'surf',falls:0,teleports:0,assisted:false,done:false,invalid:false,events:[]};
    return {state,step(){
      if(state.done)return state;
      state.tick++;state.time=state.tick/hz;state.position[2]--;
      const tick=state.tick-startTick;state.done=tick===finishAt;
      state.events=tick<=eventsUntil?[{type:state.done&&!extraFinishEvent?'finish':'checkpoint',id:'event-'+tick}]:[];
      if(state.done&&extraFinishEvent)state.events.push({type:'finish',id:'finish'});
      return state;
    }};
  };
}

function record(factory,{ticks,recorderOptions={}}={}){
  const sim=factory(),recorder=new ReplayRecorder(identity,{initialState:sim.state,...recorderOptions});
  let failures=0;
  for(let tick=0;tick<(ticks??REPLAY_LIMITS.events+1)&&!sim.state.done;tick++){
    sim.step(input);if(!recorder.record(input,sim.state))failures++;
  }
  return {sim,recorder,replay:recorder.finish(sim.state),failures};
}

test('a finish immediately below and exactly at the event budget stays fully verifiable',async()=>{
  for(const count of [REPLAY_LIMITS.events-1,REPLAY_LIMITS.events]){
    const factory=factoryFor({finishAt:count}),{replay,failures}=record(factory);
    assert.equal(failures,0);assert.equal(replay.complete,true);assert.equal(replay.events.length,count);
    assert.equal(replay.events.at(-1).type,'finish');assert.equal(replay.final.done,true);
    assert.equal(verifyReplay(replay,factory,identity).ok,true);
    assert.equal((await verifyReplayAsync(replay,factory,identity,{schedule:()=>Promise.resolve()})).ok,true);
  }
});

test('the first omitted event fails closed, including two events in the final tick',()=>{
  for(const configuration of [{finishAt:REPLAY_LIMITS.events+1},{finishAt:REPLAY_LIMITS.events,extraFinishEvent:true}]){
    const factory=factoryFor(configuration),{replay,recorder,failures}=record(factory);
    assert.equal(failures,1);assert.equal(replay.complete,false);assert.match(replay.reason,/event limit.*unavailable/);
    assert.equal(replay.events.length,REPLAY_LIMITS.events);assert.equal(recorder.events.length,REPLAY_LIMITS.events);
    assert.equal(replay.events.some(event=>event.type==='finish'),false);assert.equal(replay.final.done,true);
    assert.doesNotThrow(()=>validateReplay(replay));assert.equal(verifyReplay(replay,factory).ok,false);
  }
});

test('imported completion flags cannot hide independently observed event overflow',async()=>{
  for(const extraFinishEvent of [false,true]){
    const factory=factoryFor({finishAt:REPLAY_LIMITS.events+(extraFinishEvent?0:1),extraFinishEvent});
    const {replay}=record(factory);replay.complete=true;replay.reason='';
    const sync=verifyReplay(replay,factory),asyncResult=await verifyReplayAsync(replay,factory,identity,{schedule:()=>Promise.resolve()});
    assert.deepEqual(asyncResult,sync);assert.equal(sync.ok,false);assert.match(sync.reason,/event count.*limit/);
    assert.equal(sync.tick,replay.ticks);
  }
});

test('near-budget imported event deletion, reordering and forged finish are rejected',()=>{
  const factory=factoryFor(),{replay}=record(factory);
  for(const change of [
    value=>value.events.pop(),
    value=>{const last=value.events.length-1;[value.events[last-1],value.events[last]]=[value.events[last],value.events[last-1]];},
    value=>{value.events.at(-1).id='forged-finish';},
  ]){
    const altered=structuredClone(replay);change(altered);
    const result=verifyReplay(altered,factory);assert.equal(result.ok,false);assert.match(result.reason,/event timeline/);
  }
  // Reaching the maximum is not itself exhaustion if no additional recorded
  // event occurs; ordinary retained input can continue within the time budget.
  const quiet=factoryFor({finishAt:Infinity,eventsUntil:REPLAY_LIMITS.events});
  const continued=record(quiet,{ticks:REPLAY_LIMITS.events+8}).replay;
  assert.equal(continued.complete,true);assert.equal(continued.final.done,false);
  assert.equal(verifyReplay(continued,quiet).ok,true);
});

test('limit exhaustion preserves a structurally coherent prefix after the live state advances',()=>{
  for(const scenario of [
    {factory:factoryFor({finishAt:Infinity,startTick:20}),options:{},ticks:REPLAY_LIMITS.events+9,retained:REPLAY_LIMITS.events+1,reason:/event/},
    {factory:factoryFor({finishAt:Infinity,startTick:20}),options:{maxSeconds:1},ticks:hz+9,retained:hz,reason:/duration/},
  ]){
    const {recorder,replay,sim}=record(scenario.factory,{ticks:scenario.ticks,recorderOptions:scenario.options});
    assert.equal(replay.complete,false);assert.match(replay.reason,scenario.reason);assert.equal(replay.ticks,scenario.retained);
    assert.equal(replay.final.tick,replay.startTick+replay.ticks);assert.ok(sim.state.tick>replay.final.tick);
    assert.equal(replay.checkpoints.at(-1).tick,replay.ticks);assert.equal(replay.checkpoints.at(-1).hash,stateFingerprint(replay.final));
    assert.equal(replay.samples.at(-1)[0],replay.ticks);assert.deepEqual(replay.samples.at(-1).slice(1,4),replay.final.position);
    assert.doesNotThrow(()=>validateReplay(JSON.stringify(replay)));assert.equal(verifyReplay(replay,scenario.factory).ok,false);
    assert.deepEqual(recorder.finish(sim.state),replay,'repeated export cannot replace the prefix with the later live state');
  }
});

test('an event-exhausted finish cannot save a PB and its retained prefix remains exportable',()=>{
  const factory=factoryFor({finishAt:REPLAY_LIMITS.events+1}),sim=factory(),store=new RunStore(memory());
  const run=new RunTracker({identity,store,simulationFactory:factory});run.reset(sim.state);
  while(!sim.state.done){sim.step(input);run.update(input,sim.state);}
  assert.equal(run.finished,true);assert.equal(run.status,'invalid');assert.equal(run.result.clean,false);
  assert.equal(run.result.newBest,false);assert.equal(store.get(identity),null);assert.match(run.invalidReason,/event limit/);
  const replay=JSON.parse(run.exportReplay());assert.equal(replay.complete,false);assert.equal(replay.events.length,REPLAY_LIMITS.events);
  assert.doesNotThrow(()=>validateReplay(replay));
});

test('attempt export preserves the unavailable-tail warning without offering playback',()=>{
  const factory=factoryFor({finishAt:Infinity}),{replay}=record(factory,{ticks:REPLAY_LIMITS.events+5});
  const attempt=captureAttempt({course,replay,savedAt:1000}),exposed=exposeAttempt(attempt);
  assert.equal(exposed.status,'invalid');assert.equal(exposed.recordingAvailable,true);assert.equal(exposed.playbackAvailable,false);
  assert.equal(exposed.recordingComplete,false);assert.match(exposed.reason,/event limit.*unavailable/);
  const bundle=parseReplayBundle(JSON.stringify(exposed.bundle));assert.equal(bundle.replay.complete,false);
  assert.equal(bundle.replay.final.tick,bundle.replay.ticks);assert.equal(bundle.context.competitiveEligibility,'not-established-by-playback');
  assert.deepEqual(normalizeAttempt(attempt,{salvage:false}).record,attempt);
});
