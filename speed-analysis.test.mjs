import test from 'node:test';
import assert from 'node:assert/strict';
import {SpeedTrace,SPEED_TRACE_LIMIT} from './speed-analysis.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {createRunTracker,makeRunIdentity,RunStore} from './run-system.mjs';

test('real boost and wall impact between regular samples preserve their exact peak',()=>{
  const scene={id:'peak-fixture',spawn:[0,100,0],objects:[{kind:'booster',id:'boost',pos:[0,100,-24],size:[100,200,4],strength:1600,yaw:0},{kind:'wall',id:'wall',pos:[0,100,-75],size:[1000,200,10]}]},options={hz:66,launch:650,gravity:0};
  const sim=createSimulation(scene,options),trace=new SpeedTrace(66),actual=[],old=[];trace.add(0,650);
  for(let i=0;i<30;i++){sim.step({forward:0,strafe:0,jump:false,yaw:0,pitch:0});const speed=Math.hypot(sim.state.velocity[0],sim.state.velocity[2]);actual.push(speed);trace.add(sim.state.tick,speed);if(sim.state.tick%6===0)old.push(speed);}
  const points=trace.finish();assert.equal(Math.max(...points.map(p=>p[1])),Math.max(...actual));assert.ok(Math.max(...actual)>650);assert.equal(Math.max(...old),0);assert.equal(trace.peakTick,3);assert.ok(points.some(p=>p[1]===0));
});
test('both gameplay rates retain initial/final and all extrema within the duration bound',()=>{
  for(const hz of [66,100]){const trace=new SpeedTrace(hz);let peak=0;for(let tick=0;tick<=hz*900;tick++){const speed=tick%7===0?3000:tick%3===0?20:500;peak=Math.max(peak,speed);trace.add(tick,speed);}const points=trace.finish();assert.ok(points.length<=SPEED_TRACE_LIMIT);assert.equal(points[0][0],0);assert.equal(points.at(-1)[0],900);assert.equal(Math.max(...points.map(p=>p[1])),peak);assert.ok(points.every((p,i)=>i===0||p[0]>points[i-1][0]));assert.equal(trace.add(hz*900+1,4000),false);}
});
test('snapshots include unflushed peaks without modifying the underlying trace',()=>{
  const trace=new SpeedTrace(66);trace.add(0,300);trace.add(1,900);trace.add(2,20);trace.add(3,400);assert.deepEqual(trace.snapshot(),[[0,300],[1/66,900],[2/66,20],[3/66,400]]);assert.equal(trace.points.length,0);assert.equal(trace.add(3,1000),false);assert.equal(trace.add(4,NaN),false);assert.equal(trace.maxSpeed,900);
});

test('a verified clean finish exposes the same exact peak in results and chart data',()=>{
  const scene={id:'peak-finish',spawn:[0,100,0],objects:[
    {kind:'booster',id:'boost',pos:[0,100,-24],size:[100,200,4],strength:1600,yaw:0},
    {kind:'wall',id:'wall',pos:[0,100,-75],size:[1000,200,10]},
    {kind:'finish',id:'finish',pos:[80,100,-54],size:[10,200,30]},
  ]},options={hz:66,launch:650,gravity:0};
  const factory=()=>createSimulation(scene,options),sim=factory(),identity=makeRunIdentity({course:scene,physicsVersion:PHYSICS_VERSION,hz:66,settings:options}),run=createRunTracker({identity,simulationFactory:factory,store:new RunStore(null)});run.reset(sim.state);
  for(let i=0;i<400&&!sim.state.done;i++){const input={forward:0,strafe:i>=6?1:0,jump:false,yaw:0,pitch:0};sim.step(input);run.update(input,sim.state);}
  assert.equal(run.result.clean,true);assert.equal(run.result.verified,true);assert.equal(run.result.peakTick,3);
  assert.equal(Math.max(...run.result.speedTrace.map(p=>p[1])),run.result.maxSpeed);
});
