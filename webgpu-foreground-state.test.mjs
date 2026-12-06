import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleOpaqueDraw,createForegroundEncoder} from './webgpu-foreground-state.mjs';
import {WORLD_SHADER} from './webgpu-world-shaders.mjs';
const ordinary=()=>({object:{isMesh:true},topology:'triangle-list',material:{transparent:false,opacity:1,map:null,alphaTest:0},texture:null});
test('only proven opaque untextured depth-writing meshes select opaque specialization',()=>{
 assert.equal(eligibleOpaqueDraw(ordinary(),true,true),true);
 for(const mutation of [d=>d.material.transparent=true,d=>d.material.opacity=.999,d=>d.material.map={},d=>d.texture={},d=>d.material.alphaTest=.1,d=>d.material.alphaHash=true,d=>d.material.alphaToCoverage=true,d=>d.object.isMesh=false,d=>d.topology='line-list']){
  const d=ordinary();mutation(d);assert.equal(eligibleOpaqueDraw(d,true,true),false);
 }
 assert.equal(eligibleOpaqueDraw(ordinary(),false,true),false);assert.equal(eligibleOpaqueDraw(ordinary(),true,false),false);
});
test('pass-local state reuse never suppresses a draw or dynamic object offset',()=>{
 const calls=[],pass=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
 const encoder=createForegroundEncoder(pass,'object'),a={vertexBuffer:'v1',indexBuffer:'i1'},b={vertexBuffer:'v1',indexBuffer:null},c={vertexBuffer:'v2',indexBuffer:'i2'};
 encoder.draw('opaque','white',a,0,6,0);
 encoder.draw('opaque','white',a,256,12,6);
 encoder.draw('terrain','white',b,512,3,0);
 encoder.draw('opaque','white',a,768,6,0);
 encoder.draw('general','map',c,1024,18,3);
 assert.deepEqual(calls.filter(c=>c[0]==='draw'||c[0]==='drawIndexed'),[['drawIndexed',6,1,0],['drawIndexed',12,1,6],['draw',3,1,0],['drawIndexed',6,1,0],['drawIndexed',18,1,3]]);
 assert.deepEqual(calls.filter(c=>c[0]==='setBindGroup'&&c[1]===1).map(c=>c[3][0]),[0,256,512,768,1024]);
 assert.deepEqual(encoder.counts,{pipelineBinds:4,textureBinds:2,vertexBinds:2,indexBinds:2,objectBinds:5,draws:5,indexedDraws:4});
 const next=createForegroundEncoder(pass,'new-object');next.draw('general','map',c,0,3,0);assert.equal(next.counts.pipelineBinds,1);assert.equal(next.counts.textureBinds,1);assert.equal(next.counts.indexBinds,1);
});
test('opaque and general fragments share all material and lighting operations; terrain remains isolated',()=>{
 const opaque=WORLD_SHADER.slice(WORLD_SHADER.indexOf('@fragment fn fsOpaque'),WORLD_SHADER.indexOf('// Closed opaque terrain'));
 assert.match(opaque,/shadeForeground\(input,front,vec4<f32>\(1.0\)\)/);
 assert.doesNotMatch(opaque,/textureSample|discard/);
 assert.match(WORLD_SHADER,/fn shadeForeground[\s\S]*xenoMaterial\(/);
});
