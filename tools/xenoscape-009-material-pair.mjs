/** Actual parent/candidate material pipelines; no substitute material renderer. */
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {WGSL_MATERIAL_FUNCTIONS,GLSL_MATERIAL_FUNCTIONS} from '../xenofx-materials.mjs';
import {WGSL_FIELD_NOISE,packXenoParams} from '../xenofx-shaders.mjs';
import {GLSL_FIELD_NOISE} from '../xenofx-glsl.mjs';
import {normaliseXenoProfile,XENO_MATERIALS,XENO_MATERIAL_BLENDS,XENO_DETAIL_PATTERNS} from '../xenofx-profile.mjs';
import {getNoixturAtlas} from '../xenofx-noixtur.mjs';
const root=path.resolve(process.env.WEBSURF_BASELINE_SOURCE||'missing');
const baseline=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(baseline,'336d4433c8288afdf352cc461afabc2e0fc70c62');if(process.env.CANDIDATE)assert.equal(candidate,process.env.CANDIDATE);
const parent=await import(pathToFileURL(path.join(root,'xenofx-materials.mjs')).href);
const codes=[{wg:parent.WGSL_MATERIAL_FUNCTIONS,gl:parent.GLSL_MATERIAL_FUNCTIONS},{wg:WGSL_MATERIAL_FUNCTIONS,gl:GLSL_MATERIAL_FUNCTIONS}];
const hash=s=>createHash('sha256').update(s).digest('hex');
const report={baseline,candidate,shaderSHA256:codes.map(c=>({wgsl:hash(c.wg),glsl:hash(c.gl)})),status:'RUNNING',scope:'Actual predecessor and candidate material shader code; identical real Noixtur mip atlas, deterministic sky mips, uniforms, world coordinates, geometry, target and runtime. Per-backend comparisons only. Hosted Chromium software adapters, not owner performance.',rows:[]};
const specs=[];
function add(id,style,{dist=1800,amount=.65,iri=.8,reflection=.55,pattern='ridge',blend='overlay',atlas=true,sky=true,skyBlend=.35,index=1,measure=false}={}){
 const width=measure?640:96,height=measure?360:48;
 const profile=normaliseXenoProfile({enabled:true,quality:'balanced',intensity:1.4,seed:44017,worldScale:1000,material:{style,pattern,blend,amount,iridescence:iri,reflection,detail:.85,drift:.17,roughness:.55,scale:.65,contrast:1.3,emission:.7,veins:.9}});
 const params=packXenoParams(profile,{position:[0,0,dist],width,height,time:3.2},{enabled:true,materialDetail:1,skyMipCount:4},{atlasReady:atlas,skyReady:sky,materialSkyIndex:index,materialSkyBlend:skyBlend});
 specs.push({id,style,width,height,params:Array.from(params),measure});
}
for(const [i,style] of XENO_MATERIALS.entries()){
 add(style+'-near',style,{pattern:XENO_DETAIL_PATTERNS[i%4],blend:XENO_MATERIAL_BLENDS[i%8]});
 add(style+'-far',style,{dist:45000,pattern:XENO_DETAIL_PATTERNS[(i+1)%4],blend:XENO_MATERIAL_BLENDS[(i+3)%8],skyBlend:1});
 add(style+'-zero',style,{iri:0,amount:0,reflection:0,pattern:XENO_DETAIL_PATTERNS[(i+2)%4]});
 add(style+'-fallback',style,{atlas:false,sky:false,iri:0,reflection:.45});
}
for(const [i,blend] of XENO_MATERIAL_BLENDS.entries())add('blend-'+blend,'strata',{blend,pattern:XENO_DETAIL_PATTERNS[i%4],skyBlend:i%2,index:i%2});
add('timed-mineral','mineral',{iri:0,reflection:0,amount:0,measure:true});
add('timed-strata','strata',{iri:.18,reflection:.35,measure:true});
add('timed-far-prism','prism',{dist:45000,iri:1.4,reflection:.85,measure:true});
add('timed-obsidian','obsidian',{iri:.8,reflection:.6,measure:true});
const atlas=getNoixturAtlas().map(l=>({width:l.width,height:l.height,words:Array.from(l.data)}));
assert.equal(atlas.length,8);assert.equal(atlas[7].words.length,4);
const dir='artifacts/xenoscape-009-material';await mkdir(dir,{recursive:true});
const save=()=>writeFile(dir+'/qualification.json',JSON.stringify(report,null,2)+'\n');await save();
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});report.browser=browser.version();
 const page=await browser.newPage();await page.goto(origin+'/build-info.mjs');
 const result=await page.evaluate(async({codes,specs,atlas,wgNoise,glNoise})=>{
  const colors=[0x3000,0x3400,0x3800,0x3a00,0x3c00,0x3e00,0x4000,0x4200];
  const skyLevels=seed=>Array.from({length:4},(_,i)=>{const width=Math.max(1,8>>i),height=Math.max(1,4>>i);return {width,height,words:Array.from({length:width*height*4},(_,j)=>j%4===3?0x3c00:colors[(j*5+seed+i*3)%colors.length])};});
  const skyA=skyLevels(1),skyB=skyLevels(4);
  const rows=[],errors=[];
  const median=a=>a.length?a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
  const half=w=>{const sign=w&0x8000?-1:1,e=w>>10&31,f=w&1023;return e===31?NaN:sign*(e?(1+f/1024)*2**(e-15):f*2**-24);};
  function compare(a,b,decode=x=>x){let changed=0,nonfinite=0,maxAbsolute=0,first=null,aboveTolerance=0;for(let i=0;i<a.length;i++){const x=decode(a[i]),y=decode(b[i]);if(!Number.isFinite(x)||!Number.isFinite(y)){nonfinite++;continue;}if(a[i]!==b[i]){changed++;const delta=Math.abs(x-y);maxAbsolute=Math.max(maxAbsolute,delta);first??={index:i,before:x,after:y};if(delta>Math.max(.001,Math.abs(x)*.002))aboveTolerance++;}}return {channels:a.length,changed,nonfinite,maxAbsolute,aboveTolerance,first};}
  const adapter=await navigator.gpu?.requestAdapter();if(!adapter)throw Error('Native WebGPU unavailable');
  const stamps=adapter.features.has('timestamp-query'),d=await adapter.requestDevice({requiredFeatures:stamps?['timestamp-query']:[]});
  d.addEventListener('uncapturederror',e=>errors.push(e.error.message));
  const U=GPUTextureUsage,B=GPUBufferUsage;
  const makeTexture=levels=>{const t=d.createTexture({size:[levels[0].width,levels[0].height],mipLevelCount:levels.length,format:'rgba16float',usage:U.TEXTURE_BINDING|U.COPY_DST});levels.forEach((l,mipLevel)=>d.queue.writeTexture({texture:t,mipLevel},new Uint16Array(l.words),{bytesPerRow:l.width*8,rowsPerImage:l.height},[l.width,l.height]));return t;};
  const textures=[makeTexture(atlas),makeTexture(skyA),makeTexture(skyB)];
  const detailSampler=d.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'}),skySampler=d.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'clamp-to-edge'});
  const uniform=d.createBuffer({size:768,usage:B.UNIFORM|B.COPY_DST});
  const prefix='struct XenoParams{p:array<vec4f,48>};@group(3) @binding(0) var<uniform> xp:XenoParams;fn sat(v:f32)->f32{return clamp(v,0.0,1.0);}';
  const suffix=`struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f};
   @vertex fn vs(@builtin(vertex_index) i:u32)->V{let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:V;o.pos=vec4f(p*2.0-1.0,0.0,1.0);o.uv=p;return o;}
   @fragment fn fs(v:V)->@location(0) vec4f{
    let q=v.uv-.5;let p=vec3f(q*4600.0,sin(q.x*8.0)*160.0);let n=normalize(vec3f(.4+sin(q.x*6.0),.5+cos(q.y*7.0),1.0));
    let base=vec3f(.25,.5,.75)+vec3f(q.x*.12,q.y*.10,0.0);
    return vec4f(xenoMaterial(base,p,n,xp.p[0].xyz-p,select(0.0,1.0,v.uv.x>.5)),1.0);
   }`;
  const lanes=await Promise.all(codes.map(async c=>{
   const module=d.createShaderModule({code:prefix+wgNoise+c.wg+suffix});const info=await module.getCompilationInfo();if(info.messages.some(m=>m.type==='error'))throw Error(JSON.stringify(info.messages));
   const p=await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]}});
   const group=d.createBindGroup({layout:p.getBindGroupLayout(3),entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:textures[0].createView()},{binding:2,resource:detailSampler},{binding:3,resource:textures[1].createView()},{binding:4,resource:textures[2].createView()},{binding:5,resource:skySampler}]});
   return {p,group};
  }));
  const query=stamps?d.createQuerySet({type:'timestamp',count:2}):null,resolve=stamps?d.createBuffer({size:16,usage:B.QUERY_RESOLVE|B.COPY_SRC}):null,timing=stamps?d.createBuffer({size:16,usage:B.COPY_DST|B.MAP_READ}):null;
  for(const spec of specs){
   const {width:w,height:h}=spec,stride=Math.ceil(w*8/256)*256;
   const states=lanes.map(l=>({...l,target:d.createTexture({size:[w,h],format:'rgba16float',usage:U.RENDER_ATTACHMENT|U.COPY_SRC}),read:d.createBuffer({size:stride*h,usage:B.COPY_DST|B.MAP_READ}),samples:[]}));
   d.queue.writeBuffer(uniform,0,new Float32Array(spec.params));
   async function render(s,measure){
    const enc=d.createCommandEncoder(),pass=enc.beginRenderPass({colorAttachments:[{view:s.target.createView(),loadOp:'clear',storeOp:'store'}],...(stamps&&measure?{timestampWrites:{querySet:query,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:{})});
    pass.setPipeline(s.p);pass.setBindGroup(3,s.group);pass.draw(3);pass.end();
    if(stamps&&measure){enc.resolveQuerySet(query,0,2,resolve,0);enc.copyBufferToBuffer(resolve,0,timing,0,16);}
    d.queue.submit([enc.finish()]);if(stamps&&measure){await timing.mapAsync(GPUMapMode.READ);const t=new BigUint64Array(timing.getMappedRange());s.samples.push(Number(t[1]-t[0])/1e6);timing.unmap();}else await d.queue.onSubmittedWorkDone();
   }
   for(let i=0;i<(spec.measure?9:1);i++)for(const j of i%2?[1,0]:[0,1])await render(states[j],spec.measure&&i>=2);
   const enc=d.createCommandEncoder();for(const s of states)enc.copyTextureToBuffer({texture:s.target},{buffer:s.read,bytesPerRow:stride,rowsPerImage:h},[w,h]);d.queue.submit([enc.finish()]);
   await Promise.all(states.map(s=>s.read.mapAsync(GPUMapMode.READ)));
   const outputs=states.map(s=>{const all=new Uint16Array(s.read.getMappedRange()),a=new Uint16Array(w*h*4);for(let y=0;y<h;y++)a.set(all.subarray(y*stride/2,y*stride/2+w*4),y*w*4);return a;});
   rows.push({backend:'webgpu',id:spec.id,style:spec.style,width:w,height:h,...compare(...outputs,half),gpuMs:states.map(s=>({samples:s.samples,median:median(s.samples)}))});
   for(const s of states){s.read.unmap();s.read.destroy();s.target.destroy();}
  }
  for(const t of textures)t.destroy();uniform.destroy();query?.destroy();resolve?.destroy();timing?.destroy();d.destroy();
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{antialias:false});if(!gl||!gl.getExtension('EXT_color_buffer_float'))throw Error('WebGL2 float rendering unavailable');
  function shader(type,code){const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  const vs=shader(gl.VERTEX_SHADER,`#version 300 es
   precision highp float;out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0,1);uv=p;}`);
  const programs=codes.map(c=>{const fs=shader(gl.FRAGMENT_SHADER,`#version 300 es
   precision highp float;precision highp int;precision highp sampler2D;uniform vec4 xp[48];in vec2 uv;out vec4 color;`+glNoise+c.gl+`
   void main(){vec2 q=uv-.5;vec3 p=vec3(q*4600.0,sin(q.x*8.0)*160.0),n=normalize(vec3(.4+sin(q.x*6.0),.5+cos(q.y*7.0),1.0)),base=vec3(.25,.5,.75)+vec3(q.x*.12,q.y*.10,0.0);color=vec4(xenoMaterial(base,p,n,xp[0].xyz-p,uv.x>.5?1.0:0.0),1.0);}`);
   const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));gl.deleteShader(fs);return p;});
  function glTexture(levels,unit,repeatY){gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,levels.length,gl.RGBA16F,levels[0].width,levels[0].height);levels.forEach((l,i)=>gl.texSubImage2D(gl.TEXTURE_2D,i,0,0,l.width,l.height,gl.RGBA,gl.HALF_FLOAT,new Uint16Array(l.words)));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeatY?gl.REPEAT:gl.CLAMP_TO_EDGE);return t;}
  const gt=[glTexture(atlas,0,true),glTexture(skyA,1,false),glTexture(skyB,2,false)];
  const fb=gl.createFramebuffer(),vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  for(const spec of specs){
   const {width:w,height:h}=spec;gl.activeTexture(gl.TEXTURE3);const target=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,target);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,target,0);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete half-float target');
   gl.viewport(0,0,w,h);const outputs=[];
   for(const p of programs){gl.useProgram(p);gl.uniform4fv(gl.getUniformLocation(p,'xp[0]'),new Float32Array(spec.params));for(const [i,key] of ['xenoDetail','xenoSkyA','xenoSkyB'].entries())gl.uniform1i(gl.getUniformLocation(p,key),i);gl.drawArrays(gl.TRIANGLES,0,3);const output=new Float32Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,output);outputs.push(output);const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('WebGL error '+e);}
   rows.push({backend:'webgl',id:spec.id,style:spec.style,width:w,height:h,...compare(...outputs)});
   gl.deleteTexture(target);
  }
  for(const p of programs)gl.deleteProgram(p);for(const t of gt)gl.deleteTexture(t);gl.deleteFramebuffer(fb);gl.deleteVertexArray(vao);gl.deleteShader(vs);
  return {status:!errors.length&&rows.every(r=>!r.nonfinite&&!r.aboveTolerance)?'PASS':'FAIL',timestamps:stamps,errors,rows};
 },{codes,specs,atlas,wgNoise:WGSL_FIELD_NOISE,glNoise:GLSL_FIELD_NOISE});
 Object.assign(report,result);for(const row of report.rows)console.log('MATERIAL_PAIR',JSON.stringify(row));
 const totals=Object.fromEntries(['webgpu','webgl'].map(backend=>[backend,report.rows.filter(r=>r.backend===backend).reduce((a,r)=>({channels:a.channels+r.channels,changed:a.changed+r.changed,nonfinite:a.nonfinite+r.nonfinite,aboveTolerance:a.aboveTolerance+r.aboveTolerance}),{channels:0,changed:0,nonfinite:0,aboveTolerance:0})]));
 report.totals=totals;console.log('MATERIAL_TOTALS',JSON.stringify(totals));assert.equal(report.status,'PASS');
}catch(error){report.status='FAIL';report.error=String(error.stack||error);console.error(report.error);process.exitCode=1;}
finally{await save();await browser?.close();server.kill();}
