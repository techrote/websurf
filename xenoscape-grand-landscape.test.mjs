import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getCourse,courses,compileCourse} from './courses.mjs';
import {getXenoscapeCourseVisuals,grandLandscapeEnvelope,grandLandmarkClearance,GRAND_LANDSCAPE_TYPES,validateXenoscapeVisuals} from './xenoscape-course-visuals.mjs';
import {buildXenoscapeFormation} from './xenoscape-formation-geometry.mjs';
const ids=['open-valley-descent','amber-switchbacks','prismatic-longwater','celestial-escarpment'];
test('grand geological formations are bounded, deterministic and separate from collision',()=>{
 for(const type of GRAND_LANDSCAPE_TYPES){
  const a=buildXenoscapeFormation(type),b=buildXenoscapeFormation(type);
  assert.deepEqual(a,b);assert.ok(a.vertices<=2048);assert.ok(a.triangles<=3000);assert.ok([...a.positions].every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
  assert.ok([...a.indices].every(i=>i<a.vertices));
 }
 assert.equal(courses.length,48);
 assert.equal(createHash('sha256').update(JSON.stringify(courses.map(c=>getCourse(c.id)))).digest('hex'),'ff3869fe8690695e0e4a97ce50d4d26c3645420291f7a0cdadb970e8b3decae0');
});
test('all four grand routes have a deep non-recoverable basin and bounded perimeter massifs',()=>{
 for(const id of ids){
  const doc=getCourse(id),compiled=compileCourse(doc),envelope=grandLandscapeEnvelope(doc),sidecar=validateXenoscapeVisuals(getXenoscapeCourseVisuals(id)),clear=grandLandmarkClearance(doc);
  assert.equal(envelope.killY,compiled.killY);
  const basins=sidecar.landmarks.filter(l=>l.type==='fractured-basin'),massifs=sidecar.landmarks.filter(l=>l.type==='massif');
  assert.equal(basins.length,1);assert.equal(massifs.length,14,id);
  const top=basins[0].position[1]+basins[0].size[1]*.5;
  assert.ok(top<=compiled.killY-950);assert.ok(massifs.every(l=>clear(l,256)));
  assert.ok([...basins,...massifs].every(l=>l.colliding===false));
  assert.ok(sidecar.landmarks.length<=160);
  const addedTriangles=[...basins,...massifs].reduce((n,l)=>n+buildXenoscapeFormation(l.type).triangles,0);
  assert.ok(addedTriangles<=15000,'bounded visual-only geometry budget');
  assert.ok(compiled.objects.every(o=>!o.id.includes('landmark')));
  console.log('LANDSCAPE',JSON.stringify({id,killY:compiled.killY,basinTop:top,massifs:massifs.length,landmarks:sidecar.landmarks.length,addedTriangles}));
 }
});

test('actual scene landmark owner retains competitive and Classic resource boundaries',async()=>{
 const THREE=await import('./vendor/three.module.js'),{createXenoscapeLandmarks}=await import('./xenoscape-landmarks.mjs');
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),landmarks=createXenoscapeLandmarks(scene);
 landmarks.load(getXenoscapeCourseVisuals('prismatic-longwater').landmarks);
 camera.position.set(0,2000,0);landmarks.update(camera,{enabled:true,tier:'balanced'});
 assert.equal(landmarks.stats().terrainLandmarks,15);assert.ok(landmarks.stats().visibleTerrainTriangles>0);
 landmarks.update(camera,{enabled:true,tier:'competitive'});assert.equal(landmarks.stats().visibleTerrainTriangles,0);
 landmarks.update(camera,{enabled:false,tier:'classic'});assert.equal(landmarks.stats().visibleLandmarks,0);
 landmarks.dispose();assert.equal(scene.children.length,0);
});
