import assert from 'node:assert/strict';
import {createSimulation, sampleMotion, transformPoint, PHYSICS_VERSION,CONTACT_TRACE_LIMITS,SIMULATION_LIMITS} from './simulation.mjs';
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
test('high-speed compound concave and convex seams keep the finite support face',()=>{
  for(const hz of [66,100])for(const spacing of [10,40,160])for(const amplitude of [10,100]) {
    const points=Array.from({length:101},(_,i)=>[-i*spacing,amplitude*Math.sin(i*Math.PI/12)]),triangles=[],slope=1.5;
    for(let i=0;i<points.length-1;i++) {const [z,y]=points[i],[zz,yy]=points[i+1];triangles.push([[-3000,y-3000*slope,z],[3000,y+3000*slope,z],[3000,yy+3000*slope,zz]],[[-3000,y-3000*slope,z],[3000,yy+3000*slope,zz],[-3000,yy-3000*slope,zz]]);}
    const sim=createSimulation(scene([{kind:'ramp',id:'compound',triangles}],[0,16.001,-.001]),{hz,killY:-10000});sim.setState({velocity:[-500,-750,-3500]});
    for(let tick=0;tick<100;tick++) {sim.step();const [x,y,z]=sim.state.position,index=Math.floor(-z/spacing);if(index>=0&&index<100&&Math.abs(x)<3000) {const t=-z/spacing-index,height=points[index][1]*(1-t)+points[index+1][1]*t+x*slope;assert.ok(y-16>=height-.08,`compound penetration ${hz} Hz ${spacing}/${amplitude} tick ${sim.state.tick}`);}assert.equal(sim.state.invalid,false);assert.equal(sim.state.falls,0);}
  }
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
test('source boost occupancy ends at the first teleport or finish',()=>{
  for(const hz of [66,100])for(const terminal of ['teleport','finish']) {
    const objects=[box('booster',[0,100,-10],[100,100,200],{id:'boost',strength:900,direction:[1,0,0]}),box(terminal,[0,100,-20],[100,100,2],{id:'terminal',dest:[400,100,0],arrival:0,velocityPolicy:'preserve'})],sim=createSimulation(scene(objects),{hz,gravity:0,launch:3500});sim.step();close(sim.state.velocity[0],900*19/3500);assert.equal(sim.state.invalid,false);
  }
});
test('a checkpoint snapshots its crossing before a later same-tick hazard',()=>{
  for(const hz of [66,100]) {
    const objects=[box('checkpoint',[0,100,-10],[100,100,2],{id:'safe'}),box('void',[0,100,-50],[100,100,40],{id:'hazard'})],sim=createSimulation(scene(objects),{hz,gravity:0,launch:3500});sim.step({yaw:.3,pitch:.4});assert.equal(sim.state.falls,1);close(sim.state.position[2],-9);assert.deepEqual(sim.state.checkpoint.position,sim.state.position);close(sim.state.yaw,.3);close(sim.state.pitch,.4);assert.equal(sim.state.assisted,true);
    sim.setState({velocity:[0,0,3500]});sim.step();assert.equal(sim.state.falls,1);assert.ok(sim.state.position[2]>0);
  }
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
test('ground control uses the moving surface frame in both directions',()=>{
  for(const hz of [66,100]) {
    const floor=box('floor',[0,-40,0],[2000,80,2000],{id:'carrier',motion:{type:'oscillate',axis:[1,0,0],amplitude:300,period:6,phase:0,rotation:0}}),out=[];
    for(const strafe of [0,1,-1]) {
      const sim=createSimulation(scene([floor],[0,16.01,0]),{hz,launch:0});sim.setState({velocity:sampleMotion(floor,0).velocity});sim.step();assert.equal(sim.state.contact,'GROUND');sim.step({strafe});out.push(sim.state.velocity[0]);assert.equal(sim.state.invalid,false);
    }
    close(out[1]-out[0],2500/hz);close(out[0]-out[2],2500/hz);
  }
});
test('jump releases a translating or rotating carrier without a second inherited impulse',()=>{
  for(const hz of [66,100])for(const motion of [{type:'oscillate',axis:[1,0,0],amplitude:300,period:6,phase:0,rotation:0},{type:'rotate',axis:[0,0,0],amplitude:0,period:6,phase:0,rotation:360}]) {
    const floor=box('floor',[0,-40,0],[2000,80,2000],{id:'carrier',motion}),sim=createSimulation(scene([floor],[200,16.01,0]),{hz,launch:0}),pose=sampleMotion(floor,0);sim.setState({velocity:[pose.velocity[0],0,-pose.angularVelocity*200]});sim.step();assert.equal(sim.state.contact,'GROUND');sim.step({jump:true});assert.equal(sim.state.contact,'AIR');assert.equal(sim.state.events.filter(e=>e.type==='jump').length,1);const released=[...sim.state.velocity];
    for(let tick=0;tick<10;tick++) {sim.step();assert.equal(sim.state.contact,'AIR');close(sim.state.velocity[0],released[0]);close(sim.state.velocity[2],released[2]);assert.equal(sim.state.invalid,false);}
  }
});
test('bounce release is airborne and cannot be replaced by a ground jump',()=>{
  for(const hz of [66,100]) {
    const floor=box('floor',[0,-40,0],[2000,80,2000],{id:'bounce-pad',surface:'bounce'}),sim=createSimulation(scene([floor],[0,22,0]),{hz,launch:0});sim.setState({velocity:[500,-1000,0]});sim.step();assert.ok(sim.state.events.some(e=>e.type==='bounce'));assert.equal(sim.state.contact,'AIR');const before=[...sim.state.velocity];sim.step({jump:true});assert.ok(!sim.state.events.some(e=>e.type==='jump'));close(sim.state.velocity[0],before[0]);close(sim.state.velocity[1],before[1]-800/hz);assert.equal(sim.state.invalid,false);
  }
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
test('a blocked teleport arrival cannot finish clean and reset restores the view contract',()=>{
  for(const policy of ['align','rotate','preserve','reset']) {
    const objects=[box('teleport',[0,100,-20],[100,100,2],{id:'entry',dest:[400,100,0],arrival:90,velocityPolicy:policy}),box('wall',[400,100,0],[100,100,100]),box('finish',[400,100,0],[300,300,300])],sim=createSimulation(scene(objects),{gravity:0,launch:3500});sim.step({yaw:.3,pitch:.8});assert.equal(sim.state.teleports,1);assert.equal(sim.state.done,false);close(sim.state.pitch,.8);sim.step({yaw:sim.state.yaw,pitch:sim.state.pitch});assert.equal(sim.state.done,true);assert.equal(sim.state.invalid,'solid-penetration');sim.reset();assert.equal(sim.state.tick,0);assert.deepEqual(sim.state.position,[0,100,0]);assert.equal(sim.state.yaw,0);assert.equal(sim.state.pitch,0);assert.equal(sim.state.invalid,false);
  }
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
test('opt-in contact traces observe the exact solver without changing movement',()=>{
  const compiled=scene([triangle,box('booster',[0,25,-100],[500,100,100],{id:'boost'})],[0,30,0]),plain=createSimulation(compiled),traced=createSimulation(compiled,{trace:true});let impacts=0,triggers=0;
  for(let tick=0;tick<60;tick++) {
    const input={strafe:1,yaw:.2,jump:tick===20};plain.step(input);traced.step(input);const {trace,...observed}=structuredClone(traced.state);assert.deepEqual(observed,plain.state);assert.ok(!Object.hasOwn(plain.state,'trace'));impacts+=trace.contacts.length;triggers+=trace.triggers.length;
    for(const hit of trace.contacts) {assert.equal(hit.tick,traced.state.tick);assert.ok(hit.time<=(tick+1)/66+1e-8&&hit.time>=tick/66-1e-8);assert.ok(hit.normal.every(Number.isFinite));assert.equal(hit.incoming.length,3);assert.equal(hit.outgoing.length,3);assert.ok(['clip','bounce'].includes(hit.response));}
  }
  assert.ok(impacts>0);assert.ok(triggers>0);traced.reset();assert.deepEqual(traced.state.trace,{contacts:[],segments:[],triggers:[],discontinuities:[],omitted:{contacts:0,segments:0,triggers:0}});
});
test('contact inspection has explicit caps even with coincident candidate geometry',()=>{
  const repeated={...triangle,triangles:Array.from({length:160},()=>triangle.triangles).flat()},sim=createSimulation(scene([repeated],[0,30,0]),{trace:true,gravity:0,launch:0});sim.setState({velocity:[0,-3500,0]});sim.step();assert.equal(sim.state.trace.contacts.length,CONTACT_TRACE_LIMITS.contacts);assert.equal(sim.state.trace.omitted.contacts,sim.state.metrics.contacts-CONTACT_TRACE_LIMITS.contacts);assert.ok(sim.state.trace.omitted.contacts>0);assert.equal(sim.state.invalid,false);
});
test('duplicate coplanar triangles cannot accumulate a separation launch',()=>{
  const positions=[];for(const copies of [1,10,1000]) {const repeated={...triangle,triangles:Array.from({length:copies},()=>triangle.triangles).flat()},sim=createSimulation(scene([repeated],[0,30,0]),{gravity:0,launch:0});sim.setState({velocity:[0,-3500,0]});sim.step();positions.push(sim.state.position);assert.equal(sim.state.invalid,false);assert.deepEqual(sim.state.velocity,[0,0,0]);}
  assert.deepEqual(positions[1],positions[0]);assert.deepEqual(positions[2],positions[0]);close(positions[0][1],16.001,1e-7);
});
test('a resting second wall remains a constraint after the first impact clips toward it',()=>{
  for(const hz of [66,100])for(const degrees of [10,1,.1,.01,.001]) {
    const angle=degrees*Math.PI/180,half=21,objects=[box('wall',[-half,100,0],[10,500,2000],{id:'left'}),box('wall',[half*Math.cos(angle),100,-half*Math.sin(angle)],[10,500,2000],{id:'right',yaw:degrees})],sim=createSimulation(scene(objects,[0,100,0]),{hz,gravity:0,launch:0});sim.setState({velocity:[1000,-100,-1000]});
    for(let tick=0;tick<5;tick++){sim.step();assert.equal(sim.state.invalid,false,'resting corner '+degrees);assert.equal(sim.state.falls,0);assert.ok(sim.state.position[0]>=-1e-7);assert.ok(-Math.cos(angle)*sim.state.position[0]+Math.sin(angle)*sim.state.position[2]>=-1e-7);close(sim.state.velocity[0],0,1e-5);close(sim.state.velocity[2],0,1e-4);close(sim.state.velocity[1],-100);}
  }
});
test('finite convex box corner preserves the v2 diagonal escape after an oblique wall impact',()=>{
  for(const hz of [66,100]) {
    const angle=-Math.PI/6,half=21,objects=[box('wall',[-66,100,-66],[100,500,100],{id:'finite-corner'}),box('wall',[half*Math.cos(angle),100,-half*Math.sin(angle)],[10,500,2000],{id:'oblique-deflector',yaw:-30})],sim=createSimulation(scene(objects),{hz,gravity:0,launch:0});sim.setState({velocity:[100,-100,100]});
    for(let tick=0;tick<5;tick++) {sim.step();close(sim.state.velocity[0],-18.301270189221952,1e-8);close(sim.state.velocity[1],-100);close(sim.state.velocity[2],31.698729810778076,1e-8);assert.ok(sim.state.position[2]>0,'escape remains outside the finite corner');assert.equal(sim.state.invalid,false);assert.equal(sim.state.falls,0);}
  }
});
test('a convex box edge graze keeps the diagonal velocity and releases contact',()=>{
  for(const hz of [66,100]) {
    const sim=createSimulation(scene([box('wall',[-66,100,-66],[100,500,100])]),{hz,gravity:0,launch:0});sim.setState({velocity:[100,-100,-100]});sim.step();assert.deepEqual(sim.state.velocity,[100,-100,-100]);assert.equal(sim.state.contact,'AIR');assert.ok(sim.state.position[0]>0&&sim.state.position[2]<0);assert.equal(sim.state.invalid,false);
  }
});
test('finite convex ramp ridges release while a concave seam still clips toward support',()=>{
  for(const hz of [66,100])for(const convex of [true,false])for(const direction of [-1,1]) {
    const triangles=[];for(const side of [-1,1]) {const outer=side*100,height=(convex?-1:1)*150;triangles.push([[0,0,-1000],[0,0,1000],[outer,height,1000]],[[0,0,-1000],[outer,height,1000],[outer,height,-1000]]);}
    const sim=createSimulation(scene([{kind:'ramp',id:convex?'convex-ridge':'concave-seam',triangles}],[0,16,0]),{hz,gravity:0,launch:0});sim.setState({velocity:[direction*100,0,-500]});sim.step();assert.equal(sim.state.invalid,false);assert.equal(sim.state.falls,0);
    if(convex){assert.deepEqual(sim.state.velocity,[direction*100,0,-500]);assert.equal(sim.state.contact,'AIR');}
    else {close(sim.state.velocity[0],direction*100/3.25);close(sim.state.velocity[1],150/3.25);close(sim.state.velocity[2],-500);assert.equal(sim.state.contact,'SURF');}
  }
});
test('pathological simultaneous plane counts expose a finite manifold work budget',()=>{
  const triangles=[];for(let i=0;i<SIMULATION_LIMITS.maxContactPlanes+1;i++) {const angle=i*Math.PI*2/(SIMULATION_LIMITS.maxContactPlanes+1),height=(x,z)=>Math.cos(angle)*x+Math.sin(angle)*z;for(const t of triangle.triangles)triangles.push(t.map(([x,,z])=>[x,height(x,z),z]));}
  const sim=createSimulation(scene([{kind:'ramp',id:'crowded-intersection',triangles}],[0,30,0]),{gravity:0,launch:0});sim.setState({velocity:[0,-3500,0]});sim.step();assert.equal(sim.state.invalid,'contact-manifold-budget');assert.equal(sim.state.assisted,true);assert.ok(sim.state.events.some(e=>e.type==='collision-budget'&&e.reason==='contact-manifold-budget'));assert.ok(sim.state.position.every(Number.isFinite));
});
console.log(`Simulation checks passed (${checks} adversarial groups)`);
