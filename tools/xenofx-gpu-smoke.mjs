import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';

const port=Number(process.env.XENO_TEST_PORT||4185),server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
let browser;
try {
  browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader']});
  const page=await browser.newPage();const consoleErrors=[];
  page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
  await page.goto(`http://127.0.0.1:${port}/build-info.mjs`);
  const result=await page.evaluate(async()=>{
    const adapter=await navigator.gpu?.requestAdapter();if(!adapter)return {status:'unsupported',reason:'No WebGPU adapter'};
    const device=await adapter.requestDevice(),errors=[];device.addEventListener('uncapturederror',event=>errors.push(event.error.message));
    const {createWebGPUXenoEffects}=await import('./xenofx-webgpu.mjs'),{normaliseXenoProfile}=await import('./xenofx-profile.mjs');
    const fx=await createWebGPUXenoEffects({device,format:'rgba8unorm'}),U=GPUTextureUsage,w=128,h=96;
    const color=device.createTexture({size:[w,h],format:'rgba16float',usage:U.TEXTURE_BINDING|U.RENDER_ATTACHMENT}),depth=device.createTexture({size:[w,h],format:'depth32float',usage:U.TEXTURE_BINDING|U.RENDER_ATTACHMENT});
    const target=device.createTexture({size:[w,h],format:'rgba8unorm',usage:U.RENDER_ATTACHMENT|U.COPY_SRC});
    const camera={near:.5,far:60000,fov:90,aspect:w/h,matrixWorld:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}};
    const profile=normaliseXenoProfile({enabled:true,quality:'performance',sky:{family:'nebula',planet:1,ring:1},clouds:{enabled:true,density:4,coverage:1,scale:5.85,altitude:.58,detail:0,position:[0,1200,-5500],size:[12000,6000,14000]},volume:{enabled:true,source:'cellular',position:[0,0,-5000],size:[12000,8000,14000]},material:{style:'spectral',pattern:'weave',reflection:1},optics:{bloom:.2,darkBloom:.1}});
    const feedbackProfile=normaliseXenoProfile({...profile,quality:'balanced',clouds:{...profile.clouds,enabled:false},volume:{...profile.volume,enabled:false},temporal:{feedback:true,persistence:.85,decay:.99,warp:.02}});
    const cases=[];
    for(const [name,time,active] of [['initial',0,profile],['cached',.01,profile],['after-stall',10,profile],['feedback-initial',10.02,feedbackProfile],['feedback-history',10.04,feedbackProfile],['camera-cut',10.06,feedbackProfile]]){
      if(name==='camera-cut')camera.matrixWorld.elements[12]=5000;
      const encoder=device.createCommandEncoder();const clear=encoder.beginRenderPass({colorAttachments:[{view:color.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:.1,g:.15,b:.2,a:1}}],depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:1}});clear.end();
      const encoded=fx.encode({encoder,sceneColorView:color.createView(),sceneDepthView:depth.createView(),camera,profile:active,time,width:w,height:h,targetView:target.createView()});
      device.queue.submit([encoder.finish()]);await device.queue.onSubmittedWorkDone();cases.push({name,encoded,stats:fx.stats()});
    }
    const read=device.createBuffer({size:w*h*4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),copy=device.createCommandEncoder();copy.copyTextureToBuffer({texture:target},{buffer:read,bytesPerRow:w*4,rowsPerImage:h},[w,h]);device.queue.submit([copy.finish()]);await read.mapAsync(GPUMapMode.READ);const pixels=new Uint8Array(read.getMappedRange());let min=255,max=0,sum=0;for(let i=0;i<pixels.length;i+=4)for(let c=0;c<3;c++){min=Math.min(min,pixels[i+c]);max=Math.max(max,pixels[i+c]);sum+=pixels[i+c];}read.unmap();read.destroy();
    fx.setProfile({...profile,enabled:false});const disabledEncoder=device.createCommandEncoder();const disabled=fx.encode({encoder:disabledEncoder,sceneColorView:color.createView(),sceneDepthView:depth.createView(),camera,time:11,width:w,height:h,targetView:target.createView()});device.queue.submit([disabledEncoder.finish()]);await device.queue.onSubmittedWorkDone();const disabledStats=fx.stats();fx.setProfile(feedbackProfile);const resumedEncoder=device.createCommandEncoder();const resumed=fx.encode({encoder:resumedEncoder,sceneColorView:color.createView(),sceneDepthView:depth.createView(),camera,time:12,width:w,height:h,targetView:target.createView()});device.queue.submit([resumedEncoder.finish()]);await device.queue.onSubmittedWorkDone();const resumedStats=fx.stats();fx.dispose();await device.queue.onSubmittedWorkDone();
    color.destroy();depth.destroy();target.destroy();return {status:errors.length?'fail':'pass',adapter:{vendor:adapter.info.vendor,architecture:adapter.info.architecture,device:adapter.info.device,description:adapter.info.description},cases,pixels:{min,max,mean:sum/(w*h*3)},disabled,disabledStats,resumed,resumedStats,errors};
  });
  result.consoleErrors=consoleErrors;result.evidenceBoundary='Chromium SwiftShader software WebGPU; actual shader execution/readback, not owner hardware timing';
  await mkdir('docs/evidence/xenoscape-001',{recursive:true});await writeFile('docs/evidence/xenoscape-001/synthesis-gpu-smoke.json',JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='pass'||result.errors?.length||result.consoleErrors.length||result.pixels?.max<=result.pixels?.min||result.disabled!==false||result.resumed!==true||result.cases?.find(x=>x.name==='feedback-history')?.stats.history.age!==2||result.cases?.find(x=>x.name==='camera-cut')?.stats.history.age!==1)process.exitCode=1;
} finally {await browser?.close();server.kill();}
