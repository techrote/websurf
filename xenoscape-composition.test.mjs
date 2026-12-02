import test from 'node:test';
import assert from 'node:assert/strict';
import {createXenoComposition,validateXenoComposition,parseXenoComposition,exportXenoComposition,sampleXenoComposition,createXenoCompositionStore,XENO_COMPOSITION_KEY} from './xenoscape-composition.mjs';
import {getXenoscapePreset} from './xenoscape-catalogue.mjs';
import {getXenoscapeCourseVisuals,buildXenoscapePath,xenoscapePathProgress} from './xenoscape-course-visuals.mjs';
import {getCourse} from './courses.mjs';
import {hashData} from './replay.mjs';
const course=getCourse('cellular-descent'),courseHash=hashData(course),sidecar=getXenoscapeCourseVisuals(course.id,{courseHash});
const fresh=()=>createXenoComposition({courseId:course.id,courseHash,name:'Cellular region study',profile:getXenoscapePreset('classic'),sidecar,getPreset:getXenoscapePreset});
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};};

test('portable regional composition preserves full profiles and visual-only landmarks without changing a course identity',()=>{
  const before=JSON.stringify(course),composition=fresh(),roundTrip=parseXenoComposition(exportXenoComposition(composition),courseHash);
  assert.deepEqual(roundTrip,composition);assert.equal(composition.regions.length,sidecar.regions.length);assert.equal(composition.landmarks.length,sidecar.landmarks.length);
  assert.ok(composition.landmarks.every(item=>item.colliding===false));assert.equal(JSON.stringify(course),before);assert.equal(hashData(course),courseHash);
  for(const id of ['planetfall','nebular-gorge','infinite-cathedral','spectral-watershed']){const d=getCourse(id),hash=hashData(d);assert.doesNotThrow(()=>createXenoComposition({courseId:id,courseHash:hash,sidecar:getXenoscapeCourseVisuals(id,{courseHash:hash}),getPreset:getXenoscapePreset}));}
});
test('regional imports reject mismatched geometry, collisions, malformed fields and allocation extremes atomically',()=>{
  const valid=fresh();assert.throws(()=>parseXenoComposition(exportXenoComposition(valid),'different-course'),/different course content/);
  for(const mutate of [v=>{v.landmarks[0].colliding=true;},v=>{v.landmarks[0].size[0]=1e9;},v=>{v.landmarks[0].position[1]=NaN;},v=>{v.regions[0].at=.1;},v=>{v.regions[1].at=0;},v=>{v.regions[1].id=v.regions[0].id;},v=>{v.regions[0].profile.clouds.cacheResolution=8192;},v=>{v.version=99;},v=>{v.unrecognized=true;}]){const next=structuredClone(valid);mutate(next);assert.throws(()=>validateXenoComposition(next));}
  assert.throws(()=>parseXenoComposition(exportXenoComposition(valid).replace('"name": "Cellular region study"','"name": "Cellular region study", "__proto__": {}')));
});
test('stateless regional sampling remains continuous through boundaries, reversals and explicit hard cuts',()=>{
  const composition=fresh();composition.regions=composition.regions.slice(0,2);composition.regions[1].at=.5;composition.transitionWidth=.1;
  const before=JSON.stringify(composition),left=sampleXenoComposition(composition,.499999),right=sampleXenoComposition(composition,.500001);
  assert.ok(Math.abs(left.profile.optics.exposure-right.profile.optics.exposure)<.001);assert.ok(Math.abs(left.blend-right.blend)<.001);
  sampleXenoComposition(composition,1);assert.deepEqual(sampleXenoComposition(composition,0).profile,composition.regions[0].profile);
  composition.transitionWidth=0;assert.equal(sampleXenoComposition(composition,.5).regionId,composition.regions[1].id);
  composition.transitionWidth=.1;assert.equal(JSON.stringify(composition),before);
});
test('custom course path sampling reads real stage geometry without mutable progress state',()=>{
  const d=getCourse('loom'),before=JSON.stringify(d),path=buildXenoscapePath(d),nearEnd=path.path.at(-1),start=path.path[0];
  assert.ok(xenoscapePathProgress(path,nearEnd.position,{stageIndex:nearEnd.stageIndex})>.99);
  assert.equal(xenoscapePathProgress(path,start.position,{stageIndex:0}),0);assert.equal(JSON.stringify(d),before);
});
test('composition persistence is content-scoped, rejects bad replacement and survives blocked storage in memory',()=>{
  const storage=memory(),store=createXenoCompositionStore(storage),initial=fresh();store.save(initial);
  const invalid=structuredClone(initial);invalid.regions=[];assert.throws(()=>store.save(invalid));assert.deepEqual(store.get(courseHash),initial);
  assert.deepEqual(createXenoCompositionStore(storage).get(courseHash),initial);assert.equal(store.get('not-the-course'),null);
  const blocked=createXenoCompositionStore({getItem(){return null;},setItem(){throw Error('quota');}});assert.equal(blocked.save(initial).saved,false);assert.deepEqual(blocked.get(courseHash),initial);assert.match(blocked.snapshot().warning,/quota/);
  storage.setItem(XENO_COMPOSITION_KEY,'{"format":"websurf-xenoscape-compositions","version":99,"entries":{}}');assert.equal(createXenoCompositionStore(storage).get(courseHash),null);
});
