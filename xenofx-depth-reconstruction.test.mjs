import test from 'node:test';
import assert from 'node:assert/strict';
import {packXenoParams,VOLUME_RAY_WGSL,COMPOSITE_WGSL} from './xenofx-shaders.mjs';
import {VOLUME_RAY_GLSL,COMPOSITE_GLSL} from './xenofx-glsl.mjs';
test('paired depth target dimensions are packed in previously unused uniform slot',()=>{
 const p=packXenoParams({},{},{rayWidth:241,rayHeight:135});assert.equal(p[144],241);assert.equal(p[145],135);assert.equal(p.length,192);
});
test('depth producer and consumer retain scene distance at the same explicit ray texel centres',()=>{
 assert.match(VOLUME_RAY_WGSL,/out.depth=vec2f\(xp.p\[3\].w,metricDepth/);
 assert.match(VOLUME_RAY_GLSL,/outDepth.g=metricDepth/);
 for(const [code,pattern] of [[COMPOSITE_WGSL,/textureLoad\(volumeDepth,pixel,0\)\.rg/],[COMPOSITE_GLSL,/texelFetch\(volumeDepth,pixel,0\)\.rg/]]){
  assert.match(code,pattern);assert.match(code,/depths\.x>d\+max/);assert.match(code,/abs\(depths\.y-d\)/);
 }
});
test('reconstruction retains exactly the old weighting with stored metric depth',()=>{
 let seed=23981;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<4096;i++){
  const d=1+rand()*30000,softness=1+rand()*1000,fx=i%5?rand():0,fy=i%7?rand():1;
  const taps=Array.from({length:4},(_,j)=>({spatial:(j%2?fx:1-fx)*(j>1?fy:1-fy),other:1+rand()*60000,depth:1+rand()*60000,color:rand()*16}));
  let old=0,oldW=0,next=0,nextW=0;
  for(const t of taps){const edge=Math.exp(-Math.min(30,Math.abs(t.other-d)/Math.max(1,d)*40)),weight=t.spatial*edge*(t.depth>d+softness?0:1);old+=weight*t.color;oldW+=weight;
   if(t.spatial===0||t.depth>d+softness)continue;const w=t.spatial*edge;next+=w*t.color;nextW+=w;
  }
  assert.equal(next/Math.max(.00001,nextW),old/Math.max(.00001,oldW));
 }
});
