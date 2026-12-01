import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSimulation,sampleMotion,SIMULATION_LIMITS} from './simulation.mjs';
import {rotateY} from './collision.mjs';
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const portal=(extra={})=>box('teleport','portal',[0,100,-8],[100,100,2],{dest:[1000,100,0],arrival:0,velocityPolicy:'preserve',checkpoint:false,...extra});
const scene=objects=>({objects,spawn:[0,100,0],yaw:0,killY:-10000});
const close=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
const vector=(a,b)=>a.forEach((value,i)=>close(value,b[i]));
function prefixOnly(sim,id='portal') {
  const terminal=sim.state.trace.triggers.find(hit=>hit.id===id);assert.ok(terminal,'Terminal crossing is observed');
  assert.ok(sim.state.trace.contacts.every(hit=>hit.time<=terminal.time+1e-10),'No source contact after terminal');
  assert.ok(sim.state.trace.segments.every(segment=>segment.t1<=terminal.time+1e-10),'No abandoned source travel in trace');
  assert.ok(sim.state.trace.triggers.every(hit=>hit.time<=terminal.time+1e-10),'No later trigger in trace');return terminal;
}

test('portal-before-wall regression discards abandoned clip, bounce, void and crush responses',()=>{
  for(const hz of [66,100])for(const response of ['surf','bounce','void','crusher']) {
    const obstacles=response==='crusher'?[-1,1].map(side=>box('wall','crusher-'+side,[side*25,100,-40],[2,200,160],{motion:{type:'oscillate',axis:[-side,0,0],amplitude:100,period:.5,phase:0,rotation:0}})):[box('wall','later-wall',[0,100,-40],[100,100,2],{surface:response})];
    const sim=createSimulation(scene([portal(),...obstacles]),{hz,gravity:0,launch:3500,trace:true});sim.step();
    assert.equal(sim.state.teleports,1);vector(sim.state.position,[1000,100,0]);vector(sim.state.velocity,[0,0,-3500]);assert.equal(sim.state.falls,0);assert.equal(sim.state.invalid,false);assert.equal(sim.state.metrics.contacts,0);assert.deepEqual(sim.state.events.map(e=>e.type),['teleport']);const crossing=prefixOnly(sim);close(crossing.time,.002);vector(crossing.velocity,[0,0,-3500]);
  }
});
test('solid before or exactly at a terminal retains contact precedence',()=>{
  for(const hz of [66,100])for(const wallZ of [-23.998,-24,-24.002]) {
    const sim=createSimulation(scene([portal(),box('wall','wall',[0,100,wallZ],[100,100,2])]),{hz,gravity:0,launch:3500,trace:true});sim.step();
    const terminalFirst=wallZ<-24;assert.equal(sim.state.teleports,terminalFirst?1:0);assert.equal(sim.state.metrics.contacts,terminalFirst?0:1);close(sim.state.velocity[2],terminalFirst?-3500:0);assert.equal(sim.state.falls,0);assert.equal(sim.state.invalid,false);if(terminalFirst)prefixOnly(sim);
  }
});
test('finish stops at its crossing before a later source obstacle can change the result',()=>{
  for(const hz of [66,100])for(const surface of ['surf','bounce','void']) {
    const sim=createSimulation(scene([box('finish','finish',[0,100,-8],[100,100,2]),box('wall','later-wall',[0,100,-40],[100,100,2],{surface})]),{hz,gravity:0,launch:3500,trace:true});sim.step();assert.equal(sim.state.done,true);vector(sim.state.position,[0,100,-7]);vector(sim.state.velocity,[0,0,-3500]);assert.equal(sim.state.events.at(-1).speed,3500);assert.equal(sim.state.falls,0);assert.equal(sim.state.metrics.contacts,0);prefixOnly(sim,'finish');
  }
});
test('checkpoints and splits report crossing speed before a later same-tick clip or bounce',()=>{
  for(const hz of [66,100])for(const surface of ['surf','bounce']) {
    const sim=createSimulation(scene([box('checkpoint','early-checkpoint',[0,100,-2.5],[100,100,1]),box('split','early-split',[0,100,-8],[100,100,2]),box('wall','later-wall',[0,100,-40],[100,100,2],{surface})]),{hz,gravity:0,launch:3500,trace:true});sim.step();close(sim.state.velocity[2],surface==='bounce'?1400:0);close(sim.state.events.find(event=>event.type==='split').speed,3500);close(sim.state.events.find(event=>event.type==='checkpoint').speed,3500);assert.equal(sim.state.invalid,false);assert.equal(sim.state.falls,0);
  }
});
test('portal prefix keeps checkpoint and boost ordering with the existing fixed-tick gravity rule',()=>{
  for(const hz of [66,100])for(const policy of ['preserve','rotate','align','reset']) {
    const link=portal({dest:[1000,200,-1000],arrival:90,velocityPolicy:policy}),objects=[box('booster','early-boost',[0,100,-10],[100,100,200],{strength:900,direction:[1,0,0]}),box('checkpoint','early-checkpoint',[0,100,-2.5],[100,100,1]),box('split','early-split',[0,100,-4.5],[100,100,1]),link,box('booster','late-boost',[0,100,-12],[100,100,2],{strength:2000,direction:[1,0,0]}),box('checkpoint','late-checkpoint',[0,100,-16],[100,100,2]),box('void','late-void',[0,100,-20],[100,100,2]),box('wall','later-wall',[0,100,-40],[100,100,2])];
    const sim=createSimulation(scene(objects),{hz,gravity:800,launch:650,trace:true});sim.setState({velocity:[0,40,-3000],yaw:.2,pitch:.4});sim.step({yaw:.2,pitch:.4});
    const crossing=prefixOnly(sim),boost=900*7/3000,source=[boost,40-800/hz,-3000],expected=policy==='preserve'?source:policy==='rotate'?rotateY(source,Math.PI/2):rotateY([0,0,policy==='reset'?-650:-Math.hypot(source[0],source[2])],Math.PI/2);
    vector(sim.state.velocity,expected);vector(sim.state.position,link.dest);vector(crossing.velocity,[0,40-400/hz,-3000]);assert.equal(sim.state.teleports,1);assert.equal(sim.state.falls,0);assert.equal(sim.state.invalid,false);assert.equal(sim.state.checkpoint.id,'early-checkpoint');close(sim.state.checkpoint.position[2],-2);assert.deepEqual(sim.state.events.map(e=>e.type),['boost','checkpoint','split','teleport']);assert.ok(sim.state.trace.triggers.every(hit=>!hit.id.startsWith('late-')));close(sim.state.pitch,.4);
  }
});
test('checkpoint and void prefix recovers before a later portal or wall',()=>{
  for(const hz of [66,100]) {
    const sim=createSimulation(scene([box('checkpoint','safe',[0,100,-2.5],[100,100,1]),box('void','hazard',[0,100,-4],[100,100,2]),portal(),box('wall','later-wall',[0,100,-40],[100,100,2])]),{hz,gravity:0,launch:3500,trace:true});sim.step({yaw:.3,pitch:.4});assert.equal(sim.state.teleports,0);assert.equal(sim.state.falls,1);assert.equal(sim.state.assisted,true);close(sim.state.position[2],-2);assert.equal(sim.state.checkpoint.id,'safe');assert.deepEqual(sim.state.events.map(e=>e.type),['checkpoint','fall','recover']);assert.equal(sim.state.metrics.contacts,0);prefixOnly(sim,'hazard');
  }
});
test('destination walls and triggers wait until the next fixed tick',()=>{
  for(const hz of [66,100]) {
    const sim=createSimulation(scene([portal(),box('wall','arrival-wall',[1000,100,0],[100,100,100]),box('finish','arrival-finish',[1000,100,0],[300,300,300])]),{hz,gravity:0,launch:3500,trace:true});sim.step();assert.equal(sim.state.teleports,1);assert.equal(sim.state.done,false);assert.equal(sim.state.invalid,false);assert.equal(sim.state.metrics.contacts,0);prefixOnly(sim);sim.step();assert.equal(sim.state.done,true);assert.equal(sim.state.invalid,'solid-penetration');assert.ok(sim.state.events.some(e=>e.id==='arrival-wall'&&e.type==='invalid'));
  }
});
test('moving portal rotates velocity and view at the selected crossing pose',()=>{
  for(const hz of [66,100]) {
    const link=portal({pos:[0,100,-30],size:[400,200,2],velocityPolicy:'rotate',arrival:90,motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:2,phase:.125,rotation:360}}),sim=createSimulation(scene([link]),{hz,gravity:0,launch:3500,trace:true});sim.step({yaw:.2,pitch:.4});const crossing=prefixOnly(sim),angle=Math.PI/2-sampleMotion(link,crossing.time).yaw;vector(sim.state.velocity,rotateY(crossing.velocity,angle));close(sim.state.yaw,.2+angle);close(sim.state.pitch,.4);assert.ok(crossing.time<sim.state.time);
  }
});
test('terminal selection preserves the existing tick-end portal cooldown eligibility',()=>{
  for(const hz of [66,100]) {
    const sim=createSimulation(scene([portal()]),{hz,gravity:0,launch:3500});sim.step();assert.equal(sim.state.teleports,1);let cooldown=.35,teleports=1;
    for(let tick=0;tick<Math.ceil(.35*hz)+2;tick++) {sim.setState({position:[0,100,0],velocity:[0,0,-3500]});cooldown=Math.max(0,cooldown-1/hz);const eligible=cooldown<=0;sim.step();if(eligible){teleports++;cooldown=.35;}assert.equal(sim.state.teleports,teleports);assert.equal(sim.state.invalid,false);}
  }
});

test('checkpoint and split before a void surface survive with source-only boost and gravity',()=>{
  for(const hz of [66,100]) {
    const objects=[box('booster','early-boost',[0,100,-10],[100,100,200],{strength:900,direction:[1,0,0]}),box('checkpoint','early-checkpoint',[0,100,-2.5],[100,100,1]),box('split','early-split',[0,100,-4.5],[100,100,1]),box('wall','fatal-face',[0,100,-40],[100,100,2],{surface:'void'}),box('checkpoint','late-checkpoint',[0,100,-30],[100,100,1])],sim=createSimulation(scene(objects),{hz,gravity:800,launch:3500,trace:true});sim.step({yaw:.3,pitch:.4});
    assert.equal(sim.state.falls,1);assert.equal(sim.state.assisted,true);assert.equal(sim.state.invalid,false);assert.equal(sim.state.checkpoint.id,'early-checkpoint');vector(sim.state.velocity,[0,-400/hz,-3500]);close(sim.state.position[2],-2);close(sim.state.position[1],100-400/hz*2/3500);close(sim.state.yaw,.3);close(sim.state.pitch,.4);assert.deepEqual(sim.state.events.map(e=>e.type),['boost','checkpoint','split','fall','recover']);
    const contact=sim.state.trace.contacts.at(-1);assert.equal(contact.response,'void');assert.ok(sim.state.trace.triggers.every(hit=>hit.time<contact.time));close(sim.state.trace.triggers.find(hit=>hit.id==='early-boost').occupancy,contact.time);assert.ok(sim.state.trace.segments.every(segment=>segment.t1<=contact.time));assert.ok(!sim.state.trace.triggers.some(hit=>hit.id==='late-checkpoint'));
  }
});
test('fatal solid ties reject simultaneous checkpoints and portals while earlier checkpoints survive',()=>{
  for(const hz of [66,100])for(const checkpointFront of [-2,-3,-4]) {
    const objects=[box('checkpoint','checkpoint',[0,100,checkpointFront-.5],[100,100,1]),portal({pos:[0,100,-4]}),box('wall','fatal-face',[0,100,-20],[100,100,2],{surface:'void'})],sim=createSimulation(scene(objects),{hz,gravity:0,launch:3500,trace:true});sim.step();assert.equal(sim.state.falls,1);assert.equal(sim.state.teleports,0);assert.equal(sim.state.checkpoint?.id??null,checkpointFront>-3?'checkpoint':null);close(sim.state.position[2],checkpointFront>-3?checkpointFront:0);assert.ok(!sim.state.events.some(event=>event.type==='teleport'));assert.equal(sim.state.trace.contacts.at(-1).response,'void');
  }
});
test('checkpoint before a crush or kinematic speed failure survives with the failure reason intact',()=>{
  for(const hz of [66,100])for(const type of ['crush','overrun']) {
    const obstacles=type==='crush'?[-1,1].map(side=>box('wall','crusher-'+side,[side*25,100,-40],[2,200,160],{motion:{type:'oscillate',axis:[-side,0,0],amplitude:100,period:.5,phase:0,rotation:0}})):[box('wall','overrun-wall',[-50,100,-40],[2,200,160],{motion:{type:'oscillate',axis:[1,0,0],amplitude:1500,period:.5,phase:0,rotation:0}})];
    const sim=createSimulation(scene([box('checkpoint','early-checkpoint',[0,100,-2.5],[100,100,1]),box('split','early-split',[0,100,-3.5],[100,100,1]),...obstacles]),{hz,gravity:0,launch:3500,trace:true});sim.step();assert.equal(sim.state.falls,1);assert.equal(sim.state.checkpoint.id,'early-checkpoint');vector(sim.state.position,[0,100,-2]);vector(sim.state.velocity,[0,0,-3500]);assert.equal(sim.state.invalid,type==='crush'?false:'kinematic-speed-limit');assert.deepEqual(sim.state.events.map(e=>e.type),['checkpoint','split',type==='crush'?'crush':'invalid','fall','recover']);close(sim.state.events.find(event=>event.type==='split').speed,3500);assert.equal(sim.state.trace.contacts.at(-1).response,type==='crush'?'crush':'kinematic-overrun');
  }
});
test('checkpoint before the finite contact-manifold budget survives an explicit assisted recovery',()=>{
  for(const hz of [66,100]) {
    const triangles=[];for(let i=0;i<SIMULATION_LIMITS.maxContactPlanes+1;i++) {const angle=i*Math.PI*2/(SIMULATION_LIMITS.maxContactPlanes+1),height=(x,z)=>Math.cos(angle)*x+Math.sin(angle)*(z+30),a=[-1000,0,1000],b=[1000,0,1000],c=[1000,0,-1000],d=[-1000,0,-1000];for(const face of [[a,b,c],[a,c,d]])triangles.push(face.map(([x,,z])=>[x,height(x,z),z]));}
    const compiled={...scene([box('checkpoint','early-checkpoint',[0,40,-2.5],[100,100,1]),{kind:'ramp',id:'crowded-intersection',triangles}]),spawn:[0,46,0]},sim=createSimulation(compiled,{hz,gravity:0,launch:0,trace:true});sim.setState({velocity:[0,-3500,-3500]});sim.step();assert.equal(sim.state.invalid,'contact-manifold-budget');assert.equal(sim.state.falls,1);assert.equal(sim.state.assisted,true);assert.equal(sim.state.checkpoint.id,'early-checkpoint');vector(sim.state.position,[0,44,-2]);vector(sim.state.velocity,[0,-3500,-3500]);assert.deepEqual(sim.state.events.map(e=>e.type),['checkpoint','collision-budget','fall','recover']);assert.ok(sim.state.metrics.contactPlanes>SIMULATION_LIMITS.maxContactPlanes);assert.ok(sim.state.trace.triggers[0].time<sim.state.trace.segments.at(-1).t1);
  }
});
