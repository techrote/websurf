/** Actual predecessor/candidate render pipelines, identical synthetic
 * foreground depth discontinuities, cloud and volume texture inputs. */
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {VOLUME_RAY_WGSL,COMPOSITE_WGSL,packXenoParams} from '../xenofx-shaders.mjs';
import {normaliseXenoProfile} from '../xenofx-profile.mjs';
const root=path.resolve(process.env.WEBSURF_BASELINE_SOURCE||'missing');
const baseline=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(baseline,'35d1eac380086a1447e069369bc6011d7b8f78eb');if(process.env.CANDIDATE)assert.equal(candidate,process.env.CANDIDATE);
const parent=await import(pathToFileURL(path.join(root,'xenofx-shaders.mjs')).href);
const codes=[{ray:parent.VOLUME_RAY_WGSL,composite:parent.COMPOSITE_WGSL},{ray:VOLUME_RAY_WGSL,composite:COMPOSITE_WGSL}];
const hash=s=>createHash('sha256').update(s).digest('hex');
const specs=[];
for(const [width,height,rayWidth,rayHeight] of [[96,54,48,27],[95,53,24,14],[96,54,96,54],[640,360,320,180]])for(const variant of (width===640?['cloud-volume']:['cloud-volume','cloud-only','volume-only','no-fog','depth','volume-debug'])){
 const cloud=variant!=='volume-only',volume=variant!=='cloud-only',debug=variant==='depth'?1:variant==='volume-debug'?2:0;
 const profile=normaliseXenoProfile({enabled:true,intensity:1,quality:'balanced',clouds:{enabled:cloud,position:[0,0,-1800],size:[5000,3600,4000],density:1,depthSoftness:.01,edgeFade:.1,lightSteps:1},volume:{enabled:volume,position:[0,0,-2400],size:[4500,3500,5000],density:.7,absorption:.5,edgeFade:.12},optics:{fog:variant==='no-fog'?0:.2,density:.5}});
 const plan={enabled:true,cloudEdge:cloud?4:0,volumeEdge:volume?4:0,cloudSteps:cloud?12:0,volumeSteps:volume?12:0,lightSteps:1,rayWidth,rayHeight,skyMipCount:1};
 const params=packXenoParams(profile,{width,height,time:2,debug},plan,{cloudBlend:.4,volumeBlend:.6,skyBlend:.35});
 specs.push({width,height,rayWidth,rayHeight,variant,params:Array.from(params),measure:width===640});
}
const report={baseline,candidate,shaderSHA256:codes.map(row=>({ray:hash(row.ray),composite:hash(row.composite)})),scope:'Actual native shader pairs with controlled HDR radiance, near/far depth edges and fixed 3D texture inputs. Isolated composite timestamps exclude ray generation/readback. Hosted Chromium SwiftShader; no physical owner frame-rate claim.',status:'RUNNING'};
const dir='artifacts/xenoscape-005-depth';await mkdir(dir,{recursive:true});const save=()=>writeFile(dir+'/qualification.json',JSON.stringify(report,null,2)+'\n');await save();
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});report.browser=browser.version();
 const page=await browser.newPage();await page.goto(origin+'/build-info.mjs');
 const result=await page.evaluate(async({codes,specs})=>{
  const adapter=await navigator.gpu?.requestAdapter();if(!adapter)return {status:'BLOCKED'};
  const timestamps=adapter.features.has('timestamp-query'),d=await adapter.requestDevice({requiredFeatures:timestamps?['timestamp-query']:[]}),errors=[];
  d.addEventListener('uncapturederror',e=>errors.push(e.error.message));
  const U=GPUTextureUsage,B=GPUBufferUsage;
  const sampler=d.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',addressModeW:'clamp-to-edge'});
  async function module(code){const m=d.createShaderModule({code}),i=await m.getCompilationInfo(),e=i.messages.filter(x=>x.type==='error');if(e.length)throw Error(JSON.stringify(e));return m;}
  async function pipeline(code,formats){const m=await module(code);return d.createRenderPipelineAsync({layout:'auto',vertex:{module:m,entryPoint:'quad'},fragment:{module:m,entryPoint:'main',targets:formats.map(format=>({format}))}});}
  const lanes=await Promise.all(codes.map(async(c,i)=>({ray:await pipeline(c.ray,['rgba16float',i?'rg32float':'r32float']),composite:await pipeline(c.composite,['rgba16float']),format:i?'rg32float':'r32float'})));
  const depthCode=await module(`struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f};
   @vertex fn vs(@builtin(vertex_index) i:u32)->V {let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:V;o.pos=vec4f(p*2.0-1.0,0.0,1.0);o.uv=vec2f(p.x,1.0-p.y);return o;}
   @fragment fn fs(v:V)->@builtin(frag_depth) f32 {let u=v.uv;
    if(u.x>.69){return 1.0;}
    if(u.x<.28){return .997+u.y*.002;}
    if(u.y<.4){return .99965;}
    return .99+u.x*.004;
   }`);
  const depthPipeline=await d.createRenderPipelineAsync({layout:'auto',vertex:{module:depthCode,entryPoint:'vs'},fragment:{module:depthCode,entryPoint:'fs',targets:[]},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'always'}});
  const fromHalf=w=>{const sign=w&0x8000?-1:1,e=w>>10&31,f=w&1023;return e===31?NaN:sign*(e?(1+f/1024)*2**(e-15):f*2**-24);};
  const texture=(w,h,format='rgba16float',extra=0)=>d.createTexture({size:[w,h],format,usage:U.RENDER_ATTACHMENT|U.TEXTURE_BINDING|U.COPY_SRC|extra});
  const words=[0x0000,0x3000,0x3400,0x3800,0x3a00,0x3c00,0x3e00,0x4000];
  function field(seed){const t=d.createTexture({size:[4,4,4],dimension:'3d',format:'rgba16float',usage:U.TEXTURE_BINDING|U.COPY_DST});const a=new Uint16Array(4*4*4*4);for(let i=0;i<a.length;i++)a[i]=words[(i*13+Math.floor(i/4)*7+seed)%words.length];d.queue.writeTexture({texture:t},a,{bytesPerRow:32,rowsPerImage:4},[4,4,4]);return t;}
  const fields=[field(1),field(2),field(3),field(4)];
  function flat(w,h,seed){const t=texture(w,h,'rgba16float',U.COPY_DST),a=new Uint16Array(w*h*4);for(let i=0;i<a.length;i++)a[i]=i%4===3?0x3c00:words[(Math.floor(i/4)*5+i%4*3+seed)%8];d.queue.writeTexture({texture:t},a,{bytesPerRow:w*8,rowsPerImage:h},[w,h]);return t;}
  const skyA=flat(8,4,2),skyB=flat(8,4,4),uniform=d.createBuffer({size:768,usage:B.UNIFORM|B.COPY_DST});
  const query=timestamps?d.createQuerySet({type:'timestamp',count:2}):null,resolve=timestamps?d.createBuffer({size:16,usage:B.QUERY_RESOLVE|B.COPY_SRC}):null,timeRead=timestamps?d.createBuffer({size:16,usage:B.COPY_DST|B.MAP_READ}):null;
  const group=(p,entries)=>d.createBindGroup({layout:p.getBindGroupLayout(0),entries:entries.map((resource,binding)=>({resource,binding}))});
  const attach=t=>({view:t.createView(),loadOp:'clear',storeOp:'store'});
  const rows=[];
  for(const spec of specs){
   const {width:w,height:h,rayWidth:rw,rayHeight:rh}=spec;
   const depth=texture(w,h,'depth32float'),scene=flat(w,h,5);
   const bytesPerRow=Math.ceil(w*8/256)*256,readSize=bytesPerRow*h;
   const state=lanes.map(lane=>{
    const ray=texture(rw,rh),rayDepth=texture(rw,rh,lane.format),out=texture(w,h),read=d.createBuffer({size:readSize,usage:B.COPY_DST|B.MAP_READ});
    const rg=group(lane.ray,[{buffer:uniform},sampler,depth.createView(),...fields.map(t=>t.createView({dimension:'3d'}))]);
    const cg=group(lane.composite,[{buffer:uniform},sampler,scene.createView(),depth.createView(),skyB.createView(),ray.createView(),rayDepth.createView(),skyA.createView()]);
    return {rayPipeline:lane.ray,compositePipeline:lane.composite,ray,rayDepth,out,read,rg,cg,timings:[]};
   });
   d.queue.writeBuffer(uniform,0,new Float32Array(spec.params));
   let encoder=d.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}});
   pass.setPipeline(depthPipeline);pass.draw(3);pass.end();
   for(const s of state){pass=encoder.beginRenderPass({colorAttachments:[attach(s.ray),attach(s.rayDepth)]});pass.setPipeline(s.rayPipeline);pass.setBindGroup(0,s.rg);pass.draw(3);pass.end();}
   d.queue.submit([encoder.finish()]);await d.queue.onSubmittedWorkDone();
   async function composite(s,measure){
    const enc=d.createCommandEncoder(),p=enc.beginRenderPass({colorAttachments:[attach(s.out)],...(timestamps&&measure?{timestampWrites:{querySet:query,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:{})});
    p.setPipeline(s.compositePipeline);p.setBindGroup(0,s.cg);p.draw(3);p.end();
    if(timestamps&&measure){enc.resolveQuerySet(query,0,2,resolve,0);enc.copyBufferToBuffer(resolve,0,timeRead,0,16);}
    d.queue.submit([enc.finish()]);
    if(timestamps&&measure){await timeRead.mapAsync(GPUMapMode.READ);const t=new BigUint64Array(timeRead.getMappedRange());if(t[1]>=t[0])s.timings.push(Number(t[1]-t[0])/1e6);timeRead.unmap();}else await d.queue.onSubmittedWorkDone();
   }
   if(spec.measure)for(let i=0;i<9;i++)for(const j of i%2?[1,0]:[0,1])await composite(state[j],i>=2);
   else for(const s of state)await composite(s,false);
   encoder=d.createCommandEncoder();for(const s of state)encoder.copyTextureToBuffer({texture:s.out},{buffer:s.read,bytesPerRow,rowsPerImage:h},[w,h]);
   d.queue.submit([encoder.finish()]);await Promise.all(state.map(s=>s.read.mapAsync(GPUMapMode.READ)));
   const [a,b]=state.map(s=>new Uint16Array(s.read.getMappedRange()));let channels=0,changed=0,nonfinite=0,maxAbsolute=0,maxRelative=0,overTolerance=0,firstMismatch=null;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<4;c++){
    const i=y*bytesPerRow/2+x*4+c;channels++;
    const va=fromHalf(a[i]),vb=fromHalf(b[i]);if(!Number.isFinite(va)||!Number.isFinite(vb)){nonfinite++;continue;}
    if(a[i]!==b[i]){changed++;const delta=Math.abs(va-vb),rel=delta/Math.max(.01,Math.abs(va));maxAbsolute=Math.max(maxAbsolute,delta);maxRelative=Math.max(maxRelative,rel);if(delta>Math.max(.001,Math.abs(va)*.002)){overTolerance++;firstMismatch??={x,y,c,va,vb};}}
   }
   const median=v=>v.length?v.slice().sort((a,b)=>a-b)[Math.floor(v.length/2)]:null;
   rows.push({width:w,height:h,rayWidth:rw,rayHeight:rh,variant:spec.variant,channels,changed,nonfinite,maxAbsolute,maxRelative,overTolerance,firstMismatch,compositeGpuMs:state.map(s=>({samples:s.timings,median:median(s.timings)}))});
   for(const s of state){s.read.unmap();s.read.destroy();s.ray.destroy();s.rayDepth.destroy();s.out.destroy();}depth.destroy();scene.destroy();
  }
  for(const t of fields)t.destroy();skyA.destroy();skyB.destroy();uniform.destroy();query?.destroy();resolve?.destroy();timeRead?.destroy();d.destroy();
  return {status:!errors.length&&rows.every(r=>!r.nonfinite&&!r.overTolerance)?'PASS':'FAIL',timestamps,errors,rows};
 },{codes,specs});
 Object.assign(report,result);for(const row of report.rows||[])console.log(JSON.stringify(row));assert.equal(report.status,'PASS');
}catch(error){report.error=String(error.stack||error);if(report.status!=='BLOCKED')report.status='FAIL';process.exitCode=1;}
finally{await save();await browser?.close();server.kill();}
