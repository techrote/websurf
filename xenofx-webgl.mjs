import { getNoixturAtlas } from './xenofx-noixtur.mjs';
import * as T from './vendor/three.module.js';
import { normaliseXenoProfile } from './xenofx-profile.mjs';
import { createXenoWorkloadMemo, XenoCadence, XenoHistoryState, XENO_DONOR_REVISION } from './xenofx-cache.mjs';
import { XENO_UNIFORM_FLOATS, packXenoParams } from './xenofx-shaders.mjs';
import { XENO_VERTEX_GLSL, SKY_CACHE_GLSL, CLOUD_CACHE_GLSL, VOLUME_CACHE_GLSL, VOLUME_LIGHT_GLSL, CACHE_COPY_GLSL,
  VOLUME_RAY_GLSL, COMPOSITE_GLSL, BLOOM_MASK_GLSL, bloomBlurGLSL, DISPLAY_GLSL, FEEDBACK_GLSL, GLSL_FIELD_NOISE, GLSL_MATERIAL_FUNCTIONS } from './xenofx-glsl.mjs';

/** WebGL2 implementation on the existing Three renderer. Foreground is drawn once.
 * Public WebGL3DRenderTarget layer selection supplies GPU-generated 3D caches.
 * Volume fields stay on GPU; the exact donor detail atlas is prepared once on CPU.
 * No private Three internals, external canvas or readback is used.
 */
export function createWebGLXenoEffects({renderer,scene:defaultScene,camera:defaultCamera} = {}) {
  if(!renderer?.isWebGLRenderer)throw Error('WebGL XenoFX requires the active Three WebGLRenderer');
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('XenoFX requires WebGL2 floating-point colour targets');
  const params=new Float32Array(XENO_UNIFORM_FLOATS),parameterUniform={value:params};
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),geometry=new T.PlaneGeometry(2,2),quad=new T.Mesh(geometry);scene.add(quad);quad.frustumCulled=false;
  const owned=new Set(),materials=new Set(),hooks=new Map(),geologyMaterials=new Set();
  const clocks={cloud:new XenoCadence(),density:new XenoCadence(),light:new XenoCadence(),sky:new XenoCadence()},history=new XenoHistoryState();
  let profile=normaliseXenoProfile(),signature='',inputProfileReference=null,qualityOverride=null,continuousMode=false,plan=null,width=1,height=1;
  let cloud=[],volume=[],sky=[],detail=null,sceneTarget=null,ray=null,composite=null,bloom=[],feedback=[],cloudIndex=0,volumeIndex=0,skyIndex=0,historyIndex=0;
  let disposed=false,failed=false,lastError=null,lastTime=null,frames=0,lastPasses=[],lastCpuMs=0,materialsDirty=true,currentProfiler=null;
  const previousShaderError=renderer.debug.onShaderError;
  function shaderError(gl,program,vertex,fragment){
    const source=gl.getShaderSource(fragment)||'';
    if(source.includes('uniform vec4 xp[48]')||source.includes('xenoMaterial(')){failed=true;lastError='XenoFX shader compilation failed: '+(gl.getProgramInfoLog(program)||gl.getShaderInfoLog(fragment)||'unknown shader error');}
    previousShaderError?.(gl,program,vertex,fragment);
  }
  renderer.debug.onShaderError=shaderError;
  const workloadMemo=createXenoWorkloadMemo();
  const counts={cloudGenerations:0,densityGenerations:0,lightingUpdates:0,skyGenerations:0,allocations:0,releases:0};
  const neutral3D=new T.Data3DTexture(new Uint16Array(4),1,1,1);neutral3D.type=T.HalfFloatType;neutral3D.format=T.RGBAFormat;neutral3D.minFilter=neutral3D.magFilter=T.LinearFilter;neutral3D.unpackAlignment=1;neutral3D.needsUpdate=true;
  const neutralColor=new T.DataTexture(new Uint8Array(4),1,1,T.RGBAFormat);neutralColor.needsUpdate=true;
  const neutralDepth=new T.DataTexture(new Float32Array([60000,60000]),1,1,T.RGFormat,T.FloatType);neutralDepth.needsUpdate=true;
  owned.add(neutral3D);owned.add(neutralColor);owned.add(neutralDepth);

  function material(name,fragmentShader,extra={}) {
    const m=new T.RawShaderMaterial({name,glslVersion:T.GLSL3,vertexShader:XENO_VERTEX_GLSL,fragmentShader,uniforms:{xp:parameterUniform,...extra},depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false});materials.add(m);return m;
  }
  const u=value=>({value});
  const materialUniforms={xenoDetail:u(neutralColor),xenoSkyA:u(neutralColor),xenoSkyB:u(neutralColor)};
  const skyMaterial=material('XenoFX SkySynth',SKY_CACHE_GLSL);
  const cacheUniforms=()=>({layer:u(0),cacheEdge:u(1),previous:u(neutral3D)});
  const cloudMaterial=material('XenoFX cloud density',CLOUD_CACHE_GLSL,cacheUniforms()),densityMaterial=material('XenoFX volume density',VOLUME_CACHE_GLSL,cacheUniforms()),lightMaterial=material('XenoFX cached illumination',VOLUME_LIGHT_GLSL,cacheUniforms()),copyMaterial=material('XenoFX cache copy',CACHE_COPY_GLSL,cacheUniforms());
  const rayMaterial=material('XenoFX world raymarch',VOLUME_RAY_GLSL,{sceneDepth:u(null),cloudA:u(neutral3D),cloudB:u(neutral3D),volumeA:u(neutral3D),volumeB:u(neutral3D)});
  const compositeMaterial=material('XenoFX depth-aware composition',COMPOSITE_GLSL,{sceneColor:u(null),sceneDepth:u(null),skyTexture:u(null),skyPrevious:u(null),volumeTexture:u(neutralColor),volumeDepth:u(neutralDepth)});
  const maskMaterial=material('XenoFX signed bloom',BLOOM_MASK_GLSL,{source:u(null)}),blurXMaterial=material('XenoFX bloom horizontal',bloomBlurGLSL(false),{source:u(null)}),blurYMaterial=material('XenoFX bloom vertical',bloomBlurGLSL(true),{source:u(null)}),displayMaterial=material('XenoFX HDR display',DISPLAY_GLSL,{source:u(null),bloom:u(neutralColor)});
  const feedbackMaterial=material('XenoFX artistic sky feedback',FEEDBACK_GLSL,{source:u(null),previous:u(null),sceneDepth:u(null)});

  function target(name,w,h,{depth=false,count=1}={}) {
    const target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:depth,stencilBuffer:false,count});target.texture.name=name;
    if(depth){target.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);target.depthTexture.format=T.DepthFormat;target.depthTexture.minFilter=target.depthTexture.magFilter=T.NearestFilter;}
    if(count===2){target.textures[1].type=T.FloatType;target.textures[1].format=T.RGFormat;target.textures[1].internalFormat='RG32F';target.textures[1].minFilter=target.textures[1].magFilter=T.NearestFilter;}
    owned.add(target);counts.allocations++;return target;
  }
  function volumeTarget(name,n){const target=new T.WebGL3DRenderTarget(n,n,n);target.texture.name=name;target.texture.type=T.HalfFloatType;target.texture.format=T.RGBAFormat;target.texture.minFilter=target.texture.magFilter=T.LinearFilter;target.texture.generateMipmaps=false;target.depthBuffer=false;target.stencilBuffer=false;owned.add(target);counts.allocations++;return target;}
  function release(items){for(const item of items.filter(Boolean)){owned.delete(item);item.dispose();counts.releases++;}}
  function releaseScreen(){release([sceneTarget,ray,composite,...bloom,...feedback]);sceneTarget=ray=composite=null;bloom=[];feedback=[];historyIndex=0;}
  function releaseFields(){release([...cloud,...volume,...sky,detail]);cloud=[];volume=[];sky=[];detail=null;for(const uniform of Object.values(materialUniforms))uniform.value=neutralColor;for(const clock of Object.values(clocks))clock.reset();cloudIndex=volumeIndex=skyIndex=0;}
  function ensure(next){
    if(next.enabled&&next.allocationLimited)throw Error('XenoFX optional texture allocation exceeds its bounded budget');
    if(!next.enabled){releaseScreen();releaseFields();if(hooks.size)restoreMaterials();plan=next;return;}
    if(!plan||!sceneTarget||!composite||next.width!==plan.width||next.height!==plan.height||next.rayWidth!==plan.rayWidth||next.rayHeight!==plan.rayHeight||next.bloom!==plan.bloom||next.feedback!==plan.feedback){
      releaseScreen();sceneTarget=target('XenoFX foreground HDR',next.width,next.height,{depth:true});composite=target('XenoFX composition HDR',next.width,next.height);
      if(next.cloudEdge||next.volumeEdge)ray=target('XenoFX radiance and weighted ray depth',next.rayWidth,next.rayHeight,{count:2});
      if(next.bloom){const w=Math.max(1,Math.ceil(next.width/4)),h=Math.max(1,Math.ceil(next.height/4));bloom=[target('XenoFX bloom A',w,h),target('XenoFX bloom B',w,h)];}
      if(next.feedback)feedback=[target('XenoFX artistic history A',next.width,next.height),target('XenoFX artistic history B',next.width,next.height)];history.invalidate('resolution or quality');
    }else if(Boolean(ray)!==Boolean(next.cloudEdge||next.volumeEdge)){release([ray]);ray=next.cloudEdge||next.volumeEdge?target('XenoFX radiance and weighted ray depth',next.rayWidth,next.rayHeight,{count:2}):null;}
    if(!plan||next.cloudEdge!==plan.cloudEdge){release(cloud);cloud=next.cloudEdge?[volumeTarget('Cloud previous',next.cloudEdge),volumeTarget('Cloud current',next.cloudEdge)]:[];cloudIndex=0;clocks.cloud.reset();}
    if(!plan||next.volumeEdge!==plan.volumeEdge){release(volume);volume=next.volumeEdge?[volumeTarget('Volume previous',next.volumeEdge),volumeTarget('Volume current',next.volumeEdge),volumeTarget('Volume lighting scratch',next.volumeEdge)]:[];volumeIndex=0;clocks.density.reset();clocks.light.reset();}
    if(!plan||next.skyWidth!==plan.skyWidth||next.skyMipCount!==plan.skyMipCount){release(sky);sky=[target('SkySynth previous',next.skyWidth,next.skyHeight),target('SkySynth current',next.skyWidth,next.skyHeight)];for(const target of sky){target.texture.generateMipmaps=next.skyMipCount>1;target.texture.minFilter=next.skyMipCount>1?T.LinearMipmapLinearFilter:T.LinearFilter;target.texture.wrapS=T.RepeatWrapping;}skyIndex=0;clocks.sky.reset();materialUniforms.xenoSkyA.value=sky[0].texture;materialUniforms.xenoSkyB.value=sky[1].texture;}
    if(next.materialAtlas&&!detail){const levels=getNoixturAtlas();detail=new T.DataTexture(levels[0].data,128,128,T.RGBAFormat,T.HalfFloatType);detail.name='XenoField Noixtur atlas';detail.mipmaps=levels;detail.generateMipmaps=false;detail.minFilter=T.LinearMipmapLinearFilter;detail.magFilter=T.LinearFilter;detail.wrapS=detail.wrapT=T.RepeatWrapping;detail.needsUpdate=true;owned.add(detail);counts.allocations++;materialUniforms.xenoDetail.value=detail;}
    if(!next.materialAtlas&&detail){release([detail]);detail=null;materialUniforms.xenoDetail.value=neutralColor;}
    plan=next;
  }
  function measured(name,work){currentProfiler?.begin(name);try{return work();}finally{currentProfiler?.end();}}
  function draw(m,target,name){measured(name,()=>{quad.material=m;renderer.setRenderTarget(target);renderer.render(scene,camera);});lastPasses.push(name);}
  function cache(m,target,n,previous,name){measured(name,()=>{m.uniforms.previous.value=previous?.texture||previous||neutral3D;m.uniforms.cacheEdge.value=n;quad.material=m;for(let slice=0;slice<n;slice++){m.uniforms.layer.value=slice;renderer.setRenderTarget(target,slice);renderer.render(scene,camera);}});lastPasses.push(name);}
  function hookMaterials(world){geologyMaterials.clear();world.traverse(object=>{const list=Array.isArray(object.material)?object.material:[object.material];for(const m of list){if(m?.userData?.websurfTerrain===true){geologyMaterials.add(m.uuid);continue;}if(!m||!m.isMeshStandardMaterial&&!m.isMeshLambertMaterial||hooks.has(m))continue;const original=m.onBeforeCompile,originalKey=m.customProgramCacheKey,rideable=m.isMeshStandardMaterial&&m.roughness<.82?1:0;const onDispose=()=>{restoreMaterial(m);materialsDirty=true;};hooks.set(m,{original,originalKey,onDispose});m.addEventListener('dispose',onDispose);m.onBeforeCompile=function(shader,...args){original.call(this,shader,...args);shader.uniforms.xp=parameterUniform;Object.assign(shader.uniforms,materialUniforms);shader.vertexShader='varying vec3 vXenoWorld;varying vec3 vXenoNormal;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvXenoWorld=(modelMatrix*vec4(transformed,1.0)).xyz;vXenoNormal=inverseTransformDirection(transformedNormal,viewMatrix);');shader.fragmentShader='uniform vec4 xp[48];varying vec3 vXenoWorld;varying vec3 vXenoNormal;\n'+GLSL_FIELD_NOISE+GLSL_MATERIAL_FUNCTIONS+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight=xenoMaterial(outgoingLight,vXenoWorld,vXenoNormal,cameraPosition-vXenoWorld,${rideable}.0);\n#include <opaque_fragment>`);};m.customProgramCacheKey=function(){return originalKey.call(this)+'|xenofx-world-material-2:'+rideable;};m.needsUpdate=true;}});materialsDirty=false;}
  function restoreMaterial(m){const entry=hooks.get(m);if(!entry)return;m.removeEventListener('dispose',entry.onDispose);m.onBeforeCompile=entry.original;m.customProgramCacheKey=entry.originalKey;m.needsUpdate=true;hooks.delete(m);}
  function restoreMaterials(){for(const m of hooks.keys())restoreMaterial(m);geologyMaterials.clear();materialsDirty=true;}
  function setProfile(value,options={}){const next=normaliseXenoProfile(value),nextSignature=JSON.stringify(next);inputProfileReference=value;qualityOverride=options.quality||null;continuousMode=options.continuous===true;if(nextSignature!==signature){profile=next;signature=nextSignature;materialsDirty=true;if(!continuousMode)history.invalidate('profile change');}if(profile.enabled===false)params[4*4+3]=0;return profile;}
  function resize(w,h){width=Math.max(1,Math.floor(w));height=Math.max(1,Math.floor(h));}
  function invalidate(reason='explicit'){history.invalidate(reason);lastTime=null;materialsDirty=true;failed=false;}

  function render(world=defaultScene,viewCamera=defaultCamera,options={}){
    if(disposed)throw Error('XenoFX owner is disposed');if(options.profile&&options.profile!==inputProfileReference)setProfile(options.profile,{quality:options.quality});
    if(failed){params[4*4+3]=0;renderer.render(world,viewCamera);return false;}
    const size=renderer.getDrawingBufferSize(new T.Vector2());resize(options.width||size.x,options.height||size.y);
    const next=workloadMemo.plan(profile,width,height,{backend:'webgl',maxTextureDimension2D:renderer.capabilities.maxTextureSize,maxTextureDimension3D:renderer.getContext().getParameter(renderer.getContext().MAX_3D_TEXTURE_SIZE),quality:options.quality||qualityOverride||undefined});
    ensure(next);lastPasses=[];if(!plan.enabled||failed){params[4*4+3]=0;renderer.render(world,viewCamera);return false;}
    const started=performance.now(),oldTarget=renderer.getRenderTarget(),oldTone=renderer.toneMapping,oldAutoClear=renderer.autoClear,oldBackground=world.background,hidden=[],oldProfiler=currentProfiler;
    currentProfiler=options.profiler||null;
    const time=Number.isFinite(options.time)?options.time:0,dt=Number.isFinite(options.delta)?options.delta:lastTime===null?1/60:Math.max(0,Math.min(.1,time-lastTime));lastTime=time;
    try{
      if(materialsDirty)hookMaterials(world);
      world.traverse(object=>{if(object.visible&&object.renderOrder===-10000&&object.material?.isShaderMaterial){object.visible=false;hidden.push(object);}});world.background=null;
      renderer.toneMapping=T.NoToneMapping;renderer.autoClear=true;
      const paused=profile.animationSpeed===0;
      const cloudSignature=JSON.stringify([profile.clouds.density,profile.clouds.coverage,profile.clouds.scale,profile.clouds.altitude,profile.clouds.detail,profile.clouds.windSpeed,profile.clouds.height,profile.seed]);
      const volumeSignature=JSON.stringify([profile.volume.source,profile.volume.secondary,profile.volume.mix,profile.volume.warp,profile.volume.threshold,profile.volume.softness,profile.volume.power,profile.volume.invert,profile.volume.quantization,profile.seed]);
      const ct=clocks.cloud.sample(time,plan.cloudHz,continuousMode&&clocks.cloud.generations?clocks.cloud.signature:cloudSignature,{paused}),vt=clocks.density.sample(time,plan.densityHz,continuousMode&&clocks.density.generations?clocks.density.signature:volumeSignature,{paused}),lt=clocks.light.sample(time,plan.lightHz,continuousMode&&clocks.light.generations?clocks.light.signature:JSON.stringify([profile.sky.sunDirection,profile.volume.absorption]),{paused}),st=clocks.sky.sample(time,plan.skyHz,continuousMode&&clocks.sky.generations?clocks.sky.signature:JSON.stringify(profile.sky)+profile.seed,{paused});
      if(ct.due&&ct.generations>1)cloudIndex=1-cloudIndex;if(vt.due&&vt.generations>1)volumeIndex=1-volumeIndex;if(st.due&&st.generations>1)skyIndex=1-skyIndex;
      const cloudBlend=profile.clouds.cacheSmooth>0?Math.pow(ct.blend,1/(1+profile.clouds.cacheSmooth*4)):1;
      packXenoParams(profile,{camera:viewCamera,time,delta:dt,width,height,debug:options.debug||0},plan,{cloudBlend,volumeBlend:vt.blend,skyBlend:st.blend,historyValid:history.valid,atlasReady:Boolean(detail),materialSkyIndex:skyIndex,skyReady:true,materialSkyBlend:st.blend},params);if(!plan.bloom){params[24*4]=0;params[24*4+1]=0;}
      history.observeCamera(params.subarray(0,3),params.subarray(12,15),profile.worldScale);params[26*4+2]=history.valid?1:0;
      if(st.due){draw(skyMaterial,sky[skyIndex],'SkySynth generation');if(st.generations===1)draw(skyMaterial,sky[1-skyIndex],'SkySynth initial copy');counts.skyGenerations++;}
      if(ct.due&&cloud.length){cache(cloudMaterial,cloud[cloudIndex],plan.cloudEdge,null,'Cloud density');if(ct.generations===1)cache(copyMaterial,cloud[1-cloudIndex],plan.cloudEdge,cloud[cloudIndex],'Cloud initial copy');counts.cloudGenerations++;}
      if(vt.due&&volume.length){cache(densityMaterial,volume[volumeIndex],plan.volumeEdge,volume[1-volumeIndex],'Volume density');counts.densityGenerations++;}
      if(volume.length&&(lt.due||vt.changed&&vt.due)){cache(lightMaterial,volume[2],plan.volumeEdge,volume[volumeIndex],'Volume cached light');cache(copyMaterial,volume[volumeIndex],plan.volumeEdge,volume[2],'Volume light copy');counts.lightingUpdates++;}
      if(vt.due&&vt.generations===1&&volume.length)cache(copyMaterial,volume[1-volumeIndex],plan.volumeEdge,volume[volumeIndex],'Volume initial copy');
      measured('Foreground',()=>{renderer.setRenderTarget(sceneTarget);renderer.render(world,viewCamera);});lastPasses.push('Foreground');
      if(ray){Object.assign(rayMaterial.uniforms,{sceneDepth:u(sceneTarget.depthTexture),cloudA:u(cloud[1-cloudIndex]?.texture||neutral3D),cloudB:u(cloud[cloudIndex]?.texture||neutral3D),volumeA:u(volume[1-volumeIndex]?.texture||neutral3D),volumeB:u(volume[volumeIndex]?.texture||neutral3D)});draw(rayMaterial,ray,'World volume raymarch');}
      Object.assign(compositeMaterial.uniforms,{sceneColor:u(sceneTarget.texture),sceneDepth:u(sceneTarget.depthTexture),skyTexture:u(sky[skyIndex].texture),skyPrevious:u(sky[1-skyIndex].texture),volumeTexture:u(ray?.textures[0]||neutralColor),volumeDepth:u(ray?.textures[1]||neutralDepth)});draw(compositeMaterial,composite,'Depth-aware composition');
      let finalSource=composite;
      if(feedback.length&&!paused&&dt>0){const nextHistory=1-historyIndex;feedbackMaterial.uniforms.source.value=composite.texture;feedbackMaterial.uniforms.previous.value=feedback[historyIndex].texture;feedbackMaterial.uniforms.sceneDepth.value=sceneTarget.depthTexture;draw(feedbackMaterial,feedback[nextHistory],'Artistic sky feedback');historyIndex=nextHistory;history.complete();finalSource=feedback[historyIndex];}
      if(bloom.length){maskMaterial.uniforms.source.value=finalSource.texture;draw(maskMaterial,bloom[0],'Signed bloom mask');blurXMaterial.uniforms.source.value=bloom[0].texture;draw(blurXMaterial,bloom[1],'Bloom horizontal');blurYMaterial.uniforms.source.value=bloom[1].texture;draw(blurYMaterial,bloom[0],'Bloom vertical');}
      displayMaterial.uniforms.source.value=finalSource.texture;displayMaterial.uniforms.bloom.value=bloom[0]?.texture||neutralColor;draw(displayMaterial,oldTarget,'XenoFX display');frames++;return !failed;
    }catch(error){failed=true;lastError=String(error?.message||error);params[4*4+3]=0;return false;}
    finally{currentProfiler=oldProfiler;for(const object of hidden)object.visible=true;world.background=oldBackground;renderer.toneMapping=oldTone;renderer.autoClear=oldAutoClear;renderer.setRenderTarget(oldTarget);if(failed){restoreMaterials();releaseScreen();releaseFields();plan=null;renderer.render(world,viewCamera);}lastCpuMs=performance.now()-started;}
  }
  function stats(){return{backend:'webgl',ready:!disposed,enabled:plan?.enabled&&!failed||false,failed,lastError,donorRevision:XENO_DONOR_REVISION,frames,plan,workloadMemo:workloadMemo.stats(),activePasses:[...lastPasses],...counts,ownedResources:owned.size,cloudCache:plan?.cloudEdge||0,volumeCache:plan?.volumeEdge||0,cacheFormat:'rgba16float',materialAtlas:Boolean(detail),materialAtlasBytes:plan?.atlasBytes||0,skyMipCount:plan?.skyMipCount||1,cpuEncodeMs:lastCpuMs,gpuTimings:null,history:history.metrics(),materialHooks:hooks.size,geologicalMaterialsExcluded:geologyMaterials.size,limitations:['WebGL slice dispatch overhead differs from WebGPU compute','conservative temporal reconstruction disabled']};}
  function dispose(){if(disposed)return;disposed=true;if(renderer.debug.onShaderError===shaderError)renderer.debug.onShaderError=previousShaderError;restoreMaterials();releaseScreen();releaseFields();release([...owned]);for(const material of materials)material.dispose();materials.clear();geometry.dispose();scene.clear();}
  return{setProfile,render,resize,invalidate,stats,dispose,get enabled(){return profile.enabled&&profile.quality!=='classic'&&!failed;},get profile(){return profile;}};
}
