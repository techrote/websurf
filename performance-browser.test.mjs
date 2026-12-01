import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

// Observational workload, deliberately one browser/context and no screenshots/readPixels.
// A failed GPU trial is retained as INCOMPLETE, never retried or called an app regression here.
const directory=process.env.WEBSURF_PERFORMANCE_EVIDENCE||'docs/evidence/browser-performance';
const staticRoot=path.resolve(process.env.WEBSURF_STATIC_ROOT||process.cwd());
const hz=Number(process.env.WEBSURF_PERFORMANCE_HZ||66);
if(![66,100].includes(hz))throw Error('Performance rate must be 66 or 100 Hz');
const viewport={width:1280,height:720},durationMs=1500,port=4188;
const launchArgs=['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'];
const sourceFiles=['game.mjs','render-world.mjs','simulation.mjs','physics.mjs','collision.mjs','courses.mjs','scene-compiler.mjs','scene-objects.mjs','map-schema.mjs','course-generator.mjs','run-system.mjs','replay.mjs','settings.mjs','audio.mjs','game.css','index.html','vendor/three.module.js'];
const hashSources=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async name=>[name,createHash('sha256').update(await readFile(path.join(staticRoot,name))).digest('hex')])));
const percentiles=values=>{const sorted=[...values].sort((a,b)=>a-b);const at=q=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(q*sorted.length))]:null;return {count:sorted.length,p50:at(.5),p95:at(.95),max:sorted.at(-1)??null,mean:sorted.length?sorted.reduce((s,n)=>s+n,0)/sorted.length:null};};
async function hostMemory(){try{const text=await readFile('/proc/meminfo','utf8');return Object.fromEntries(['MemTotal','MemAvailable','MemFree'].map(k=>[k+'Bytes',Number(text.match(new RegExp('^'+k+':\\s+(\\d+)','m'))?.[1]||0)*1024]));}catch{return null;}}
const evidence={scope:'One conservative hosted Chromium/SwiftShader trial of the actual WebSurf application. Timing includes cloud scheduling and software rendering. No owner-device, physical-latency or subjective-feel claim; no frame-rate threshold.',status:'RUNNING',startedAt:new Date().toISOString(),harnessSHA256:createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),workload:{viewport,deviceScaleFactor:1,requestedPixelRatio:1,hz,measurementWindowMs:durationMs,warmup:'20 simulation ticks after pointer-lock activation',input:'Real pointer lock plus held D; fixed simulation is driven by the application requestAnimationFrame loop.',sampling:'One state/resource snapshot per measured animation frame; simulation durations are the application timing around sim.step. Frame intervals include the sampler overhead. No screenshots or pixel readback.'},launchArgs,profiles:[],errors:[],crashes:[],externalRequests:[]};
let browserServer,browser,page,server,shuttingDown=false,stderrTail='';
await mkdir(directory,{recursive:true});
const save=async()=>{evidence.browserStderrTail=stderrTail;await writeFile(path.join(directory,'qualification.json'),JSON.stringify(evidence,null,2)+'\n');};
const timed=(promise,ms,label)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' exceeded '+ms+' ms; no retry')),ms);})]).finally(()=>clearTimeout(timer));};
try {
  evidence.sourceSHA256=await hashSources();evidence.hostMemoryBefore=await hostMemory();
  try{evidence.checkoutCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();evidence.workingTreeDirty=Boolean(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim());}catch{}
  await save();
  server=spawn(process.execPath,['tools/serve.mjs',staticRoot],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
  await timed(new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('exit',code=>reject(Error('Static server exited '+code)));}),10000,'Static server');
  browserServer=await chromium.launchServer({headless:true,args:launchArgs});
  browserServer.process().stderr?.on('data',chunk=>{stderrTail=(stderrTail+chunk.toString()).slice(-24000);});
  browserServer.process().once('exit',(code,signal)=>{if(!shuttingDown)evidence.processExit={code,signal};});
  browser=await chromium.connect(browserServer.wsEndpoint());evidence.browser={engine:'chromium',version:browser.version()};
  browser.on('disconnected',()=>{if(!shuttingDown)evidence.transportDisconnected=true;});
  const context=await browser.newContext({viewport,deviceScaleFactor:1});
  await context.addInitScript(()=>{if(['http:','https:'].includes(location.protocol))localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,ghost:'off',audio:false}));window.__performanceContextLoss=[];window.addEventListener('webglcontextlost',event=>window.__performanceContextLoss.push({at:performance.now(),statusMessage:event.statusMessage||''}),true);});
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();evidence.externalRequests.push(url.origin);return route.abort();});
  page=await context.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',error=>evidence.errors.push({type:'pageerror',message:error.message}));
  page.on('console',message=>{if(message.type()==='error')evidence.errors.push({type:'console',message:message.text()});});
  page.on('crash',()=>evidence.crashes.push({at:new Date().toISOString(),event:'page-crash'}));
  const base='http://127.0.0.1:'+port;
  await page.goto(base+'/index.html?test=1');await page.waitForFunction(()=>Boolean(window.websurfTest));
  evidence.webgl=await page.evaluate(()=>{const canvas=document.getElementById('surf-canvas'),gl=canvas.getContext('webgl2')||canvas.getContext('webgl'),debug=gl?.getExtension('WEBGL_debug_renderer_info');return {version:gl?.getParameter(gl.VERSION),renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER),vendor:debug?gl.getParameter(debug.UNMASKED_VENDOR_WEBGL):gl?.getParameter(gl.VENDOR),drawingBufferWidth:gl?.drawingBufferWidth,drawingBufferHeight:gl?.drawingBufferHeight,contextAttributes:gl?.getContextAttributes(),userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency};});
  await save();
  for(const courseId of ['training-ridge','glass-river','foundry-ii','stress-64']) {
    const profile={courseId,status:'STARTING'};evidence.profiles.push(profile);await save();
    if(courseId==='stress-64') {
      profile.generated=await page.evaluate(async()=>{const {generateStressCourse}=await import('/course-generator.mjs');const d=generateStressCourse('browser-performance-001');localStorage.setItem('websurf-workshop',JSON.stringify(d));return {seed:d.generator.seed,stages:d.stages.length,authoredObjects:d.objects.length,mode:d.mode};});
      await page.goto(base+'/index.html?test=1&workshop=1');await page.waitForFunction(()=>Boolean(window.websurfTest));
    } else {
      profile.loadMs=await page.evaluate(id=>{const index=websurfTest.catalog.find(c=>c.id===id).index,t=performance.now();websurfTest.select(index);return performance.now()-t;},courseId);
    }
    await page.selectOption('#rate',String(hz));
    profile.initial=await page.evaluate(()=>({state:websurfTest.state(),renderer:websurfTest.renderState()}));
    await page.click('#play');await page.waitForFunction(()=>document.pointerLockElement?.id==='surf-canvas'&&document.body.classList.contains('riding'));await page.keyboard.down('d');
    await page.waitForFunction(()=>websurfTest.state().tick>=20);
    profile.inputAudit=await page.evaluate(()=>{const frames=websurfTest.replay().frames;return {ticks:frames.reduce((n,f)=>n+f[0],0),strafeTicks:frames.reduce((n,f)=>n+(f[2]===1?f[0]:0),0),tail:frames.slice(-8)};});
    if(!profile.inputAudit.strafeTicks)throw Error('Requested D input did not reach simulation; no steering-performance claim');
    profile.status='MEASURING';await save();
    const measured=await timed(page.evaluate(durationMs=>new Promise(resolve=>{
      const started=performance.now(),initialTick=websurfTest.state().tick,frames=[],candidateSamples=[],contactSamples=[],renderCalls=[],renderedTriangles=[],geometryResources=[],textureResources=[];let last=null,finished=false;
      const finish=reason=>{if(finished)return;finished=true;const state=websurfTest.state(),metrics=websurfTest.metrics(),ticks=state.tick-initialTick;resolve({reason,elapsedMs:performance.now()-started,initialTick,finalTick:state.tick,ticks,frameMs:frames,simulationMs:ticks?metrics.simulationMs.slice(-Math.min(ticks,metrics.simulationMs.length)):[],candidateSamples,contactSamples,renderCalls,renderedTriangles,geometryResources,textureResources,renderer:websurfTest.renderState(),physics:metrics.physics,hz:metrics.hz,position:state.position,velocity:state.velocity,falls:state.falls,invalid:state.invalid,runStatus:state.run.status,contextLoss:window.__performanceContextLoss,jsHeap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize,limit:performance.memory.jsHeapSizeLimit}:null});};
      const watchdog=setTimeout(()=>finish('window-timeout'),durationMs+3000);
      function sample(now){if(finished)return;if(last!==null)frames.push(now-last);last=now;const s=websurfTest.state(),r=websurfTest.renderState();candidateSamples.push(s.metrics.candidates);contactSamples.push(s.metrics.contacts);renderCalls.push(r.calls);renderedTriangles.push(r.triangles);geometryResources.push(r.geometries);textureResources.push(r.textures);if(now-started>=durationMs){clearTimeout(watchdog);finish('complete');}else requestAnimationFrame(sample);}
      requestAnimationFrame(sample);
    }),durationMs),15000,'Measured browser window');
    profile.measurement=measured;profile.summary={frameMs:percentiles(measured.frameMs),simulationMs:percentiles(measured.simulationMs),candidatesPerSampledTick:percentiles(measured.candidateSamples),contactsPerSampledTick:percentiles(measured.contactSamples),drawCalls:percentiles(measured.renderCalls),visibleTriangles:percentiles(measured.renderedTriangles),geometryResources:percentiles(measured.geometryResources),textureResources:percentiles(measured.textureResources)};
    profile.status=measured.reason==='complete'&&!measured.contextLoss?.length?'MEASURED':'INCOMPLETE';
    console.log(courseId,profile.status,JSON.stringify({frames:profile.summary.frameMs.count,frameP50:profile.summary.frameMs.p50,frameP95:profile.summary.frameMs.p95,simulationP95:profile.summary.simulationMs.p95,candidates:profile.summary.candidatesPerSampledTick.p95,drawCalls:measured.renderer.calls}));
    await save();
    await page.keyboard.up('d');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.pointerLockElement);
    if(profile.status!=='MEASURED')throw Error(courseId+' measurement incomplete; no GPU retry');
  }
  evidence.sourceSHA256After=await hashSources();evidence.sourceChangedDuringRun=JSON.stringify(evidence.sourceSHA256)!==JSON.stringify(evidence.sourceSHA256After);
  evidence.status=evidence.sourceChangedDuringRun?'MIXED_SOURCE':evidence.errors.length?'MEASURED_WITH_ERRORS':'MEASURED';
} catch(error) {
  evidence.status='INCOMPLETE';evidence.failure={name:error.name,message:error.message};
  console.error('Browser performance trial incomplete; retained evidence, no retry:',error.message);process.exitCode=1;
} finally {
  evidence.hostMemoryAfter=await hostMemory();evidence.finishedAt=new Date().toISOString();evidence.nodeMemory=process.memoryUsage();await save();
  shuttingDown=true;
  try{await browser?.close();}catch{}
  try{await browserServer?.close();}catch{}
  server?.kill();
}
