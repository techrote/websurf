/** Matched direct GPU compute qualification against the exact parent shader.
 * Timings exclude texture readback; unsupported GPU timestamps remain null. */
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {CLOUD_DENSITY_WGSL,packXenoParams} from '../xenofx-shaders.mjs';
import {normaliseXenoProfile} from '../xenofx-profile.mjs';
import {planXenoWorkload} from '../xenofx-cache.mjs';
const base=process.env.WEBSURF_BASELINE_SOURCE;
assert.ok(base,'Extract the exact parent source first');
const root=path.resolve(base),baseline=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(baseline,process.env.BASELINE||'abb316217783fd83045df81d5542b7aa5fb7c815');
if(process.env.CANDIDATE)assert.equal(candidate,process.env.CANDIDATE);
const {CLOUD_DENSITY_WGSL:parentCode}=await import(pathToFileURL(path.join(root,'xenofx-shaders.mjs')).href);
const codes=[parentCode,CLOUD_DENSITY_WGSL],digest=s=>createHash('sha256').update(s).digest('hex');
const specimens=[
 {name:'membranes',edge:24,density:4,coverage:1,scale:5.85,altitude:.58,detail:0,height:5,time:.33},
 {name:'detail',edge:24,density:1.4,coverage:.45,scale:1.6,altitude:.58,detail:.3,height:5,time:.7},
 {name:'thin-layer',edge:24,density:2.5,coverage:.65,scale:.5,altitude:.12,detail:.5,height:.5,time:1.25},
 {name:'seeded-evolution',edge:16,seed:1291,density:1.2,coverage:.7,scale:3,altitude:1.2,detail:.6,height:6,time:.65}
].map(spec=>{const profile=normaliseXenoProfile({enabled:true,seed:spec.seed||0,quality:'performance',clouds:{enabled:true,...spec,windSpeed:1}});return {...spec,uniform:Array.from(packXenoParams(profile,{time:spec.time},planXenoWorkload(profile,128,96)))};});
const dir=path.resolve(process.env.WEBSURF_XENO_KERNEL_EVIDENCE||'artifacts/xenoscape-003-cloud');
await mkdir(dir,{recursive:true});
const report={baseline,candidate,shaderSHA256:codes.map(digest),scope:'Actual Chromium/SwiftShader WebGPU compute dispatch. Parent/candidate alternate order; no TITAN RTX or physical presentation claim.',warmup:2,repetitions:7,status:'RUNNING'};
const save=()=>writeFile(path.join(dir,'qualification.json'),JSON.stringify(report,null,2)+'\n');
await save();
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});report.browser=browser.version();
 const page=await browser.newPage();
 await page.goto(origin+'/build-info.mjs');
 const result=await page.evaluate(async({codes,specimens,warmup,repetitions})=>{
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)return {status:'BLOCKED',reason:'No WebGPU adapter'};
  const timestamp=adapter.features.has('timestamp-query');
  const d=await adapter.requestDevice({requiredFeatures:timestamp?['timestamp-query']:[]}),errors=[];
  d.addEventListener('uncapturederror',e=>errors.push(e.error.message));
  const pipelines=await Promise.all(codes.map(async(code,i)=>{
   const module=d.createShaderModule({code,label:'Cloud '+i}),info=await module.getCompilationInfo();
   const failure=info.messages.filter(x=>x.type==='error');if(failure.length)throw Error(JSON.stringify(failure));
   return d.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}});
  }));
  const query=timestamp?d.createQuerySet({type:'timestamp',count:2}):null;
  const resolved=timestamp?d.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}):null;
  const readTime=timestamp?d.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}):null;
  function distribution(values){const v=values.filter(Number.isFinite).sort((a,b)=>a-b),pick=p=>v.length?v[Math.max(0,Math.ceil(p*v.length)-1)]:null;return {count:v.length,p50:pick(.5),p95:pick(.95),p99:pick(.99),max:v.at(-1)??null};}
  const rows=[];
  for(const specimen of specimens){
   const n=specimen.edge,bytesPerRow=Math.ceil(n*8/256)*256,bytes=bytesPerRow*n*n;
   const lanes=pipelines.map(pipeline=>{
    const uniform=d.createBuffer({size:768,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const texture=d.createTexture({size:[n,n,n],dimension:'3d',format:'rgba16float',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC});
    const read=d.createBuffer({size:bytes,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    d.queue.writeBuffer(uniform,0,new Float32Array(specimen.uniform));
    const group=d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:texture.createView({dimension:'3d'})}]});
    return {pipeline,uniform,texture,read,group,gpu:[],completion:[]};
   });
   async function dispatch(lane,measure){
    const start=performance.now(),encoder=d.createCommandEncoder();
    const pass=encoder.beginComputePass(timestamp?{timestampWrites:{querySet:query,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:{});
    pass.setPipeline(lane.pipeline);pass.setBindGroup(0,lane.group);pass.dispatchWorkgroups(Math.ceil(n/4),Math.ceil(n/4),Math.ceil(n/4));pass.end();
    if(timestamp){encoder.resolveQuerySet(query,0,2,resolved,0);encoder.copyBufferToBuffer(resolved,0,readTime,0,16);}
    d.queue.submit([encoder.finish()]);let gpuMs=null;
    if(timestamp){await readTime.mapAsync(GPUMapMode.READ);const t=new BigUint64Array(readTime.getMappedRange());if(t[1]>=t[0])gpuMs=Number(t[1]-t[0])/1e6;readTime.unmap();}
    else await d.queue.onSubmittedWorkDone();
    if(measure){lane.completion.push(performance.now()-start);if(gpuMs!==null)lane.gpu.push(gpuMs);}
   }
   for(let i=0;i<warmup+repetitions;i++)for(const j of i%2?[1,0]:[0,1])await dispatch(lanes[j],i>=warmup);
   const encoder=d.createCommandEncoder();
   for(const lane of lanes)encoder.copyTextureToBuffer({texture:lane.texture},{buffer:lane.read,bytesPerRow,rowsPerImage:n},[n,n,n]);
   d.queue.submit([encoder.finish()]);await Promise.all(lanes.map(lane=>lane.read.mapAsync(GPUMapMode.READ)));
   const [a,b]=lanes.map(lane=>new Uint16Array(lane.read.getMappedRange()));
   let channels=0,mismatched=0,nonzero=0,firstMismatch=null;
   for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(let c=0;c<4;c++){
    const at=(z*n+y)*bytesPerRow/2+x*4+c;channels++;
    if(a[at]!==b[at]){mismatched++;firstMismatch??={x,y,z,c,parent:a[at],candidate:b[at]};}
    if(c===0&&a[at])nonzero++;
   }
   rows.push({name:specimen.name,edge:n,channels,mismatched,firstMismatch,nonzeroDensityVoxels:nonzero,measurements:lanes.map(lane=>({gpuMs:distribution(lane.gpu),completionMs:distribution(lane.completion),gpuSamples:lane.gpu,completionSamples:lane.completion}))});
   for(const lane of lanes){lane.read.unmap();lane.read.destroy();lane.texture.destroy();lane.uniform.destroy();}
  }
  query?.destroy();resolved?.destroy();readTime?.destroy();d.destroy();
  return {status:!errors.length&&rows.every(row=>row.mismatched===0)?'PASS':'FAIL',timestampQuery:timestamp,errors,rows};
 },{codes,specimens,warmup:report.warmup,repetitions:report.repetitions});
 Object.assign(report,result);
 for(const row of report.rows||[])console.log(JSON.stringify(row));
 assert.equal(report.status,'PASS','Exact parent/candidate half-float output is mandatory');
}catch(error){report.status=report.status==='BLOCKED'?'BLOCKED':'FAIL';report.error=String(error.stack||error);process.exitCode=1;}
finally{await save();await browser?.close();server.kill();}
