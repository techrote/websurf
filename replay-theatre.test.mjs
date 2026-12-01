import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {ReplayRecorder,verifyReplay,verifyReplayAsync} from './replay.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {inspectReplay,compareAnalyses,ReplayTransport} from './replay-analysis.mjs';
import {makeReplayBundle,parseReplayBundle,stageTheatreReplay,readTheatreReplay,THEATRE_SESSION_KEY} from './replay-session.mjs';
import {normaliseSettings,saveSettings,loadSettings} from './settings.mjs';
import {getCourse,compileCourse} from './courses.mjs';
const scene={id:'theatre-line',spawn:[0,200,0],yaw:0,objects:[
  {kind:'split',id:'entry',pos:[0,200,-120],size:[500,500,20]},
  {kind:'checkpoint',id:'exit',pos:[0,200,-350],size:[500,500,20]},
  {kind:'finish',id:'finish',pos:[0,200,-650],size:[500,500,30]},
]};
const options={hz:66,launch:650,gravity:0};
const identity=makeRunIdentity({course:scene,physicsVersion:PHYSICS_VERSION,hz:66,settings:options});
const factory=()=>createSimulation(scene,options),neutral={forward:0,strafe:0,jump:false,yaw:0,pitch:0};
function record(make=factory,id=identity,inputs=()=>neutral,ticks=500){
  const sim=make(),recorder=new ReplayRecorder(id,{initialState:sim.state});
  for(let i=0;i<ticks&&!sim.state.done;i++){const input=inputs(i,sim);sim.step(input);recorder.record(input,sim.state);}
  return recorder.finish(sim.state);
}
const replay=record(),memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};};
const quick={chunkTicks:9,schedule:()=>Promise.resolve()};

test('yielding verification preserves exact integrity and copies observations',async()=>{
  let yields=0,states=0;
  const result=await verifyReplayAsync(replay,factory,identity,{chunkTicks:4,schedule:async()=>{yields++;},onState:state=>{states++;state.position[0]=1e6;state.velocity[1]=Infinity;}});
  assert.deepEqual(result,verifyReplay(replay,factory,identity));assert.ok(yields>1);assert.equal(states,replay.ticks+1);
  const corrupt=structuredClone(replay);corrupt.samples[2][1]+=1;
  assert.deepEqual(await verifyReplayAsync(corrupt,factory,identity,quick),verifyReplay(corrupt,factory,identity));
});

test('cancelled inspection discards partial analysis and reports the observed tick',async()=>{
  const controller=new AbortController();let slices=0;
  const result=await inspectReplay(replay,factory,identity,{chunkTicks:3,signal:controller.signal,schedule:async()=>{if(++slices===2)controller.abort();}});
  assert.equal(result.ok,false);assert.equal(result.analysis,null);assert.equal(result.verification.cancelled,true);assert.equal(result.verification.tick,6);
});

test('verified analysis reconstructs endpoints, exact splits, contact time and CSV',async()=>{
  const {ok,analysis:a}=await inspectReplay(replay,factory,identity,{...quick,labels:{entry:'First face'}});
  assert.ok(ok);assert.deepEqual(a.atTick(0).position,replay.initial.position);assert.deepEqual(a.atTick(a.ticks).position,replay.final.position);
  assert.equal(a.atTick(-1).replayTick,0);assert.equal(a.atTick(Infinity).replayTick,0);assert.equal(a.atTick(1e9).replayTick,a.ticks);
  assert.equal(a.splits[0].label,'First face');assert.equal(a.splits.at(-1).type,'finish');assert.equal(a.maxSpeed,650);assert.ok(Math.abs(a.meanSpeed-650)<1e-9);
  assert.ok(Math.abs(Object.values(a.contactSeconds).reduce((n,v)=>n+v,0)-a.duration)<1e-9);
  assert.match(a.toCSV(),/horizontal_speed/);assert.equal(a.toCSV().trim().split('\r\n').length,a.samples.length+1);
  assert.equal(a.summary().competitiveEligibility,'not-established-by-playback');assert.equal(replay.final.done,true);
});

test('input lookup respects run-length frame boundaries and full precision pitch',async()=>{
  const varying=record(factory,identity,i=>({...neutral,strafe:i<3?0:i<8?1:0,pitch:.01234567890123}));
  const {analysis:a}=await inspectReplay(varying,factory,identity,quick);
  assert.equal(a.inputAtTick(3).strafe,0);assert.equal(a.inputAtTick(4).strafe,1);assert.equal(a.inputAtTick(8).strafe,1);assert.equal(a.inputAtTick(9).strafe,0);
  assert.equal(a.inputAtTick(4).pitch,.01234567890123);
});

test('long recordings remain bounded while summaries use every verified tick',async()=>{
  const large={id:'long',spawn:[0,10000,0],objects:[],yaw:0},opts={hz:100,launch:700,gravity:0};
  const id=makeRunIdentity({course:large,physicsVersion:PHYSICS_VERSION,hz:100,settings:opts}),make=()=>createSimulation(large,opts);
  const r=record(make,id,()=>neutral,4000),{analysis:a}=await inspectReplay(r,make,id,{...quick,maxSamples:257});
  assert.ok(a.samples.length<=257);assert.equal(a.samples.at(-1).tick,4000);assert.equal(a.duration,40);assert.ok(Math.abs(a.distance-28000)<1e-6);
  assert.equal(a.meanSpeed,700);assert.deepEqual(a.atTick(4000).position,r.final.position);
});

test('teleport intervals snap and never display a path through the gap',async()=>{
  const portals={id:'portals',spawn:[0,200,0],yaw:0,objects:[
    {kind:'teleport',id:'portal',pos:[0,200,-160],size:[100,100,20],dest:[0,200,-600],arrival:90,velocityPolicy:'align'},
    {kind:'finish',id:'finish',pos:[-400,200,-600],size:[40,200,200]},
  ]};
  const id=makeRunIdentity({course:portals,physicsVersion:PHYSICS_VERSION,hz:66,settings:options}),make=()=>createSimulation(portals,options);
  const r=record(make,id,(_,sim)=>({...neutral,yaw:sim.state.yaw})),{analysis:a}=await inspectReplay(r,make,id,quick),t=a.events.find(e=>e.type==='teleport').tick;
  assert.deepEqual(a.atTick(t-.5).position,a.atTick(t-1).position);assert.equal(a.atTick(t).position[2],-600);assert.deepEqual(a.route,['portal']);
});

test('spectator transport scrubs, steps and caps long-frame advance without simulation access',async()=>{
  const {analysis:a}=await inspectReplay(replay,factory,identity,quick),transport=new ReplayTransport(a);
  transport.play();transport.advance(99);assert.equal(transport.tick,66*.25);
  transport.pause();const held=transport.tick;transport.advance(1);assert.equal(transport.tick,held);
  transport.seekTick(20);transport.step(-1);assert.equal(transport.tick,19);assert.equal(transport.playing,false);
  transport.seekTick(a.ticks-.5);transport.play();transport.advance(.1);assert.equal(transport.tick,a.ticks);assert.equal(transport.playing,false);
  transport.play();assert.equal(transport.tick,0);transport.setRate(100);assert.equal(transport.rate,4);
});

test('pace comparisons require exact identity and compare authored gates',async()=>{
  const {analysis:a}=await inspectReplay(replay,factory,identity,quick),comparison=compareAnalyses(a,a);
  assert.equal(comparison.finishDelta,0);assert.equal(comparison.sameRoute,true);assert.ok(comparison.splits.every(s=>s.delta===0));
  assert.equal(comparison.atTime(a.duration).splitLabel,'finish');assert.equal(comparison.atTime(0).splitDelta,null);
  assert.throws(()=>compareAnalyses(a,{...a,identity:{key:'different'}}),/matching/);
});

test('portable course bundles preserve identity and theatre handoff never touches PB storage',()=>{
  const course=getCourse('training-ridge'),compiled=compileCourse(course),opts={hz:66,launch:compiled.launch,gravity:800,killY:compiled.killY};
  const id=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:66,settings:opts}),r=record(()=>createSimulation(compiled,opts),id,()=>neutral,15);
  const bundle=makeReplayBundle({replay:r,course,result:{status:'assisted',clean:true},context:{label:'Previous attempt'}});
  assert.equal(bundle.context.status,'assisted');assert.equal(bundle.context.competitiveEligibility,'not-established-by-playback');assert.equal(bundle.context.clean,undefined);
  assert.deepEqual(parseReplayBundle(JSON.stringify(bundle)),bundle);assert.equal(parseReplayBundle(JSON.stringify(r)).course,null);
  assert.throws(()=>makeReplayBundle({replay:r,course:{...course,name:'Changed'}}),/does not match/);
  const storage=memory(),staged=stageTheatreReplay({replay:r,course},storage);assert.ok(staged.ok);assert.match(staged.href,/session=1/);
  assert.deepEqual([...storage.data.keys()],[THEATRE_SESSION_KEY]);assert.equal(readTheatreReplay(storage).bundle.replay.identity.key,id.key);
  assert.equal(stageTheatreReplay({replay:r,course},{setItem(){throw Error('blocked');}}).ok,false);
  assert.equal(readTheatreReplay({getItem(){return '{broken';}}).ok,false);
});

test('interpolation preference defaults on without discarding older options',()=>{
  const before={version:2,fov:103,sensitivity:.004,audio:true,reducedMotion:true};
  const normalized=normaliseSettings(before);assert.equal(normalized.interpolateMovement,true);assert.equal(normalized.fov,103);assert.equal(normalized.audio,true);
  const storage=memory();saveSettings({...before,interpolateMovement:false},storage);assert.equal(loadSettings(storage).settings.interpolateMovement,false);
});
