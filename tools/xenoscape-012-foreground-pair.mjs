/** Actual source-bound native foreground color/depth readback, including
 * the real production shader entry points and command-coherence encoder. */
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {WORLD_SHADER} from '../webgpu-world-shaders.mjs';
import {packXenoParams} from '../xenofx-shaders.mjs';
import {normaliseXenoProfile,XENO_MATERIALS} from '../xenofx-profile.mjs';
import {getNoixturAtlas} from '../xenofx-noixtur.mjs';
const root=path.resolve(process.env.WEBSURF_BASELINE_SOURCE||'missing');
const baseline=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(baseline,'59f290e24d42ae90663b488ca78cf3ffb1afcf54');if(process.env.CANDIDATE)assert.equal(candidate,process.env.CANDIDATE);
const previous=await import(pathToFileURL(path.join(root,'webgpu-world-shaders.mjs')).href);
const hash=s=>createHash('sha256').update(s).digest('hex'),codes=[previous.WORLD_SHADER,WORLD_SHADER];
const dir='artifacts/xenoscape-012-foreground';await mkdir(dir,{recursive:true});
const report={baseline,candidate,shaderSHA256:codes.map(hash),status:'RUNNING',scope:'Actual parent/candidate native foreground shaders and candidate production command encoder. Mixed indexed/nonindexed, opaque, texture alpha, transparent, reversed faces, lit/unlit and terrain draws. Identical fixed uniforms and depth order. Hosted software adapter, not physical owner performance.',rows:[]};
const save=()=>writeFile(dir+'/qualification.json',JSON.stringify(report,null,2)+'\n');await save();
const specs=[];
function spec(id,style,{atlas=true,dist=3300,measure=false,blend='overlay'}={}){
 const width=measure?640:96,height=measure?360:54;
 const p=normaliseXenoProfile({enabled:true,quality:'balanced',intensity:1.3,worldScale:1000,seed:44017,material:{style,pattern:'ridge',blend,amount:.65,iridescence:.7,reflection:.6,detail:.85,scale:.65,contrast:1.3,emission:.7,veins:.9}});
 const params=packXenoParams(p,{position:[0,0,dist],width,height,time:3.2},{enabled:true,materialDetail:1,skyMipCount:1},{atlasReady:atlas,skyReady:false,materialSkyBlend:1});
 specs.push({id,style,width,height,dist,params:Array.from(params),measure});
}
for(const [i,style] of XENO_MATERIALS.entries()){
 spec(style+'-near',style);spec(style+'-far',style,{dist:46000,blend:'hard-light'});spec(style+'-fallback',style,{atlas:false});
}
spec('timed-mineral','mineral',{measure:true});spec('timed-strata','strata',{measure:true});spec('timed-prism','prism',{measure:true,dist:46000});
const atlas=getNoixturAtlas().map(l=>({width:l.width,height:l.height,words:Array.from(l.data)}));
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});report.browser=browser.version();
 const page=await browser.newPage();await page.goto(origin+'/build-info.mjs');
 const result=await page.evaluate(async({codes,specs,atlas})=>{
  const {createForegroundEncoder,eligibleOpaqueDraw}=await import('/webgpu-foreground-state.mjs');
  const adapter=await navigator.gpu?.requestAdapter();if(!adapter)throw Error('Native WebGPU unavailable');
  const stamps=adapter.features.has('timestamp-query'),device=await adapter.requestDevice({requiredFeatures:stamps?['timestamp-query']:[]});
  const B=GPUBufferUsage,U=GPUTextureUsage,S=GPUShaderStage,errors=[],rows=[];
  device.addEventListener('uncapturederror',e=>errors.push(e.error.message));device.pushErrorScope('validation');
  const layout=(entries)=>device.createBindGroupLayout({entries});
  const frameLayout=layout([{binding:0,visibility:S.VERTEX|S.FRAGMENT,buffer:{type:'uniform',minBindingSize:192}}]);
  const objectLayout=layout([{binding:0,visibility:S.VERTEX|S.FRAGMENT,buffer:{type:'uniform',hasDynamicOffset:true,minBindingSize:176}}]);
  const textureLayout=layout([{binding:0,visibility:S.FRAGMENT,texture:{sampleType:'float'}},{binding:1,visibility:S.FRAGMENT,sampler:{type:'filtering'}}]);
  const xenoLayout=layout([{binding:0,visibility:S.FRAGMENT,buffer:{type:'uniform',minBindingSize:768}},...[1,3,4].map(binding=>({binding,visibility:S.FRAGMENT,texture:{sampleType:'float'}})),...[2,5].map(binding=>({binding,visibility:S.FRAGMENT,sampler:{type:'filtering'}}))]);
  const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[frameLayout,objectLayout,textureLayout,xenoLayout]});
  const vertexLayout={arrayStride:44,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'},{shaderLocation:3,offset:32,format:'float32x3'}]};
  const alphaBlend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
  const pipelines=[];
  for(const [lane,code] of codes.entries()){
   const m=device.createShaderModule({code});const info=await m.getCompilationInfo();if(info.messages.some(v=>v.type==='error'))throw Error(JSON.stringify(info.messages));
   const create=(entryPoint,transparent=false,depthWrite=true,cullMode='none')=>device.createRenderPipelineAsync({layout:pipelineLayout,vertex:{module:m,entryPoint:'vs',buffers:[vertexLayout]},fragment:{module:m,entryPoint,targets:[{format:'rgba16float',...(transparent?{blend:alphaBlend}:{})}]},primitive:{topology:'triangle-list',cullMode},depthStencil:{format:'depth32float',depthWriteEnabled:depthWrite,depthCompare:'less-equal',...(depthWrite?{depthBias:1,depthBiasSlopeScale:1}:{})}});
   pipelines.push({general:await create('fs'),opaque:await create(lane?'fsOpaque':'fs'),transparent:await create('fs',true,false),terrain:await create('fsTerrain',false,true,'back')});
  }
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'}),detailSampler=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'});
  const tex=(w,h,words)=>{const t=device.createTexture({size:[w,h],format:'rgba8unorm',usage:U.TEXTURE_BINDING|U.COPY_DST});device.queue.writeTexture({texture:t},new Uint8Array(words),{bytesPerRow:w*4,rowsPerImage:h},[w,h]);return t;};
  const white=tex(1,1,[255,255,255,255]),map=tex(2,2,[220,135,60,0,30,210,220,255,155,60,220,255,50,190,80,90]);
  const detail=device.createTexture({size:[128,128],mipLevelCount:atlas.length,format:'rgba16float',usage:U.TEXTURE_BINDING|U.COPY_DST});atlas.forEach((l,mipLevel)=>device.queue.writeTexture({texture:detail,mipLevel},new Uint16Array(l.words),{bytesPerRow:l.width*8,rowsPerImage:l.height},[l.width,l.height]));
  const makeBuffer=(size,usage)=>device.createBuffer({size,usage}),frame=makeBuffer(256,B.UNIFORM|B.COPY_DST),uniform=makeBuffer(768,B.UNIFORM|B.COPY_DST);
  const objectStride=Math.max(256,device.limits.minUniformBufferOffsetAlignment),objectData=new Float32Array(objectStride/4*10),objects=makeBuffer(objectData.byteLength,B.UNIFORM|B.COPY_DST);
  const frameGroup=device.createBindGroup({layout:frameLayout,entries:[{binding:0,resource:{buffer:frame}}]}),objectGroup=device.createBindGroup({layout:objectLayout,entries:[{binding:0,resource:{buffer:objects,size:176}}]});
  const textureGroup=t=>device.createBindGroup({layout:textureLayout,entries:[{binding:0,resource:t.createView()},{binding:1,resource:sampler}]});
  const whiteGroup=textureGroup(white),mappedGroup=textureGroup(map);
  const xenoGroup=device.createBindGroup({layout:xenoLayout,entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:detail.createView()},{binding:2,resource:detailSampler},{binding:3,resource:white.createView()},{binding:4,resource:white.createView()},{binding:5,resource:sampler}]});
  const positions=[[-1,-1,0,0],[1,-1,1,0],[1,1,1,1],[-1,1,0,1]],v=[];
  for(const [x,y,u,w] of positions)v.push(x,y,0,.2+x*.1,.4+y*.2,1,u,w,.8+u*.1,.7+w*.2,.9-u*.1);
  // Both indexed orientations plus one ordinary nonindexed triangle.
  const vertex=makeBuffer((v.length+33)*4,B.VERTEX|B.COPY_DST),vertices=new Float32Array([...v,...v.slice(0,11),...v.slice(11,22),...v.slice(22,33)]);device.queue.writeBuffer(vertex,0,vertices);
  const indices=new Uint32Array([0,1,2,0,2,3,0,2,1,0,3,2]),index=makeBuffer(indices.byteLength,B.INDEX|B.COPY_DST);device.queue.writeBuffer(index,0,indices);
  const entry={vertexBuffer:vertex,indexBuffer:index},nonindexed={vertexBuffer:vertex,indexBuffer:null};
  // Actual opaque eligibility, two textured paths and a terrain control.
  const definitions=[
   {name:'near-front',rect:[.64,.78,-.3,.06],z:-.5,lit:1,ramp:1,color:[.2,.55,.7,1]},
   {name:'far-back',rect:[.94,.94,0,0],z:.62,lit:1,ramp:1,color:[.6,.4,.15,1],back:true},
   {name:'near-unlit',rect:[.38,.36,.45,-.48],z:-.65,lit:0,ramp:0,color:[.72,.22,.4,1]},
   {name:'nonindexed',rect:[.24,.30,-.68,-.46],z:-.72,lit:1,ramp:0,color:[.18,.32,.55,1],nonindexed:true},
   {name:'cutout',rect:[.53,.42,.18,.35],z:-.82,lit:1,ramp:0,color:[.8,.7,.55,1],map:true},
   {name:'deep-overdraw',rect:[.91,.82,.03,-.05],z:.85,lit:1,ramp:0,color:[.4,.5,.3,1]},
   {name:'terrain',rect:[.96,.96,0,0],z:.92,lit:1,ramp:0,color:[.22,.3,.2,1],terrain:true},
   {name:'blend',rect:[.42,.34,.37,.06],z:-.9,lit:1,ramp:0,color:[.65,.4,.72,.45],map:true,transparent:true}
  ];
  const matrix=(x,y,z,tx=0,ty=0,tz=0)=>[x,0,0,0,0,y,0,0,0,0,z,0,tx,ty,tz,1];
  definitions.forEach((d,i)=>{
   const [sx,sy,x,y]=d.rect,k=i*objectStride/4;
   objectData.set(matrix(sx*2000,sy*2000,1000,x*2000,y*2000,d.z*4000),k);
   objectData.set(matrix(1/(sx*2000),1/(sy*2000),.001),k+16);
   objectData.set(d.color,k+32);objectData.set([d.lit,d.ramp,1,d.map?1:0],k+36);
   objectData.set([.08,.045,.025,d.lit?.2:0],k+40);
   const draw={object:{isMesh:true},topology:'triangle-list',material:{opacity:d.color[3],transparent:!!d.transparent,map:d.map?map:null},texture:d.map?map:null};
   d.opaque=!d.terrain&&eligibleOpaqueDraw(draw,true,!d.transparent);
  });device.queue.writeBuffer(objects,0,objectData);
  const query=stamps?device.createQuerySet({type:'timestamp',count:2}):null,resolve=stamps?makeBuffer(16,B.QUERY_RESOLVE|B.COPY_SRC):null,timing=stamps?makeBuffer(16,B.COPY_DST|B.MAP_READ):null;
  const median=a=>a.length?a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
  const half=w=>{const e=w>>10&31,f=w&1023,s=w&32768?-1:1;return e===31?NaN:s*(e?(1+f/1024)*2**(e-15):f*2**-24);};
  const compare=(a,b,decode,tolerance)=>{let changed=0,nonfinite=0,maxAbsolute=0,aboveTolerance=0;for(let i=0;i<a.length;i++){const x=decode(a[i]),y=decode(b[i]);if(!Number.isFinite(x)||!Number.isFinite(y)){nonfinite++;continue;}if(a[i]!==b[i]){changed++;const d=Math.abs(x-y);maxAbsolute=Math.max(maxAbsolute,d);if(d>tolerance(x))aboveTolerance++;}}return {channels:a.length,changed,nonfinite,maxAbsolute,aboveTolerance};};
  let lastCounts=null;
  for(const spec of specs){
   const {width:w,height:h}=spec,cs=Math.ceil(w*8/256)*256,ds=Math.ceil(w*4/256)*256,fd=new Float32Array(64);
   fd.set(matrix(1/2000,1/2000,1/4000),0);fd.set(matrix(2000,2000,4000),16);fd.set([0,0,spec.dist,3.2],32);fd.set([w,h,.5,60000],36);fd.set([.06,.11,.17,.000025],40);fd.set([-1,3,2,1.28],44);device.queue.writeBuffer(frame,0,fd);device.queue.writeBuffer(uniform,0,new Float32Array(spec.params));
   const state=pipelines.map(p=>({p,color:device.createTexture({size:[w,h],format:'rgba16float',usage:U.RENDER_ATTACHMENT|U.COPY_SRC}),depth:device.createTexture({size:[w,h],format:'depth32float',usage:U.RENDER_ATTACHMENT|U.COPY_SRC}),colorRead:makeBuffer(cs*h,B.COPY_DST|B.MAP_READ),depthRead:makeBuffer(ds*h,B.COPY_DST|B.MAP_READ),samples:[]}));
   async function render(s,lane,measure){
    const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:s.color.createView(),clearValue:{r:.04,g:.05,b:.08,a:1},loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:s.depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'},...(measure&&stamps?{timestampWrites:{querySet:query,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:{})});
    pass.setBindGroup(0,frameGroup);pass.setBindGroup(3,xenoGroup);
    const coherent=lane?createForegroundEncoder(pass,objectGroup):null;
    for(const [i,d] of definitions.entries()){
     const p=d.terrain?s.p.terrain:d.transparent?s.p.transparent:d.opaque?s.p.opaque:s.p.general,g=d.map?mappedGroup:whiteGroup,e=d.nonindexed?nonindexed:entry,count=d.nonindexed?3:6,start=d.nonindexed?4:d.back?6:0;
     if(coherent)coherent.draw(p,g,e,i*objectStride,count,start);
     else{pass.setPipeline(p);pass.setBindGroup(1,objectGroup,[i*objectStride]);pass.setBindGroup(2,g);pass.setVertexBuffer(0,e.vertexBuffer);if(e.indexBuffer){pass.setIndexBuffer(e.indexBuffer,'uint32');pass.drawIndexed(count,1,start);}else pass.draw(count,1,start);}
    }
    if(coherent)lastCounts={...coherent.counts};
    pass.end();
    if(stamps&&measure){encoder.resolveQuerySet(query,0,2,resolve,0);encoder.copyBufferToBuffer(resolve,0,timing,0,16);}
    device.queue.submit([encoder.finish()]);if(stamps&&measure){await timing.mapAsync(GPUMapMode.READ);const t=new BigUint64Array(timing.getMappedRange());s.samples.push(Number(t[1]-t[0])/1e6);timing.unmap();}else await device.queue.onSubmittedWorkDone();
   }
   for(let repeat=0;repeat<(spec.measure?9:1);repeat++)for(const lane of repeat%2?[1,0]:[0,1])await render(state[lane],lane,spec.measure&&repeat>=2);
   const encoder=device.createCommandEncoder();for(const s of state){encoder.copyTextureToBuffer({texture:s.color},{buffer:s.colorRead,bytesPerRow:cs,rowsPerImage:h},[w,h]);encoder.copyTextureToBuffer({texture:s.depth,aspect:'depth-only'},{buffer:s.depthRead,bytesPerRow:ds,rowsPerImage:h},[w,h]);}device.queue.submit([encoder.finish()]);
   await Promise.all(state.flatMap(s=>[s.colorRead.mapAsync(GPUMapMode.READ),s.depthRead.mapAsync(GPUMapMode.READ)]));
   const copy=(buffer,Type,stride,columns)=>{const all=new Type(buffer.getMappedRange()),a=new Type(columns*h),row=stride/Type.BYTES_PER_ELEMENT;for(let y=0;y<h;y++)a.set(all.subarray(y*row,y*row+columns),y*columns);return a;};
   const color=state.map(s=>copy(s.colorRead,Uint16Array,cs,w*4)),depth=state.map(s=>copy(s.depthRead,Float32Array,ds,w));
   const c=compare(color[0],color[1],half,x=>Math.max(.001,Math.abs(x)*.002)),dep=compare(depth[0],depth[1],x=>x,()=>0);
   rows.push({id:spec.id,width:w,height:h,color:c,depth:dep,gpuMs:state.map(s=>({samples:s.samples,median:median(s.samples)})),bindings:lastCounts});
   for(const s of state){s.colorRead.unmap();s.depthRead.unmap();s.colorRead.destroy();s.depthRead.destroy();s.color.destroy();s.depth.destroy();}
  }
  const validation=await device.popErrorScope();if(validation)errors.push(validation.message);
  for(const resource of [white,map,detail,frame,uniform,objects,vertex,index,query,resolve,timing])resource?.destroy();device.destroy();
  return {status:!errors.length&&rows.every(r=>!r.color.nonfinite&&!r.color.aboveTolerance&&!r.depth.nonfinite&&!r.depth.changed)?'PASS':'FAIL',timestamps:stamps,errors,definitions:definitions.map(d=>({name:d.name,opaque:d.opaque,terrain:!!d.terrain,mapped:!!d.map,transparent:!!d.transparent,nonindexed:!!d.nonindexed})),rows};
 },{codes,specs,atlas});
 Object.assign(report,result);
 for(const r of report.rows)console.log('FOREGROUND_PAIR',JSON.stringify(r));
 const totals=report.rows.reduce((a,r)=>({colorChannels:a.colorChannels+r.color.channels,colorChanged:a.colorChanged+r.color.changed,aboveTolerance:a.aboveTolerance+r.color.aboveTolerance,depthChannels:a.depthChannels+r.depth.channels,depthChanged:a.depthChanged+r.depth.changed,nonfinite:a.nonfinite+r.color.nonfinite+r.depth.nonfinite}),{colorChannels:0,colorChanged:0,aboveTolerance:0,depthChannels:0,depthChanged:0,nonfinite:0});
 report.totals=totals;console.log('FOREGROUND_TOTALS',JSON.stringify(totals));
 assert.equal(report.rows.length,specs.length);assert.ok(report.definitions.some(d=>d.opaque)&&report.definitions.some(d=>d.mapped)&&report.definitions.some(d=>d.terrain));assert.equal(report.status,'PASS');
}catch(error){report.status='FAIL';report.error=String(error.stack||error);console.error(report.error);process.exitCode=1;}
finally{await save();await browser?.close();server.kill();}
