import test from 'node:test';
import assert from 'node:assert/strict';
import {XENO_MATERIALS,XENO_MATERIAL_BLENDS,validateXenoProfile,exportXenoProfile,parseXenoProfile} from './xenofx-profile.mjs';
import {packXenoParams} from './xenofx-shaders.mjs';
import {getXenoscapePreset,XENOSCAPE_PRESETS} from './xenoscape-catalogue.mjs';
import {WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS} from './xenofx-materials.mjs';
test('old shader material and blend codes stay fixed; new codes round-trip',()=>{
 assert.deepEqual(XENO_MATERIALS.slice(0,7),['classic','mineral','spectral','veins','obsidian','porcelain','voxel']);
 assert.deepEqual(XENO_MATERIAL_BLENDS.slice(0,4),['multiply','overlay','soft-light','screen']);
 for(const [id,style,blend] of [['aster-strata',7,4],['living-fault',8,5],['prismatic-obsidian',9,6]]){
  const p=validateXenoProfile(getXenoscapePreset(id)),params=packXenoParams(p);
  assert.equal(params[22*4],style);assert.equal(params[34*4+1],blend);
  assert.deepEqual(parseXenoProfile(exportXenoProfile(p)),p);
  assert.equal(p.temporal.feedback,false);
 }
 assert.equal(XENOSCAPE_PRESETS.length,28);
 const p=validateXenoProfile({...getXenoscapePreset('aster-strata'),material:{...getXenoscapePreset('aster-strata').material,blend:'color-burn'}});
 assert.equal(packXenoParams(p)[34*4+1],7);
});
test('reflection history endpoint selection agrees with original nested interpolation',()=>{
 for(const index of [0,1])for(const blend of [0,.1,.5,.9,1])for(const a of [0,.2,1,8])for(const b of [0,.3,2,17]){
  const mix=(x,y,t)=>x*(1-t)+y*t,old=mix(mix(b,a,index),mix(a,b,index),blend);
  const value=blend===0||blend===1?((index>.5)===(blend===1)?b:a):old;
  assert.equal(value,old);
 }
});
test('new material relief remains reflection-only and keeps the existing rideable guard',()=>{
 for(const shader of [WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS]){
  assert.match(shader,/style>=7/);assert.match(shader,/xenoReliefNormal/);
  assert.match(shader,/tangent\*\(8\.0\*detail/);assert.match(shader,/length\(perturb\)\*4\.0/);
  assert.match(shader,/reflectionNormal/);assert.match(shader,/\.35/);
  assert.doesNotMatch(shader,/discard|frag_depth|gl_FragDepth/);
 }
});
