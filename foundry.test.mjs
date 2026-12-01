import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {courses,getCourse,compileCourse} from './courses.mjs';
import {validate,validateDocument,normalizeDocument,diagnoseCourse,LIMITS} from './map-schema.mjs';
import {newObject,rampPoint,rampTriangles,validateObjects} from './scene-objects.mjs';
import {generateCourse,mutateCourse,generateStressCourse} from './course-generator.mjs';
import {createWorkshopModel} from './workshop-model.mjs';

const baseline=JSON.parse(readFileSync(new URL('./tests/fixtures/renaissance-geometry.json',import.meta.url),'utf8'));
assert.ok(courses.length>=25);
assert.deepEqual(courses.slice(0,18).map(course=>course.id),baseline.courses.map(course=>course.id),'original 18 catalog indices');
assert.deepEqual(courses.slice(18,23).map(course=>course.id),['loom','spiral-atrium','braid-junction','counterweight','springwell']);
assert.equal(courses[23].id,'meridian','the expedition appends without changing older course identities');
assert.equal(courses[24].id,'spillway','the channel course appends after the expedition');
assert.deepEqual(courses.slice(0,3).map(c=>c.id),['training-ridge','canyon','velocity']);
for(const c of courses){
  const d=getCourse(c.id);validateDocument(d);const compiled=compileCourse(d),check=diagnoseCourse(d);
  assert.ok(check.valid,c.id+': '+check.errors.join(', '));assert.ok(check.stats.triangles>0&&check.stats.triangles<=LIMITS.triangles);
  assert.deepEqual(compiled,compileCourse(JSON.parse(JSON.stringify(d))),c.id+' deterministic compile');
  const ids=compiled.objects.map(o=>o.id);assert.equal(ids.length,new Set(ids).size,c.id+' stable unique IDs');
  assert.equal(compiled.objects.filter(o=>o.kind==='finish').length,1);
  for(const o of compiled.objects){assert.ok(o.id);if(o.triangles)assert.ok(o.triangles.flat(2).every(Number.isFinite));else assert.ok(o.pos.every(Number.isFinite)&&o.size.every(v=>v>0));}
  assert.ok(d.mode!=='standard'||!d.objects.some(o=>o.kind==='gravity'));
}
for(let i=0;i<3;i++)assert.equal(compileCourse(i).objects.filter(o=>o.kind==='teleport').length,0,'original physical gap course');
assert.deepEqual(compileCourse(0).spawn,[-180,465,-40],'original camera/eye spawn');
for(const kind of ['ribbon','helix','wave','bowl']){
  const o={...newObject(kind),d:2400,w:300,curve:130,drop:500};validateObjects([o]);
  const triangles=rampTriangles(o);assert.ok(triangles.length>2);assert.ok(triangles.flat(2).every(Number.isFinite));
  assert.deepEqual(rampPoint(o,0,0),[o.x,o.y,o.z]);if(kind==='bowl')assert.ok(rampPoint(o,1,.5)[1]>rampPoint(o,0,.5)[1],'bowl sides rise from centre');
}
const invalid=getCourse('glass-river');invalid.stages[1][7]=[1];assert.throws(()=>validateDocument(invalid),/links/);
assert.throws(()=>validate([[0,0,0,0,1000,400,1.5,[]],[1000,0,0,0,1000,400,1.5,[]]]),/Unreachable/);
const gravity=getCourse('tidal-bowl');gravity.mode='standard';assert.throws(()=>validateDocument(gravity),/LAB/);
const badProps=getCourse(0);badProps.stageProperties[0].x=1e20;assert.throws(()=>validateDocument(badProps),/Unsupported property/);
const badObject={...newObject(),x:Infinity};assert.throws(()=>validateObjects([badObject]),/Invalid x/);
const badMotion={...newObject(),motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:0,phase:0,rotation:360}};assert.throws(()=>validateObjects([badMotion]),/kinematic/);
const dense=getCourse(0);dense.stages=Array.from({length:64},(_,i)=>[0,0,0,0,1000,400,1.5,i<63?[i+1]:[]]);dense.stageProperties=dense.stages.map(()=>({shape:'bowl',segments:96}));assert.throws(()=>validateDocument(dense),/collision triangles/);
const overlap=getCourse(0);overlap.objects=[{...newObject(),x:-180,y:465,z:-40,w:200,h:200,d:200}];assert.ok(diagnoseCourse(overlap).warnings.some(s=>s.includes('Spawn overlaps')));
const v1={version:1,theme:0,stages:getCourse(3).stages,objects:[]};const migrated=normalizeDocument(v1);assert.equal(migrated.version,2);assert.equal(migrated.stageProperties.length,v1.stages.length);
for(let seed=0;seed<100;seed++){
  const a=generateCourse(seed,{technical:seed%2===0});assert.deepEqual(a,generateCourse(seed,{technical:seed%2===0}));assert.ok(diagnoseCourse(a).valid);
  const m=mutateCourse(getCourse('helix'),seed,.5);validateDocument(m);assert.deepEqual(m,mutateCourse(getCourse('helix'),seed,.5));
}
const stress=generateStressCourse();assert.equal(stress.stages.length,64);assert.equal(stress.objects.length,128);assert.ok(diagnoseCourse(stress).valid);
const model=createWorkshopModel(getCourse('foundry-ii')),initial=structuredClone(model.document);
assert.throws(()=>model.edit(d=>d.objects[0].w=-10));assert.deepEqual(model.document,initial);assert.equal(model.canUndo,false);
const copies=model.duplicateObjects([0,1]);assert.equal(copies.length,2);assert.equal(model.document.objects.length,initial.objects.length+2);assert.notEqual(model.document.objects[copies[0]].id,initial.objects[0].id);
model.edit(d=>d.objects[copies[0]].motion.amplitude=150);assert.notEqual(model.document.objects[0].motion.amplitude,150);
assert.equal(model.undo(),true);assert.equal(model.undo(),true);assert.deepEqual(model.document,initial);assert.equal(model.redo(),true);
model.deleteObjects(copies);assert.deepEqual(model.document,initial);
const stageModel=createWorkshopModel(v1),duplicate=stageModel.duplicateStage(0);assert.equal(duplicate,4);assert.equal(stageModel.document.stageProperties.length,5);assert.equal(diagnoseCourse(stageModel.document).valid,false);
stageModel.undo();stageModel.removeStage(1);for(const s of stageModel.document.stages)assert.ok(s[7].every(i=>i<3));stageModel.undo();assert.equal(stageModel.document.stages.length,4);
const linkModel=createWorkshopModel(getCourse(0));linkModel.duplicateStage(0);linkModel.linkStages(0,1);assert.ok(diagnoseCourse(linkModel.document).valid);assert.throws(()=>linkModel.linkStages(0,0),/different/);
console.log('Foundry PASS: '+courses.length+' courses, geometry/schema limits, 100 seeds, atomic editor history and link repair');
