import test from 'node:test';
import assert from 'node:assert/strict';
import {normaliseXenoProfile,getXenoQuality} from './xenofx-profile.mjs';
import {planXenoWorkload,XenoCadence,XenoHistoryState,xenoHash,rayBoxSpan,depthToRayDistance} from './xenofx-cache.mjs';
import {packXenoParams,XENO_UNIFORM_FLOATS} from './xenofx-shaders.mjs';

test('quality tiers respect optional allocation bounds at maximum dimensions',()=>{
  for(const backend of ['webgl','webgpu'])for(const quality of ['classic','competitive','performance','balanced','immersive','extreme']){
    const profile=normaliseXenoProfile({enabled:true,quality,clouds:{enabled:true,cacheResolution:128},volume:{enabled:true,cacheResolution:128},temporal:{feedback:true},optics:{bloom:2,darkBloom:1}});
    const plan=planXenoWorkload(profile,16384,16384,{backend,maxTextureDimension2D:8192,maxTextureDimension3D:64});
    assert.ok(plan.width<=8192&&plan.height<=8192);assert.ok(plan.cloudEdge<=64&&plan.volumeEdge<=64);assert.equal(plan.allocationLimited,false);
    assert.ok(plan.estimatedBytes<=plan.budgetBytes*.68+1024,backend+' '+quality);assert.ok(plan.cloudSteps<=64&&plan.volumeSteps<=64);
  }
});
test('disablement eliminates cache work and adaptive quality preserves artistic parameters',()=>{
  const profile=normaliseXenoProfile({enabled:true,quality:'extreme',clouds:{enabled:true,cacheResolution:128,raySteps:192},volume:{enabled:true}}),before=JSON.stringify(profile);
  const plan=planXenoWorkload(profile,1920,1080,{quality:getXenoQuality(profile,{level:3})});assert.equal(plan.actualQuality,'performance');assert.equal(plan.cloudEdge,24);assert.equal(plan.cloudSteps,16);assert.equal(plan.skyWidth,512);assert.equal(JSON.stringify(profile),before);
  const competitive=planXenoWorkload(profile,1920,1080,{quality:getXenoQuality(profile,{level:4})});assert.equal(competitive.actualQuality,'competitive');assert.equal(competitive.skyWidth,256);
  const disabled=planXenoWorkload({...profile,enabled:false},1920,1080);assert.equal(disabled.estimatedBytes,0);assert.equal(disabled.cloudHz,0);assert.equal(disabled.cloudSteps,0);assert.equal(disabled.volumeEdge,0);
});
test('generation clocks drop stall debt and handle generator edits, pause and rewind',()=>{
  const clock=new XenoCadence();assert.equal(clock.sample(0,4,'a').due,true);assert.equal(clock.sample(.1,4,'a').due,false);assert.equal(clock.sample(100,4,'a').due,true);assert.equal(clock.generations,2);assert.equal(clock.sample(100,4,'a').due,false);assert.equal(clock.sample(101,4,'a',{paused:true}).due,false);assert.equal(clock.sample(101,4,'changed',{paused:true}).due,true);assert.equal(clock.sample(0,4,'changed').due,true);assert.equal(clock.clockRewinds,1);assert.equal(clock.sample(10000,0,'off').due,false);
});
test('paused profile replacement publishes its new generation and cannot retain the previous preset',()=>{
  const clock=new XenoCadence();assert.equal(clock.sample(0,4,'old',{paused:true}).blend,1);
  const replaced=clock.sample(0,4,'new',{paused:true});assert.equal(replaced.due,true);assert.equal(replaced.blend,1);
  for(let i=0;i<10;i++){const held=clock.sample(0,4,'new',{paused:true});assert.equal(held.due,false);assert.equal(held.blend,1);}
  const resumed=clock.sample(.25,4,'new');assert.equal(resumed.due,true);assert.equal(resumed.blend,0);assert.equal(clock.sample(.375,4,'new').blend,.5);
});
test('metric depth clips oblique rays, inside volumes and parallel misses',()=>{
  assert.ok(Math.abs(depthToRayDistance(0,.5,60000)-.5)<1e-8);assert.equal(depthToRayDistance(1,.5,60000,.5),120000);
  assert.deepEqual(rayBoxSpan([0,0,10],[0,0,-1],[0,0,0],[10,10,10]),[5,15]);assert.deepEqual(rayBoxSpan([0,0,0],[0,0,-1],[0,0,0],[10,10,10],3),[0,3]);assert.equal(rayBoxSpan([6,0,0],[0,0,-1],[0,0,0],[10,10,10]),null);assert.equal(rayBoxSpan([0,0,10],[0,0,-1],[0,0,0],[10,10,10],4),null);
});
test('artistic history invalidates cuts and explicit lifecycle discontinuities',()=>{
  const history=new XenoHistoryState();history.observeCamera([0,0,0],[0,0,-1]);history.complete();history.observeCamera([10,0,0],[0,0,-1]);assert.equal(history.valid,true);history.observeCamera([10,0,0],[1,0,0]);assert.equal(history.valid,false);assert.equal(history.lastReset,'camera discontinuity');history.complete();history.invalidate('respawn');assert.equal(history.age,0);assert.equal(history.lastReset,'respawn');
});
test('uniform packing is finite and uses the host environmental clock once',()=>{
  const profile=normaliseXenoProfile({enabled:true,animationSpeed:4,seed:1291,debugView:'volume',clouds:{enabled:true,depthSoftness:.2,lightSteps:0,edgeFade:0}}),plan=planXenoWorkload(profile,1920,1080),p=packXenoParams(profile,{time:3,width:1920,height:1080},plan);
  assert.equal(p.length,XENO_UNIFORM_FLOATS);assert.ok(p.every(Number.isFinite));assert.equal(p[3],3);assert.equal(p[30*4],200);assert.equal(p[13*4+3],0);assert.equal(p[35*4+2],0);assert.equal(p[28*4+3],2);assert.equal(p[23*4+3],1291);assert.equal(xenoHash(1291,1,2,3),xenoHash(1291,1,2,3));assert.notEqual(xenoHash(1291,1,2,3),xenoHash(1292,1,2,3));
});
