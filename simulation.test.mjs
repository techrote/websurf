import assert from 'node:assert/strict';
import {createSimulation, sampleMotion, transformPoint, PHYSICS_VERSION} from './simulation.mjs';
import {rampTriangles} from './scene-objects.mjs';
import {compileScene} from './scene-compiler.mjs';
import {layouts} from './layouts.mjs';
import {compileCourse} from './courses.mjs';
import {experimentDefinitions,createLabExperiment,compareTickRates} from './lab-experiments.mjs';
const close=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const scene=(objects=[],spawn=[0,100,0])=>({objects,spawn,yaw:0});
const box=(kind,pos,size,extra={})=>({kind,pos,size,yaw:0,...extra});
const triangle={kind:'ramp',id:'plane',triangles:[[[-1000,0,1000],[1000,0,1000],[1000,0,-1000]],[[-1000,0,1000],[1000,0,-1000],[-1000,0,-1000]]]};
let checks=0;function test(name,fn){fn();checks++;console.log('PASS',name);}

test('high-speed thin wall sweep',()=>{
  for(const hz of [66,100]) {const sim=createSimulation(scene([box('wall',[0,100,-30],[1000,200,.2])]),{hz,gravity:0});sim.setState({velocity:[0,0,-3500]});sim.step();assert.ok(sim.state.position[2]>=-13.901);close(sim.state.velocity[2],0);assert.equal(sim.state.invalid,false);}
});
test('rotated thin wall sweep',()=>{
  const sim=createSimulation(scene([box('wall',[0,100,-30],[1000,200,.2],{yaw:40})]),{gravity:0});sim.setState({velocity:[0,0,-3500]});sim.step();assert.ok(sim.state.metrics.contacts>0);assert.ok(sim.state.velocity[0]>0);assert.ok(sim.state.velocity.every(Number.isFinite));
});
test('triangle high-speed support and tangent preservation',()=>{
  const sim=createSimulation(scene([triangle],[0,30,0]),{gravity:0});sim.setState({velocity:[500,-3500,200]});sim.step();close(sim.state.position[1],16.001,.003);close(sim.state.velocity[1],0);close(sim.state.velocity[0],500);close(sim.state.velocity[2],200);assert.equal(sim.state.contact,'GROUND');
});
test('coplanar seam transfer has no speed loss',()=>{
  const slope={...triangle,triangles:triangle.triangles.map(t=>t.map(p=>[p[0],p[0]*1.5,p[2]]))};const sim=createSimulation(scene([slope],[20,46.001,20]));sim.setState({velocity:[-800,-1200,-800]});for(let i=0;i<15;i++)sim.step();assert.ok(sim.state.position[0]<-150);assert.ok(Math.hypot(sim.state.velocity[0],sim.state.velocity[2])>=Math.hypot(800,800));assert.equal(sim.state.invalid,false);
});
test('two-contact corner clips both axes',()=>{
  const sim=createSimulation(scene([box('wall',[40,100,0],[2,200,500]),box('wall',[0,100,-40],[500,200,2])]),{gravity:0});sim.setState({velocity:[3500,0,-3500]});sim.step();assert.ok(sim.state.position[0]<23.01);assert.ok(sim.state.position[2]>-23.01);close(sim.state.velocity[0],0);close(sim.state.velocity[2],0);assert.equal(sim.state.invalid,false);
});
test('thin finish uses swept path, not endpoint',()=>{
  const sim=createSimulation(scene([box('finish',[0,100,-25],[100,100,1],{id:'goal'})]),{gravity:0});sim.setState({velocity:[0,0,-3500]});sim.step();assert.ok(sim.state.done);assert.equal(sim.state.events.at(-1).type,'finish');const before=structuredClone(sim.state);sim.step();assert.deepEqual(sim.state,before);
});
test('split emits once; checkpoint recovery stays assisted and preserves clock',()=>{
  const sim=createSimulation(scene([box('split',[0,100,-15],[100,100,10],{id:'split-a'}),box('checkpoint',[0,100,-30],[100,100,10],{id:'cp'})]),{gravity:0,killY:-500});sim.setState({velocity:[0,0,-3500]});sim.step();assert.equal(sim.state.events.filter(e=>e.type==='split').length,1);assert.ok(sim.state.checkpoint);sim.setState({position:[0,-600,0],velocity:[0,0,0]});sim.step();assert.equal(sim.state.falls,1);assert.equal(sim.state.assisted,true);assert.equal(sim.state.tick,2);assert.ok(sim.state.events.some(e=>e.type==='recover'));assert.ok(sim.state.position[1]>0);
});
test('teleport align/rotate/preserve explicit velocity policies',()=>{
  for(const policy of ['align','rotate','preserve']) {const sim=createSimulation(scene([box('teleport',[0,100,-20],[100,100,5],{id:'tp',dest:[400,300,-600],arrival:90,velocityPolicy:policy})]),{gravity:0});sim.setState({velocity:[0,50,-3000],yaw:.2});sim.step();assert.deepEqual(sim.state.position,[400,300,-600]);assert.equal(sim.state.teleports,1);assert.ok(sim.state.checkpoint);if(policy==='align'){close(sim.state.velocity[0],-3000);close(sim.state.velocity[1],0);close(sim.state.yaw,Math.PI/2);}else if(policy==='rotate'){close(sim.state.velocity[0],-3000);close(sim.state.velocity[1],50);close(sim.state.yaw,.2+Math.PI/2);}else{assert.deepEqual(sim.state.velocity,[0,50,-3000]);close(sim.state.yaw,.2);}}
});
test('source finish after teleport cannot end arrival run',()=>{
  const sim=createSimulation(scene([box('teleport',[0,100,-10],[100,100,2],{id:'tp',dest:[0,100,-1000],arrival:0}),box('finish',[0,100,-35],[100,100,2])]),{gravity:0});sim.setState({velocity:[0,0,-3500]});sim.step();assert.equal(sim.state.done,false);assert.equal(sim.state.teleports,1);
});
test('booster acceleration is bounded by actual volume occupancy',()=>{
  const sim=createSimulation(scene([box('booster',[0,100,-25],[100,100,1],{strength:900,direction:[1,0,0]})]),{gravity:0});sim.setState({velocity:[0,0,-3500]});sim.step();assert.ok(sim.state.velocity[0]>0&&sim.state.velocity[0]<1);assert.ok(sim.state.events.some(e=>e.type==='boost'));
});
test('dynamic motion and renderer transform are analytic',()=>{
  const o={pos:[10,0,0],motion:{type:'oscillate',axis:[1,0,0],amplitude:20,period:4,phase:0,rotation:90}},p=sampleMotion(o,1);close(p.offset[0],20);close(p.yaw,Math.PI/2);const q=transformPoint([20,0,0],p);close(q[0],30);close(q[2],-10);assert.deepEqual(sampleMotion(o,1),sampleMotion(o,1));
});
test('moving wall sweeps stationary player',()=>{
  const wall=box('wall',[-30,100,0],[2,200,200],{id:'moving',motion:{type:'oscillate',axis:[1,0,0],amplitude:150,period:.5,phase:0,rotation:0}}),sim=createSimulation(scene([wall]),{gravity:0,launch:0});sim.step();assert.ok(sim.state.position[0]>0);assert.ok(sim.state.velocity[0]>0);assert.ok(sim.state.metrics.contacts>0);
});
test('moving floor carries vertical velocity and jump inherits it',()=>{
  const floor=box('floor',[0,-40,0],[2000,80,2000],{motion:{type:'oscillate',axis:[0,1,0],amplitude:80,period:4,phase:0,rotation:0}}),sim=createSimulation(scene([floor],[0,16.01,0]),{launch:0});sim.step();assert.equal(sim.state.contact,'GROUND');assert.ok(sim.state.velocity[1]>100);sim.step({jump:true});assert.ok(sim.state.velocity[1]>360);assert.ok(sim.state.events.some(e=>e.type==='jump'));
});
test('bounce is bounded and void is assisted',()=>{
  const sim=createSimulation(scene([{...triangle,surface:'bounce'}],[0,30,0]),{gravity:0});sim.setState({velocity:[0,-3000,0]});sim.step();assert.ok(sim.state.velocity[1]>0&&sim.state.velocity[1]<=1400);assert.ok(sim.state.events.some(e=>e.type==='bounce'));
  const v=createSimulation(scene([box('void',[0,100,-20],[100,100,3])]),{gravity:0});v.setState({velocity:[0,0,-3000]});v.step();assert.equal(v.state.assisted,true);assert.equal(v.state.falls,1);
});
test('LAB gravity sampled explicitly; baseline unchanged outside',()=>{
  const sim=createSimulation({...scene([box('gravity',[0,100,0],[100,100,100],{gravityScale:.2})]),mode:'lab'},{launch:0});sim.step();close(sim.state.velocity[1],-160/66);assert.equal(sim.state.gravityScale,.2);
});
test('static broadphase avoids unrelated geometry without changing contacts',()=>{
  const far=Array.from({length:300},(_,i)=>box('wall',[10000+i*100,100,0],[20,200,20]));const sim=createSimulation(scene([triangle,...far],[0,30,0]),{gravity:0});sim.setState({velocity:[0,-2000,0]});sim.step();assert.ok(sim.state.metrics.candidates<15);assert.equal(sim.state.contact,'GROUND');
});
test('curved ramps and course initialization deterministic at both tick rates',()=>{
  for(const hz of [66,100])for(const [theme,stages] of layouts.entries()) {
    const compiled=compileScene(stages,theme),a=createSimulation(compiled,{hz}),b=createSimulation(compiled,{hz});
    for(let i=0;i<400;i++) {const input={forward:i%30<15?1:0,strafe:i%80<40?1:-1,yaw:Math.sin(i*.003)*.3,jump:i%100===0};a.step(input);b.step(input);assert.ok(a.state.position.every(Number.isFinite));assert.ok(a.state.velocity.every(Number.isFinite));}
    assert.deepEqual(a.state,b.state);assert.ok(a.world.triangles>0);
  }
});
test('66 and 100 Hz carry distinct identities and tick semantics',()=>{
  const a=createSimulation(scene(),{hz:66}),b=createSimulation(scene(),{hz:100});a.step({strafe:1});b.step({strafe:1});assert.equal(a.settings.physicsVersion,PHYSICS_VERSION);assert.notEqual(a.state.time,b.state.time);assert.throws(()=>createSimulation(scene(),{hz:90}));a.reset();assert.equal(a.state.tick,0);assert.equal(a.state.assisted,false);
});
test('blocked spawn is separated and cannot score a clean run',()=>{
  const sim=createSimulation(scene([box('wall',[0,100,0],[100,100,100])]),{gravity:0,launch:0});sim.step();assert.equal(sim.state.invalid,'solid-penetration');assert.ok(sim.state.position.some((v,i)=>Math.abs(v-[0,100,0][i])>=66));assert.ok(sim.state.events.some(e=>e.type==='invalid'));
});
test('rotating bars use bounded slices and deterministic contact',()=>{
  const compiled=scene([box('wall',[0,100,-20],[300,100,10],{motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:6,phase:.125,rotation:360}})],[0,100,100]);
  const a=createSimulation(compiled,{gravity:0}),b=createSimulation(compiled,{gravity:0});for(let i=0;i<200;i++){a.step({strafe:i%2?1:-1});b.step({strafe:i%2?1:-1});}assert.deepEqual(a.state,b.state);assert.ok(a.state.metrics.motionSlices<=8);assert.ok(a.state.velocity.every(Number.isFinite));
});
test('moving gate plus ramp does not ping-pong through collision budget',()=>{
  const sim=createSimulation(compileCourse('foundry-ii'));for(let i=0;i<650;i++)sim.step({strafe:1});assert.equal(sim.state.invalid,false);assert.equal(sim.state.metrics.budgetHits,0);
});
test('surface edge releases without invisible adhesion',()=>{
  const sim=createSimulation(scene([triangle],[990,16.01,0]),{gravity:0});sim.setState({velocity:[2000,-1,0]});for(let i=0;i<5;i++)sim.step();assert.ok(sim.state.position[0]>1100);assert.equal(sim.state.contact,'AIR');
});
test('LAB gravity has no effect on a standard scene',()=>{
  const sim=createSimulation(scene([box('gravity',[0,100,0],[100,100,100],{gravityScale:.2})]),{launch:0});sim.step();close(sim.state.velocity[1],-800/66);assert.equal(sim.state.gravityScale,1);
});
test('all gameplay Laboratory fixtures execute finite repeatable paths',()=>{
  for(const definition of experimentDefinitions){const a=createLabExperiment(definition.id),b=createLabExperiment(definition.id);for(let i=0;i<160;i++){a.sim.step(a.script(i+1,a.sim.state));b.sim.step(b.script(i+1,b.sim.state));}assert.deepEqual(a.sim.state,b.sim.state);assert.ok(a.sim.state.position.every(Number.isFinite));}
  const comparison=compareTickRates('seam');assert.deepEqual(comparison.map(r=>r.hz),[66,100]);assert.ok(comparison.every(r=>r.contacts>0&&!r.invalid));
});
test('extreme moving-wall velocity fails explicitly instead of speed-clamped tunnelling',()=>{
  const wall=box('wall',[-30,100,0],[2,200,200],{motion:{type:'oscillate',axis:[1,0,0],amplitude:1500,period:.5,phase:0,rotation:0}}),sim=createSimulation(scene([wall]),{gravity:0,launch:0});sim.step();assert.equal(sim.state.invalid,'kinematic-speed-limit');assert.equal(sim.state.assisted,true);assert.ok(sim.state.events.some(e=>e.type==='invalid'));assert.ok(sim.state.metrics.motionSlices>1);assert.ok(sim.state.position.every(Number.isFinite));
});
test('fast angular motion exposes its finite work budget',()=>{
  const sim=createSimulation(scene([box('wall',[2000,100,0],[100,100,100],{motion:{type:'oscillate',axis:[0,0,0],amplitude:0,period:.5,phase:0,rotation:360}})]),{gravity:0});sim.step();assert.equal(sim.state.invalid,'motion-budget');assert.equal(sim.state.metrics.motionSlices,8);assert.ok(sim.state.events.some(e=>e.type==='collision-budget'));
});
console.log(`Simulation checks passed (${checks} adversarial groups)`);
