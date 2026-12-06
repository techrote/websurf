import test from 'node:test';
import assert from 'node:assert/strict';
import {createXenoWorkloadMemo,planXenoWorkload} from './xenofx-cache.mjs';
import {normaliseXenoProfile,getXenoQuality} from './xenofx-profile.mjs';
test('one-entry planning memo is value-keyed and matches direct planning under every relevant scalar edit',()=>{
 const memo=createXenoWorkloadMemo(),p=normaliseXenoProfile({enabled:true,quality:'balanced',clouds:{enabled:true},volume:{enabled:true},material:{style:'spectral'}});
 const options={backend:'webgpu',maxTextureDimension2D:8192,maxTextureDimension3D:128,adaptiveScale:1};
 let w=1920,h=1080;
 const check=()=>assert.deepEqual(memo.plan(p,w,h,options),planXenoWorkload(p,w,h,options));
 check();const first=memo.plan(p,w,h,options);p.clouds.density=3;p.sky.zenith=[.2,.3,.4];
 assert.equal(memo.plan(p,w,h,options),first,'non-allocation uniforms do not invalidate planning');
 for(const [obj,key,value] of [[p,'enabled',false],[p,'enabled',true],[p,'intensity',0],[p,'intensity',1],[p,'quality','extreme'],
 [p.clouds,'enabled',false],[p.clouds,'enabled',true],[p.clouds,'cacheResolution',80],[p.clouds,'raySteps',64],[p.clouds,'lightSteps',5],[p.clouds,'cacheInterval',20],
 [p.volume,'enabled',false],[p.volume,'enabled',true],[p.volume,'cacheResolution',48],[p.volume,'rate',4],[p.volume,'lightRate',3],
 [p.material,'style','classic'],[p.material,'style','prism'],[p.material,'reflection',0],[p.material,'reflection',1],[p.material,'detail',.9],
 [p.temporal,'feedback',true],[p.optics,'bloom',0],[p.optics,'darkBloom',1],[p.optics,'darkBloom',0],
 [options,'backend','webgl'],[options,'maxTextureDimension2D',1024],[options,'maxTextureDimension3D',32],[options,'adaptiveScale',.6]]){
  obj[key]=value;check();
 }
 w=1280;check();h=720;check();
 options.quality=getXenoQuality(p,{level:2});check();
 for(const [key,value] of Object.entries({enabled:false,tier:'competitive',budgetMs:3,cloudCacheResolution:24,volumeCacheResolution:16,cloudRaySteps:8,volumeRaySteps:12,lightSteps:1,renderDivider:4,densityHz:2,lightHz:1,skyHz:2,textureBudgetMB:64,materialDetail:.2,feedback:false,bloom:false})){
  options.quality[key]=value;check();
 }
 options.quality.enabled=true;check();delete options.quality;check();
 assert.equal(memo.stats().entries,1);
});
test('steady cloned quality and animated presentation edits retain the same plan',()=>{
 const p=normaliseXenoProfile({enabled:true,quality:'balanced',clouds:{enabled:true},material:{style:'mineral'}}),q=getXenoQuality(p);
 const memo=createXenoWorkloadMemo(),first=memo.plan(p,1920,1080,{quality:q});
 for(let i=0;i<10000;i++){p.clouds.density=i%9;assert.equal(memo.plan(p,1920,1080,{quality:{...q}}),first);}
 assert.deepEqual(memo.stats(),{hits:10000,misses:1,entries:1});
});
