import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCourseDemonstration} from './course-demonstration.mjs';
import {compileCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {ReplayRecorder} from './replay.mjs';
import {RunTracker,RunStore,makeRunIdentity} from './run-system.mjs';
import {inspectReplay,compareAnalyses,ANALYSIS_LIMITS} from './replay-analysis.mjs';
import {gateObservationSpeed,MAX_GATE_SPEED} from './speed-analysis.mjs';

const quick={schedule:()=>Promise.resolve()},neutral={forward:0,strafe:0,jump:false,yaw:0,pitch:0};
async function analyseBundle(bundle){
  const compiled=compileCourse(bundle.course),id=bundle.replay.identity,options={hz:id.hz,launch:compiled.launch,gravity:800,killY:compiled.killY};
  const factory=()=>createSimulation(compiled,options),checked=await inspectReplay(bundle.replay,factory,id,quick);assert.equal(checked.ok,true);
  return {...checked,factory};
}

test('actual Braid branches compare their observed gates even when neither uses a portal',async()=>{
  for(const hz of [66,100]){
    const recordings=[];
    for(const routeIndex of [0,1]){
      const generated=await buildCourseDemonstration('braid-junction',{hz,routeIndex,numericRuntime:'analysis-route-regression',...quick});assert.equal(generated.ok,true);
      recordings.push({bundle:generated.bundle,...await analyseBundle(generated.bundle)});
    }
    const [a,b]=recordings.map(item=>item.analysis),comparison=compareAnalyses(a,b);
    assert.deepEqual(a.route,[]);assert.deepEqual(b.route,[]);assert.equal(comparison.samePortalRoute,true);
    assert.deepEqual(a.observedStages,[0,1,3,4]);assert.deepEqual(b.observedStages,[0,2,3,4]);
    assert.equal(comparison.sameGateRoute,false);assert.equal(comparison.sameRoute,false);assert.equal(comparison.routeRelation,'different');
    const convergence=comparison.splits.find(split=>split.referenceTick!==null&&/^stage:3:/.test(split.id));assert.equal(convergence.sameSegment,false);assert.equal(convergence.segmentDelta,null);
    assert.equal(comparison.splits.at(-1).sameSegment,true,'the final segment is comparable after the shared last-stage split');
    assert.ok(Number.isFinite(comparison.finishDelta),'course-wide finish time can still compare permitted routes');
    const factory=recordings[0].factory,sim=factory(),recorder=new ReplayRecorder(a.identity,{initialState:sim.state}),stop=a.splits[0].tick+1;
    for(let tick=1;tick<=stop;tick++){const input=a.inputAtTick(tick);sim.step(input);recorder.record(input,sim.state);}
    const partial=(await inspectReplay(recorder.finish(sim.state),factory,a.identity,quick)).analysis,partialComparison=compareAnalyses(a,partial);
    assert.equal(partial.finished,false);assert.equal(partialComparison.routeRelation,'prefix');assert.equal(partialComparison.finishDelta,null);
  }
});

function movementSpecimen(terminal){
  const scene={id:'analysis-'+terminal,spawn:[0,200,0],yaw:0,objects:[
    {id:'boost',kind:'booster',pos:[0,200,-150],size:[200,200,300],strength:9000,direction:[0,0,-1]},
    terminal==='teleport'?{id:'reset-portal',kind:'teleport',pos:[0,200,-500],size:[200,200,30],dest:[0,200,-1000],arrival:0,velocityPolicy:'reset'}:
      {id:terminal,kind:terminal,pos:[0,200,-500],size:[200,200,30]},
    {id:'finish',kind:'finish',pos:[0,200,-1250],size:[200,200,30]},
  ]},options={hz:66,launch:650,gravity:0},identity=makeRunIdentity({course:scene,physicsVersion:PHYSICS_VERSION,hz:66,settings:options}),factory=()=>createSimulation(scene,options),sim=factory();
  const run=new RunTracker({identity,store:new RunStore({getItem(){return null;},setItem(){}}),simulationFactory:factory});run.reset(sim.state);const events=[];
  for(let tick=0;tick<100&&!sim.state.done&&!sim.state.falls;tick++){sim.step(neutral);events.push(...sim.state.events);run.update(neutral,sim.state);}
  return {run,sim,events,identity,factory,replay:JSON.parse(run.exportReplay())};
}

test('run and theatre speed-loss markers exclude real reset portals and falls but retain impacts',async()=>{
  for(const terminal of ['teleport','void','wall']){
    const specimen=movementSpecimen(terminal),{analysis}=await inspectReplay(specimen.replay,specimen.factory,specimen.identity,quick);
    if(terminal==='wall'){
      assert.ok(specimen.run.losses.length>0,'an actual wall impact remains a useful speed-loss marker');
      assert.deepEqual(specimen.run.losses.map(loss=>loss.tick),analysis.losses.map(loss=>loss.tick));
    }else{
      assert.ok(specimen.events.some(event=>event.type===(terminal==='teleport'?'teleport':'recover')));
      assert.deepEqual(specimen.run.losses,[]);assert.deepEqual(analysis.losses,[]);
      if(terminal==='teleport'){assert.equal(specimen.run.result.clean,true);assert.deepEqual(specimen.run.result.losses,[]);}
      else{assert.equal(specimen.sim.state.falls,1);assert.equal(specimen.run.status,'assisted');}
    }
  }
});

test('split summaries preserve real crossing speed before a later wall contact in the same tick',async()=>{
  for(const hz of [66,100]){
    const scene={id:'split-before-wall',spawn:[0,100,0],yaw:0,objects:[
      {kind:'split',id:'fast-crossing',pos:[0,100,-8],size:[100,100,2]},
      {kind:'checkpoint',id:'checkpoint-crossing',pos:[0,100,-12],size:[100,100,2]},
      {kind:'wall',id:'later-wall',pos:[0,100,-40],size:[100,100,2]},
    ]},options={hz,gravity:0,launch:3500},identity=makeRunIdentity({course:scene,physicsVersion:PHYSICS_VERSION,hz,settings:options}),factory=()=>createSimulation(scene,options),sim=factory();
    const run=new RunTracker({identity,store:new RunStore({getItem(){return null;},setItem(){}}),simulationFactory:factory});run.reset(sim.state);sim.step(neutral);run.update(neutral,sim.state);
    assert.equal(Math.hypot(sim.state.velocity[0],sim.state.velocity[2]),0);assert.equal(sim.state.events.find(event=>event.type==='split').speed,3500);
    assert.equal(run.splits.find(split=>split.id==='fast-crossing').speed,3500);assert.equal(run.splits.find(split=>split.id==='checkpoint-crossing').speed,3500);
    const checked=await inspectReplay(JSON.parse(run.exportReplay()),factory,identity,quick);assert.equal(checked.ok,true);
    assert.equal(checked.analysis.splits.find(split=>split.id==='fast-crossing').speed,3500);assert.equal(checked.analysis.splits.find(split=>split.id==='checkpoint-crossing').speed,3500);
    assert.equal(checked.analysis.atTick(1).speed,0,'the chart still describes the final authoritative state');
  }
  assert.equal(gateObservationSpeed({speed:0},123),0);assert.equal(gateObservationSpeed({speed:MAX_GATE_SPEED},123),MAX_GATE_SPEED);
  for(const speed of [undefined,-1,Infinity,NaN,MAX_GATE_SPEED+1])assert.equal(gateObservationSpeed({speed},123),123);
  assert.equal(gateObservationSpeed({type:'checkpoint'},0),0,'a synthetic older checkpoint observation without speed retains the final-state fallback');
});

test('a truncated contact strip never extends across omitted different contacts',async()=>{
  for(const continuingChanges of [false,true]){
    const scene={id:'contact-history-'+continuingChanges,spawn:[0,100,0],objects:[]},options={hz:100,launch:0,gravity:0};
    const identity=makeRunIdentity({course:scene,physicsVersion:PHYSICS_VERSION,hz:100,settings:options});
    // This deterministic synthetic observation sequence isolates the display
    // budget. It is deliberately not a claim about actual surf contact physics.
    const factory=()=>{
      const state=createSimulation(scene,options).state;
      return {state,step(){state.tick++;state.time=state.tick/100;state.position[2]=-state.tick;
        const tick=continuingChanges?state.tick:Math.min(state.tick,ANALYSIS_LIMITS.contacts-1);
        state.contact=tick%2?'SURF':'AIR';state.surface=tick%2?'ice':'surf';return state;
      }};
    };
    const sim=factory(),recorder=new ReplayRecorder(identity,{initialState:sim.state});
    for(let tick=0;tick<4200;tick++){sim.step(neutral);recorder.record(neutral,sim.state);}
    const checked=await inspectReplay(recorder.finish(sim.state),factory,identity,quick);assert.equal(checked.ok,true);const a=checked.analysis;
    assert.equal(a.contacts.length,ANALYSIS_LIMITS.contacts);assert.equal(a.contactTimelineTruncated,continuingChanges);
    const last=a.contacts.at(-1);assert.equal(last.from,4095);assert.equal(last.to,continuingChanges?4096:4201);
    assert.equal(a.atTick(4198).contact,continuingChanges?'AIR':'SURF');assert.equal(a.atTick(4198).surface,continuingChanges?'surf':'ice');
    assert.ok(Math.abs(Object.values(a.contactSeconds).reduce((sum,time)=>sum+time,0)-42)<1e-9,'aggregate contact timing still uses every verified tick');
  }
});
