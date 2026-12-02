import assert from 'node:assert/strict';
import {spillwayCourse} from './spillway-courses.mjs';
import {compileCourse,courses} from './courses.mjs';
import {diagnoseCourse,validateDocument} from './map-schema.mjs';
import {stageFrame} from './scene-compiler.mjs';

const document=spillwayCourse;
validateDocument(document);const check=diagnoseCourse(document),compiled=compileCourse(document);
assert.equal(check.valid,true);assert.equal(document.mode,'standard');assert.equal(document.stages.length,5);
assert.equal(document.stageProperties.filter(properties=>properties.shape==='bowl').length,4);
assert.equal(check.stats.physicalLinks,4);assert.equal(check.stats.joinedSeams,3);
assert.ok(check.connections[0].horizontalGap>=200&&check.connections[0].verticalGap<0,'ridge/channel connection is an explicit lower flight');
for(const connection of check.connections.slice(1)){
  assert.ok(connection.distance<1e-7&&connection.edgeMismatch<1e-7,'channel cross-sections match exactly');
  assert.ok(Math.abs(connection.headingDelta)<1e-7&&Math.abs(connection.pitchDelta)<1e-7,'alternating channel bends meet at the same tangent');
}
assert.equal(compiled.objects.some(object=>object.kind==='teleport'||object.kind==='gravity'||object.kind==='booster'||object.motion),false);
assert.equal(compiled.objects.filter(object=>object.kind==='split').length,5);
assert.deepEqual(compileCourse(JSON.parse(JSON.stringify(document))),compiled,'ordinary schema retains the whole line');
for(let stage=1;stage<5;stage++){
  let surf=0,total=0;
  for(const object of compiled.objects.filter(object=>object.stage===stage&&object.kind==='ramp'))for(const triangle of object.triangles){
    const a=triangle[1].map((value,i)=>value-triangle[0][i]),b=triangle[2].map((value,i)=>value-triangle[0][i]);
    const normal=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];total++;
    if(Math.abs(normal[1])/Math.hypot(...normal)<=.7)surf++;
  }
  assert.ok(surf/total>.65,'the channel retains substantial steep wall area as well as grounded recovery');
}
for(const [id,stage,t,side] of [['spillway-high-water-ledge',2,.74,'right'],['spillway-raceway-ledge',3,.65,'left']]){
  const object=document.objects.find(object=>object.id===id),edge=stageFrame(document.stages[stage],document.theme,document.stageProperties[stage],t)[side];
  assert.ok(Math.abs(object.y+object.h/2-(edge[1]-20))<1e-7,'recovery ledge sits just below the actual outer lip');
}
assert.equal(courses[24].id,document.id,'the qualified channel course appends without changing the previous 24 indices');
assert.equal(document.design.disposition,'promote');
console.log(`Spillway geometry PASS: five physical stages, three exact channel seams, explicit ridge flight, ${check.stats.triangles} triangles and useful outer-lip ledges. Owner feel remains pending.`);
