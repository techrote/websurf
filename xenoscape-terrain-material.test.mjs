import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {buildXenoscapeFormation,createXenoscapeFormationGeometry,geologicalVertexColors} from './xenoscape-formation-geometry.mjs';
import {createXenoscapeLandmarks} from './xenoscape-landmarks.mjs';
import {getXenoscapeCourseVisuals} from './xenoscape-course-visuals.mjs';
import {WORLD_SHADER} from './webgpu-world-shaders.mjs';
test('bounded vertex geology preserves mesh positions, triangles and deterministic linear colour',()=>{
 for(const type of ['massif','fractured-basin']){
  const data=buildXenoscapeFormation(type),g=createXenoscapeFormationGeometry(THREE,type);
  const a=geologicalVertexColors(data.positions,type),b=geologicalVertexColors(data.positions,type);
  assert.deepEqual(a,b);assert.deepEqual(g.attributes.position.array,data.positions);assert.deepEqual(g.index.array,data.indices);
  assert.deepEqual(g.attributes.color.array,a);assert.ok(a.every(v=>Number.isFinite(v)&&v>=.7&&v<=1.3));
  assert.ok(Math.max(...a)-Math.min(...a)>.15);g.dispose();
 }
 const legacy=createXenoscapeFormationGeometry(THREE,'spire');assert.equal(legacy.getAttribute('color'),undefined);legacy.dispose();
});
test('landmark owner isolates cheap opaque Lambert terrain from inherited formations',()=>{
 const scene=new THREE.Scene(),owner=createXenoscapeLandmarks(scene),camera=new THREE.PerspectiveCamera();
 const items=getXenoscapeCourseVisuals('prismatic-longwater').landmarks;owner.load(items);
 const group=scene.children[0],terrain=group.children.filter(o=>o.userData.xenoscapeTerrain),ordinary=group.children.filter(o=>!o.userData.xenoscapeTerrain);
 assert.equal(terrain.length,15);assert.ok(ordinary.length>0);
 for(const mesh of terrain){assert.equal(mesh.material.isMeshLambertMaterial,true);assert.equal(mesh.material.userData.websurfTerrain,true);assert.equal(mesh.material.vertexColors,true);assert.equal(mesh.material.side,THREE.FrontSide);assert.equal(mesh.material.depthWrite,true);assert.equal(mesh.material.transparent,false);assert.equal(mesh.renderOrder,100);}
 for(const mesh of ordinary){assert.equal(mesh.material.isMeshStandardMaterial,true);assert.notEqual(mesh.material.userData.websurfTerrain,true);assert.equal(mesh.renderOrder,0);}
 owner.update(camera,{enabled:true,tier:'balanced'});assert.ok(owner.stats().visibleTerrainTriangles>0);assert.ok(owner.stats().geologicalMaterials>0);
 owner.update(camera,{enabled:true,tier:'competitive'});assert.equal(owner.stats().visibleTerrainTriangles,0);
 owner.dispose();assert.equal(scene.children.length,0);
});
test('specialized opaque terrain fragment retains metric fog and cannot call expensive material graph',()=>{
 const entry=WORLD_SHADER.slice(WORLD_SHADER.indexOf('@fragment fn fsTerrain'));
 assert.ok(entry.includes('input.color'));assert.ok(entry.includes('frame.fog'));assert.ok(entry.includes('object.emission'));
 assert.doesNotMatch(entry,/textureSample|xenoMaterial\(|discard|xenoEnvironment\(/);
 assert.match(WORLD_SHADER,/@fragment fn fs\(/);
});
