import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {XENOSCAPE_FORMATION_TYPES,buildXenoscapeFormation,createXenoscapeFormationGeometry} from './xenoscape-formation-geometry.mjs';

test('seven visual formation meshes are deterministic, bounded, indexed and nondegenerate',()=>{
  const fingerprints=new Set();
  for(const type of XENOSCAPE_FORMATION_TYPES) {
    const a=buildXenoscapeFormation(type),b=buildXenoscapeFormation(type);
    assert.deepEqual(a,b,type+' deterministic authored construction');
    assert.ok(a.vertices>=30&&a.vertices<=2048);assert.ok(a.triangles>=40&&a.triangles<=3000);
    assert.ok(a.positions.every(value=>Number.isFinite(value)&&Math.abs(value)<=.500001));
    assert.ok(a.indices.every(index=>index<a.vertices));
    fingerprints.add(JSON.stringify(Array.from(a.positions)));
    for(let i=0;i<a.indices.length;i+=3) {
      const vertices=Array.from(a.indices.slice(i,i+3),index=>Array.from(a.positions.slice(index*3,index*3+3)));
      const [p,q,r]=vertices,u=q.map((value,axis)=>value-p[axis]),v=r.map((value,axis)=>value-p[axis]);
      const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      assert.ok(Math.hypot(...cross)>1e-9,type+' contains no degenerate triangle');
    }
    const geometry=createXenoscapeFormationGeometry(THREE,type);
    assert.equal(geometry.userData.xenoscapeVisualOnly,true);assert.equal(geometry.userData.triangles,a.triangles);
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    assert.ok(geometry.boundingSphere.radius<=Math.sqrt(3)/2+.00001);geometry.dispose();
  }
  assert.equal(fingerprints.size,7);assert.throws(()=>buildXenoscapeFormation('unknown'),/Unknown/);
});
