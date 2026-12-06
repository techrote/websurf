import test from 'node:test';
import assert from 'node:assert/strict';
import {getNoixturAtlas} from './xenofx-noixtur.mjs';
import {WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS} from './xenofx-materials.mjs';
test('terminal atlas reuse is bound to the actual eight-level owned atlas',()=>{
 const levels=getNoixturAtlas();assert.equal(levels.length,8);assert.equal(levels[0].width,128);assert.equal(levels[7].width,1);assert.equal(levels[7].height,1);assert.equal(levels[7].data.length,4);
 for(const s of [WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS]){assert.match(s,/if\(lod>=7\.0\)/);assert.match(s,/first\*weights\.x\+first\*weights\.y\+first\*weights\.z/);}
});
test('material dependency guards retain both fallback noise fields and every alpha-dependent style',()=>{
 for(const s of [WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS]){
  assert.match(s,/if\(style==3\|\|style==4\|\|style==8\)/);
  assert.match(s,/if\(style==3\|\|style==4\)/);
  assert.match(s,/style==2\|\|style==4\|\|style==9\|\|xp/);
  assert.match(s,/3\.17/);
  assert.match(s,/xenoReliefNormal/);
 }
});
