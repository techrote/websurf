import {createXenoBindingCache} from './xenofx-bindings.mjs';
import { getNoixturAtlas } from './xenofx-noixtur.mjs';
import { normaliseXenoProfile } from './xenofx-profile.mjs';
import { createXenoWorkloadMemo, XenoCadence, XenoHistoryState, XENO_DONOR_REVISION } from './xenofx-cache.mjs';
import { XENO_UNIFORM_BYTES, packXenoParams, SKY_CACHE_WGSL, CLOUD_DENSITY_WGSL,
  VOLUME_DENSITY_WGSL, VOLUME_LIGHT_WGSL, VOLUME_RAY_WGSL, COMPOSITE_WGSL,
  BLOOM_MASK_WGSL, bloomBlurWGSL, DISPLAY_WGSL, FEEDBACK_WGSL, SKY_MIP_WGSL } from './xenofx-shaders.mjs';

/** Same-device optional environmental graph. The host alone submits commands.
 * Inputs are the foreground's linear HDR colour and its hardware depth32float.
 * No readback, second canvas, secondary adapter or simulation dependency exists.
 */
export async function createWebGPUXenoEffects({device, format = 'bgra8unorm', depthFormat = 'depth32float', retire: hostRetire} = {}) {
  if (!device) throw Error('XenoFX requires the host renderer device');
  if (depthFormat !== 'depth32float') throw Error('XenoFX expects sampleable depth32float');
  const d = device, B = GPUBufferUsage, U = GPUTextureUsage;
  const uniforms = new Float32Array(XENO_UNIFORM_BYTES / 4);
  const buffer = d.createBuffer({label:'XenoFX presentation parameters',size:XENO_UNIFORM_BYTES,usage:B.UNIFORM|B.COPY_DST});
  const sampler = d.createSampler({label:'XenoFX linear clamped fields',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',addressModeW:'clamp-to-edge'});
  const detailSampler=d.createSampler({label:'Noixtur periodic mip sampler',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'});
  const skySampler=d.createSampler({label:'SkySynth radiance mip sampler',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'clamp-to-edge'});
  const retired = new Set(), owned = new Set([buffer]);
  const bindingCache=createXenoBindingCache(),viewCache=new WeakMap(),layoutCache=new WeakMap();let textureViewsCreated=0;
  let disposed=false,profile=normaliseXenoProfile(),profileSignature='',inputProfileReference=null,plan=null,width=1,height=1;
  let cloud=[],volume=[],sky=[],ray=null,rayDepth=null,composite=null,bloom=[],feedback=[],cloudIndex=0,volumeIndex=0,skyIndex=0,historyIndex=0;
  let detail=null,materialGeneration=0,materialResourcesCache=null,lastTime=null,frames=0,lastPasses=[],lastError=null,qualityOverride=null,continuousMode=false;
  const clocks={cloud:new XenoCadence(),density:new XenoCadence(),light:new XenoCadence(),sky:new XenoCadence()},history=new XenoHistoryState();
  const workloadMemo=createXenoWorkloadMemo();
  const counts={cloudGenerations:0,densityGenerations:0,lightingUpdates:0,skyGenerations:0,allocations:0,releases:0};

  function retire(items) {
    const list=items.filter(Boolean);if(!list.length)return;
    // Drop strong references to retired textures before any subsequent pass binds.
    bindingCache.clear();
    for(const item of list){owned.delete(item);retired.add(item);viewCache.delete(item);}
    const finish=()=>{for(const item of list){try{item.destroy();}catch{}retired.delete(item);counts.releases++;}};
    if(hostRetire){hostRetire(list);for(const item of list)retired.delete(item);counts.releases+=list.length;}
    else d.queue.onSubmittedWorkDone().then(finish,finish);
  }
  function texture(label,w,h,format='rgba16float',depth=1,mipLevelCount=1) {
    const texture=d.createTexture({label,size:[w,h,depth],dimension:depth>1?'3d':'2d',format,mipLevelCount,
      usage:U.TEXTURE_BINDING|U.COPY_SRC|U.COPY_DST|(depth>1?U.STORAGE_BINDING:U.RENDER_ATTACHMENT)});
    owned.add(texture);counts.allocations++;return texture;
  }
  function volumeTexture(label,n) {
    const texture=d.createTexture({label,size:[n,n,n],dimension:'3d',format:'rgba16float',usage:U.TEXTURE_BINDING|U.STORAGE_BINDING|U.COPY_SRC|U.COPY_DST});
    owned.add(texture);counts.allocations++;return texture;
  }
  const neutral3D=volumeTexture('XenoFX neutral 3D field',1),neutralColor=texture('XenoFX neutral colour',1,1),neutralDepth=texture('XenoFX neutral ray depth pair',1,1,'rg32float');
  d.queue.writeTexture({texture:neutral3D},new Uint16Array(4),{bytesPerRow:8,rowsPerImage:1},[1,1,1]);
  d.queue.writeTexture({texture:neutralColor},new Uint16Array(4),{bytesPerRow:8,rowsPerImage:1},[1,1,1]);
  d.queue.writeTexture({texture:neutralDepth},new Float32Array([60000,60000]),{bytesPerRow:8,rowsPerImage:1},[1,1,1]);

  async function pipeline(label,code,formats,compute=false) {
    d.pushErrorScope('validation');let scopeOpen=true;
    try {
      const module=d.createShaderModule({label,code});
      const info=await module.getCompilationInfo();const errors=info.messages.filter(x=>x.type==='error');
      if(errors.length)throw Error(label+': '+errors.map(x=>`${x.lineNum}:${x.linePos} ${x.message}`).join('; '));
      const result=compute?await d.createComputePipelineAsync({label,layout:'auto',compute:{module,entryPoint:'main'}}):
        await d.createRenderPipelineAsync({label,layout:'auto',vertex:{module,entryPoint:'quad'},fragment:{module,entryPoint:'main',targets:formats.map(format=>({format}))},primitive:{topology:'triangle-list'}});
      scopeOpen=false;const error=await d.popErrorScope();if(error)throw Error(label+': '+error.message);return result;
    } catch(error) { if(scopeOpen){scopeOpen=false;try{await d.popErrorScope();}catch{}}throw error; }
  }
  let pipelines;
  try {
    const specs=[['SkySynth generation',SKY_CACHE_WGSL,['rgba16float']],['Procedural cloud density',CLOUD_DENSITY_WGSL,[],true],
      ['XenoVolume density',VOLUME_DENSITY_WGSL,[],true],['XenoVolume lighting',VOLUME_LIGHT_WGSL,[],true],
      ['Xenoscape world-volume raymarch',VOLUME_RAY_WGSL,['rgba16float','rg32float']],['Xenoscape depth-aware composition',COMPOSITE_WGSL,['rgba16float']],
      ['Xenoscape signed bloom mask',BLOOM_MASK_WGSL,['rgba16float']],['Xenoscape bloom horizontal',bloomBlurWGSL(false),['rgba16float']],
      ['Xenoscape bloom vertical',bloomBlurWGSL(true),['rgba16float']],['Xenoscape HDR display',DISPLAY_WGSL,[format]],['Xenoscape artistic feedback',FEEDBACK_WGSL,['rgba16float']],['SkySynth radiance mips',SKY_MIP_WGSL,['rgba16float']]];
    // Sequential error scopes keep pipeline diagnostics tied to the right owner.
    pipelines=[];for(const spec of specs)pipelines.push(await pipeline(...spec));
  } catch(error) {for(const item of owned){try{item.destroy();}catch{}}owned.clear();throw error;}
  const [skyPipeline,cloudPipeline,densityPipeline,lightPipeline,rayPipeline,compositePipeline,maskPipeline,blurXPipeline,blurYPipeline,displayPipeline,feedbackPipeline,mipPipeline]=pipelines;
  function cachedView(t,key,descriptor){
    let views=viewCache.get(t);if(!views){views=new Map();viewCache.set(t,views);}
    if(!views.has(key)){views.set(key,t.createView(descriptor));textureViewsCreated++;}
    return views.get(key);
  }
  const view3=t=>cachedView(t,'3d',{dimension:'3d'}),view=(t,mip)=>cachedView(t,mip===undefined?'all':'mip:'+mip,mip===undefined?undefined:{baseMipLevel:mip,mipLevelCount:1});
  const group=(pipeline,resources)=>bindingCache.get(pipeline,resources,()=>{
    let layout=layoutCache.get(pipeline);if(!layout){layout=pipeline.getBindGroupLayout(0);layoutCache.set(pipeline,layout);}
    return d.createBindGroup({label:'XenoFX pass inputs',layout,entries:resources.map((resource,binding)=>({binding,resource})).filter(entry=>entry.resource)});
  });
  const ub={buffer};

  function releaseScreen() {retire([ray,rayDepth,composite,...bloom,...feedback]);ray=rayDepth=composite=null;bloom=[];feedback=[];historyIndex=0;}
  function releaseFields() {retire([...cloud,...volume,...sky,detail]);cloud=[];volume=[];sky=[];detail=null;materialGeneration++;materialResourcesCache=null;for(const clock of Object.values(clocks))clock.reset();cloudIndex=volumeIndex=skyIndex=0;}
  function ensure(next) {
    if(next.enabled&&next.allocationLimited)throw Error('XenoFX optional texture allocation exceeds its bounded budget');
    if(!next.enabled){releaseScreen();releaseFields();plan=next;return;}
    if(!plan||!composite||next.width!==plan.width||next.height!==plan.height||next.rayWidth!==plan.rayWidth||next.rayHeight!==plan.rayHeight||next.bloom!==plan.bloom||next.feedback!==plan.feedback){
      releaseScreen();composite=texture('XenoFX HDR composition',next.width,next.height);
      if(next.cloudEdge||next.volumeEdge){ray=texture('XenoFX low-resolution radiance',next.rayWidth,next.rayHeight);rayDepth=texture('XenoFX weighted and scene metric depth',next.rayWidth,next.rayHeight,'rg32float');}
      if(next.bloom){const w=Math.max(1,Math.ceil(next.width/4)),h=Math.max(1,Math.ceil(next.height/4));bloom=[texture('XenoFX bloom A',w,h),texture('XenoFX bloom B',w,h)];}
      if(next.feedback)feedback=[texture('XenoFX artistic history A',next.width,next.height),texture('XenoFX artistic history B',next.width,next.height)];
      history.invalidate('resolution or quality');
    } else if(Boolean(ray)!==Boolean(next.cloudEdge||next.volumeEdge)) {
      retire([ray,rayDepth]);ray=rayDepth=null;if(next.cloudEdge||next.volumeEdge){ray=texture('XenoFX low-resolution radiance',next.rayWidth,next.rayHeight);rayDepth=texture('XenoFX weighted and scene metric depth',next.rayWidth,next.rayHeight,'rg32float');}
    }
    if(!plan||next.cloudEdge!==plan.cloudEdge){retire(cloud);cloud=next.cloudEdge?[volumeTexture('Cloud previous generation',next.cloudEdge),volumeTexture('Cloud current generation',next.cloudEdge)]:[];cloudIndex=0;clocks.cloud.reset();}
    if(!plan||next.volumeEdge!==plan.volumeEdge){retire(volume);volume=next.volumeEdge?[volumeTexture('Volume previous generation',next.volumeEdge),volumeTexture('Volume current generation',next.volumeEdge),volumeTexture('Volume lighting scratch',next.volumeEdge)]:[];volumeIndex=0;clocks.density.reset();clocks.light.reset();}
    if(!plan||next.skyWidth!==plan.skyWidth||next.skyMipCount!==plan.skyMipCount){retire(sky);sky=[texture('SkySynth previous generation',next.skyWidth,next.skyHeight,'rgba16float',1,next.skyMipCount),texture('SkySynth current generation',next.skyWidth,next.skyHeight,'rgba16float',1,next.skyMipCount)];skyIndex=0;clocks.sky.reset();materialGeneration++;materialResourcesCache=null;}
    if(next.materialAtlas&&!detail){const levels=getNoixturAtlas();detail=texture('XenoField Noixtur detail atlas',128,128,'rgba16float',1,levels.length);for(let mip=0;mip<levels.length;mip++){const l=levels[mip];d.queue.writeTexture({texture:detail,mipLevel:mip},l.data,{bytesPerRow:l.width*8,rowsPerImage:l.height},[l.width,l.height]);}materialGeneration++;materialResourcesCache=null;}
    if(!next.materialAtlas&&detail){retire([detail]);detail=null;materialGeneration++;materialResourcesCache=null;}
    plan=next;
  }
  function materialResources(){if(!materialResourcesCache)materialResourcesCache={generation:materialGeneration,uniformBuffer:buffer,detailView:view(detail||neutralColor),detailSampler,skyViews:[view(sky[0]||neutralColor),view(sky[1]||neutralColor)],skySampler};return materialResourcesCache;}
  function prepare({width:w=width,height:h=height,quality}={}){if(disposed)throw Error('XenoFX owner is disposed');resize(w,h);ensure(workloadMemo.plan(profile,width,height,{maxTextureDimension2D:d.limits.maxTextureDimension2D,maxTextureDimension3D:d.limits.maxTextureDimension3D,quality:quality||qualityOverride||undefined}));return materialResources();}
  function setProfile(value,options={}) {const next=normaliseXenoProfile(value),signature=JSON.stringify(next);inputProfileReference=value;qualityOverride=options.quality||null;continuousMode=options.continuous===true;if(signature!==profileSignature){profile=next;profileSignature=signature;if(!continuousMode)history.invalidate('profile change');}return profile;}
  function resize(w,h) {width=Math.max(1,Math.floor(w));height=Math.max(1,Math.floor(h));}
  function invalidate(reason='explicit') {history.invalidate(reason);lastTime=null;}
  function compute(encoder,pipeline,resources,n,name,timestamp) {
    const descriptor={label:name};const tw=timestamp?.(name);if(tw)descriptor.timestampWrites=tw;
    const pass=encoder.beginComputePass(descriptor);pass.setPipeline(pipeline);pass.setBindGroup(0,group(pipeline,resources));pass.dispatchWorkgroups(Math.ceil(n/4),Math.ceil(n/4),Math.ceil(n/4));pass.end();lastPasses.push(name);
  }
  function draw(encoder,pipeline,resources,views,name,timestamp) {
    const descriptor={label:name,colorAttachments:views.map(view=>({view,loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}))};const tw=timestamp?.(name);if(tw)descriptor.timestampWrites=tw;
    const pass=encoder.beginRenderPass(descriptor);pass.setPipeline(pipeline);pass.setBindGroup(0,group(pipeline,resources));pass.draw(3);pass.end();lastPasses.push(name);
  }
  function encode({encoder,sceneColorView,sceneDepthView,camera,profile:nextProfile,time=0,delta,width:w=width,height:h=height,targetView,quality,timestamp,debug=0}={}) {
    if(disposed)throw Error('XenoFX owner is disposed');if(nextProfile&&nextProfile!==inputProfileReference)setProfile(nextProfile,{quality});resize(w,h);
    const next=workloadMemo.plan(profile,width,height,{maxTextureDimension2D:d.limits.maxTextureDimension2D,maxTextureDimension3D:d.limits.maxTextureDimension3D,quality:quality||qualityOverride||undefined});
    ensure(next);lastPasses=[];if(!plan.enabled)return false;
    const dt=Number.isFinite(delta)?delta:lastTime===null?1/60:Math.max(0,Math.min(.1,time-lastTime));lastTime=time;
    const paused=profile.animationSpeed===0,materialSkyIndex=skyIndex,skyReady=clocks.sky.generations>0;
    const cloudSignature=JSON.stringify([profile.clouds.density,profile.clouds.coverage,profile.clouds.scale,profile.clouds.altitude,profile.clouds.detail,profile.clouds.windSpeed,profile.clouds.height,profile.seed]);
    const volumeSignature=JSON.stringify([profile.volume.source,profile.volume.secondary,profile.volume.mix,profile.volume.warp,profile.volume.threshold,profile.volume.softness,profile.volume.power,profile.volume.invert,profile.volume.quantization,profile.seed]);
    const cloudTick=clocks.cloud.sample(time,plan.cloudHz,continuousMode&&clocks.cloud.generations?clocks.cloud.signature:cloudSignature,{paused});
    const densityTick=clocks.density.sample(time,plan.densityHz,continuousMode&&clocks.density.generations?clocks.density.signature:volumeSignature,{paused});
    const lightTick=clocks.light.sample(time,plan.lightHz,continuousMode&&clocks.light.generations?clocks.light.signature:JSON.stringify([profile.sky.sunDirection,profile.volume.absorption]),{paused});
    const skyTick=clocks.sky.sample(time,plan.skyHz,continuousMode&&clocks.sky.generations?clocks.sky.signature:JSON.stringify(profile.sky)+profile.seed,{paused});
    if(cloudTick.due&&cloudTick.generations>1)cloudIndex=1-cloudIndex;if(densityTick.due&&densityTick.generations>1)volumeIndex=1-volumeIndex;if(skyTick.due&&skyTick.generations>1)skyIndex=1-skyIndex;
    const cloudBlend=profile.clouds.cacheSmooth>0?Math.pow(cloudTick.blend,1/(1+profile.clouds.cacheSmooth*4)):1;
    packXenoParams(profile,{camera,time,delta:dt,width,height,debug},plan,{cloudBlend,volumeBlend:densityTick.blend,skyBlend:skyTick.blend,historyValid:history.valid,atlasReady:Boolean(detail),materialSkyIndex,skyReady,materialSkyBlend:skyTick.due?1:skyTick.blend},uniforms);
    history.observeCamera(uniforms.subarray(0,3),uniforms.subarray(12,15),profile.worldScale);uniforms[26*4+2]=history.valid?1:0;
    if(!plan.bloom){uniforms[24*4]=0;uniforms[24*4+1]=0;}
    d.queue.writeBuffer(buffer,0,uniforms);
    if(skyTick.due){draw(encoder,skyPipeline,[ub],[view(sky[skyIndex],0)],'SkySynth generation',timestamp);for(let mip=1;mip<plan.skyMipCount;mip++)draw(encoder,mipPipeline,[null,sampler,view(sky[skyIndex],mip-1)],[view(sky[skyIndex],mip)],'Sky radiance mip '+mip,timestamp);if(skyTick.generations===1)for(let mip=0;mip<plan.skyMipCount;mip++)encoder.copyTextureToTexture({texture:sky[skyIndex],mipLevel:mip},{texture:sky[1-skyIndex],mipLevel:mip},[Math.max(1,plan.skyWidth>>mip),Math.max(1,plan.skyHeight>>mip)]);counts.skyGenerations++;}
    if(cloudTick.due&&cloud.length){compute(encoder,cloudPipeline,[ub,view3(cloud[cloudIndex])],plan.cloudEdge,'Cloud density',timestamp);if(cloudTick.generations===1)encoder.copyTextureToTexture({texture:cloud[cloudIndex]},{texture:cloud[1-cloudIndex]},[plan.cloudEdge,plan.cloudEdge,plan.cloudEdge]);counts.cloudGenerations++;}
    if(densityTick.due&&volume.length){compute(encoder,densityPipeline,[ub,sampler,view3(volume[1-volumeIndex]),view3(volume[volumeIndex])],plan.volumeEdge,'Volume density',timestamp);counts.densityGenerations++;}
    if(volume.length&&(lightTick.due||densityTick.changed&&densityTick.due)){compute(encoder,lightPipeline,[ub,sampler,view3(volume[volumeIndex]),view3(volume[2])],plan.volumeEdge,'Volume cached light',timestamp);encoder.copyTextureToTexture({texture:volume[2]},{texture:volume[volumeIndex]},[plan.volumeEdge,plan.volumeEdge,plan.volumeEdge]);counts.lightingUpdates++;}
    if(densityTick.due&&densityTick.generations===1&&volume.length)encoder.copyTextureToTexture({texture:volume[volumeIndex]},{texture:volume[1-volumeIndex]},[plan.volumeEdge,plan.volumeEdge,plan.volumeEdge]);
    if(ray)draw(encoder,rayPipeline,[ub,sampler,sceneDepthView,view3(cloud[1-cloudIndex]||neutral3D),view3(cloud[cloudIndex]||neutral3D),view3(volume[1-volumeIndex]||neutral3D),view3(volume[volumeIndex]||neutral3D)],[view(ray),view(rayDepth)],'World volume raymarch',timestamp);
    draw(encoder,compositePipeline,[ub,sampler,sceneColorView,sceneDepthView,view(sky[skyIndex]),view(ray||neutralColor),view(rayDepth||neutralDepth),view(sky[1-skyIndex])],[view(composite)],'Depth-aware composition',timestamp);
    let finalSource=composite;
    if(feedback.length&&!paused&&dt>0){const nextHistory=1-historyIndex;draw(encoder,feedbackPipeline,[ub,sampler,view(composite),view(feedback[historyIndex]),sceneDepthView],[view(feedback[nextHistory])],'Artistic sky feedback',timestamp);historyIndex=nextHistory;history.complete();finalSource=feedback[historyIndex];}
    if(bloom.length){draw(encoder,maskPipeline,[null,sampler,view(finalSource)],[view(bloom[0])],'Signed bloom mask',timestamp);draw(encoder,blurXPipeline,[null,sampler,view(bloom[0])],[view(bloom[1])],'Bloom horizontal',timestamp);draw(encoder,blurYPipeline,[null,sampler,view(bloom[1])],[view(bloom[0])],'Bloom vertical',timestamp);}
    draw(encoder,displayPipeline,[ub,sampler,view(finalSource),view(bloom[0]||neutralColor)],[targetView],'XenoFX display',timestamp);
    frames++;return true;
  }
  function stats() {return {backend:'webgpu',ready:!disposed,enabled:plan?.enabled||false,donorRevision:XENO_DONOR_REVISION,frames,plan,workloadMemo:workloadMemo.stats(),
    activePasses:[...lastPasses],...counts,ownedResources:owned.size,retiringResources:retired.size,bindingCache:bindingCache.stats(),textureViewsCreated,
    cacheFormat:'rgba16float',materialAtlas:Boolean(detail),materialAtlasBytes:plan?.atlasBytes||0,skyMipCount:plan?.skyMipCount||1,cloudCache:plan?.cloudEdge||0,volumeCache:plan?.volumeEdge||0,
    history:history.metrics(),gpuTimings:null,lastError,limitations:['Conservative temporal reconstruction disabled; artistic feedback is sky-only with foreground rejection','Noixtur source atlas and Fresnel reflections use WebSurf triplanar mapping; native radiance is one frame delayed']};}
  function dispose() {if(disposed)return;disposed=true;releaseScreen();releaseFields();retire([...owned]);bindingCache.clear();history.invalidate('dispose');}
  return {setProfile,prepare,resize,invalidate,encode,stats,dispose,uniformBuffer:buffer,get materialResources(){return materialResources();},get enabled(){return profile.enabled&&profile.quality!=='classic';},get profile(){return profile;}};
}
