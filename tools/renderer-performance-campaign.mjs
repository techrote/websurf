import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {frameDistribution} from '../renderer-policy.mjs';
import {rendererEvidenceSource} from './renderer-evidence.mjs';

const toolRoot=fileURLToPath(new URL('..',import.meta.url)),sourceRoot=path.resolve(process.env.WEBSURF_XENO_SOURCE||toolRoot),baselineRoot=process.env.WEBSURF_BASELINE_SOURCE?path.resolve(process.env.WEBSURF_BASELINE_SOURCE):null;
const directory=path.resolve(process.env.WEBSURF_PERFORMANCE_EVIDENCE||path.join(toolRoot,'docs/evidence/xenoscape-performance'));
const viewport={width:Number(process.env.WEBSURF_PERFORMANCE_WIDTH||960),height:Number(process.env.WEBSURF_PERFORMANCE_HEIGHT||540)};
const frames=Number(process.env.WEBSURF_PERFORMANCE_FRAMES||120),warmup=Number(process.env.WEBSURF_PERFORMANCE_WARMUP||30),maxMs=Number(process.env.WEBSURF_PERFORMANCE_MAX_MS||60000);
assert.ok(Number.isInteger(frames)&&frames>=15&&frames<=1800);assert.ok(Number.isInteger(warmup)&&warmup>=0&&warmup<=600);assert.ok(maxMs>=1000&&maxMs<=300000);assert.ok(viewport.width>=320&&viewport.width<=1920&&viewport.height>=180&&viewport.height<=1080);
const fixedClock=process.env.WEBSURF_PERFORMANCE_MATCHED_CLOCK==='1';
const selected=process.env.WEBSURF_PERFORMANCE_CASES?.split(',').filter(Boolean),backendSelection=process.env.WEBSURF_PERFORMANCE_BACKENDS?.split(',')||['webgl','webgpu'];
const definitions=[
  {id:'off',effect:'off'},{id:'off-no-aa',effect:'off',antialias:false},
  ...['neutral','sky','clouds','volume','material','optics'].map(effect=>({id:effect,effect,quality:'performance'})),
  ...['competitive','performance','balanced','immersive','extreme'].map(quality=>({id:'combined-'+quality,effect:'combined',quality})),
  {id:'combined-paused',effect:'combined',quality:'balanced',paused:true},
  {"id":"mineral-near","effect":"combined","quality":"performance","paused":true,"profile":{"clouds":{"enabled":false},"volume":{"enabled":false},"sky":{"family":"gradient","stars":0,"planet":0,"ring":0},"optics":{"bloom":0,"darkBloom":0,"fog":0,"density":0,"distortion":0},"material":{"style":"mineral","iridescence":0,"amount":0,"reflection":0,"detail":0.8}}},
  {"id":"strata-overview","effect":"combined","quality":"performance","course":"amber-switchbacks","overview":true,"landmarks":true,"paused":true,"profile":{"clouds":{"enabled":false},"volume":{"enabled":false},"sky":{"family":"gradient","stars":0,"planet":0,"ring":0},"optics":{"bloom":0,"darkBloom":0,"fog":0,"density":0,"distortion":0},"material":{"style":"strata","iridescence":0.18,"amount":0.5,"reflection":0.35,"detail":0.85,"pattern":"ridge","blend":"hard-light"}}},
  {"id":"prism-overview","effect":"combined","quality":"performance","course":"prismatic-longwater","overview":true,"landmarks":true,"paused":true,"profile":{"clouds":{"enabled":false},"volume":{"enabled":false},"sky":{"family":"gradient","stars":0,"planet":0,"ring":0},"optics":{"bloom":0,"darkBloom":0,"fog":0,"density":0,"distortion":0},"material":{"style":"prism","iridescence":1.3,"amount":0.35,"reflection":0.8,"detail":0.85,"pattern":"weave","blend":"soft-light"}}},
  {id:'rapid-camera',effect:'combined',quality:'performance',motion:'rapid'},
  {id:'cap-30',effect:'combined',quality:'performance',cap:30},
  {id:'cap-60',effect:'combined',quality:'performance',cap:60},
  {id:'timer-unlimited',effect:'combined',quality:'performance',scheduler:'timer'},
  {id:'expedition',effect:'combined',quality:'performance',course:'infinite-cathedral',preset:'infinite-cathedral',landmarks:true,motion:'traversal'}
];
const cases=[...(baselineRoot?[{id:'original-webgl-off',backend:'webgl',effect:'off',original:true}]:[]),...backendSelection.flatMap(backend=>definitions.map(spec=>({...spec,id:backend+'-'+spec.id,backend})))].filter(spec=>!selected||selected.includes(spec.id));
assert.ok(cases.length>0);for(const spec of cases)assert.ok(['webgl','webgpu'].includes(spec.backend));
const harnessSource=await readFile(new URL('./renderer-performance-page.mjs',import.meta.url),'utf8');
const launchArgs=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader'];
const report={status:'RUNNING',scope:'Renderer specimen using actual packaged course, simulation and presentation modules. Hosted Linux Chromium/SwiftShader, one active specimen at a time. No owner-GPU budget, physical display, input-latency or human-playability conclusion. Main application UI overhead is outside this specimen.',startedAt:new Date().toISOString(),viewport,frames,warmup,maxMs,fixedClock,launchArgs,browserHarnessSha256:createHash('sha256').update(harnessSource).digest('hex'),cases:[],errors:[],externalRequests:[],sourceBefore:await rendererEvidenceSource('tools/renderer-performance-campaign.mjs',{root:sourceRoot}),baselineSource:baselineRoot?await rendererEvidenceSource('tools/renderer-performance-campaign.mjs',{root:baselineRoot}):null};
await mkdir(directory,{recursive:true});const save=()=>writeFile(path.join(directory,'qualification.json'),JSON.stringify(report,null,2)+'\n');await save();
let browser,server,page;
function summarize(measured) {
  const gpu=measured.gpuSamples||[],names=[...new Set(gpu.flatMap(sample=>Object.keys(sample.passes||{})))];
  return {callbacks:measured.callbackIntervalsMs.length+1,acceptedSubmissions:measured.accepted,skippedForBacklog:measured.skipped,observedSubmissionRate:measured.elapsedMs>0?measured.accepted*1000/measured.elapsedMs:null,
    callbackMs:frameDistribution(measured.callbackIntervalsMs),submissionIntervalMs:frameDistribution(measured.submissionIntervalsMs),cpuSubmissionMs:frameDistribution(measured.cpuSubmissionMs),observerMs:frameDistribution(measured.observerMs),
    gpuSceneMs:frameDistribution(gpu.map(sample=>sample.sceneMs)),gpuEnvironmentAndPresentationMs:frameDistribution(gpu.map(sample=>sample.environmentAndPresentationMs)),gpuSubmittedSpanMs:frameDistribution(gpu.map(sample=>sample.submittedGpuSpanMs)),gpuPassSumMs:frameDistribution(gpu.map(sample=>sample.gpuPassSumMs)),
    gpuPasses:Object.fromEntries(names.map(name=>[name,frameDistribution(gpu.map(sample=>sample.passes?.[name]))])),physicalPresentationRate:null};
}
try{
  browser=await chromium.launch({headless:true,args:launchArgs});report.browser=browser.version();
  for(const definition of cases){
    const spec={course:'redstone-gorge',scheduler:'raf',cap:0,motion:'static',...definition},row={spec,status:'STARTING'};report.cases.push(row);await save();
    const root=spec.original?baselineRoot:sourceRoot;
    server=spawn(process.execPath,[path.join(toolRoot,'tools/serve.mjs'),root],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe']});
    const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
    page=await browser.newPage({viewport,deviceScaleFactor:1});
    page.on('pageerror',error=>report.errors.push({case:spec.id,type:'pageerror',message:error.message}));page.on('console',message=>{if(message.type()==='error')report.errors.push({case:spec.id,type:'console',message:message.text()});});
    await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==origin){report.externalRequests.push(url.href);return route.abort();}if(url.pathname==='/renderer-performance.html')return route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0;overflow:hidden"></body>'});if(url.pathname==='/renderer-performance-page.mjs')return route.fulfill({contentType:'text/javascript',body:harnessSource});return route.continue();});
    await page.goto(origin+'/renderer-performance.html');
    try{
      row.initial=await page.evaluate(async spec=>{const{createSpecimen}=await import('/renderer-performance-page.mjs');window.specimen=await createSpecimen(spec);return{setupMs:specimen.setupMs,coldFrameMs:specimen.coldFrameMs,stats:specimen.initialization,profile:specimen.profile,trace:specimen.trace};},spec);
      const actual=row.initial.stats.activeBackend||'webgl';
      if(actual!==spec.backend){row.status='BLOCKED';row.reason=row.initial.stats.backendReason||'Requested backend inactive';}
      else{
        row.warmup=warmup?await page.evaluate(options=>specimen.sample(options),{acceptedFrames:warmup,maxMs,scheduler:spec.scheduler,cap:spec.cap,fixedClock}):null;
        if(row.warmup&&row.warmup.stopReason!=='complete'){row.status='INCOMPLETE';row.reason='Warmup '+row.warmup.stopReason;}
        else{
          row.status='MEASURING';await save();row.measurement=await page.evaluate(options=>specimen.sample(options),{acceptedFrames:frames,maxMs,scheduler:spec.scheduler,cap:spec.cap,fixedClock,startSeconds:row.warmup?(fixedClock?row.warmup.accepted/60:row.warmup.elapsedMs/1000):0});row.summary=summarize(row.measurement);
          row.simulationUnchanged=await page.evaluate(()=>specimen.simulationUnchanged());row.status=row.measurement.stopReason==='complete'&&row.simulationUnchanged?'MEASURED':'INCOMPLETE';
        }
      }
      await page.evaluate(()=>specimen.dispose());
    }catch(error){row.status='FAILED';row.error=String(error?.stack||error);}
    await page.close();page=null;server.kill();server=null;await save();
    console.log(JSON.stringify({case:spec.id,status:row.status,cpuP95:row.summary?.cpuSubmissionMs.p95,gpuEnvironmentP50:row.summary?.gpuEnvironmentAndPresentationMs.p50,accepted:row.summary?.acceptedSubmissions,elapsedMs:row.measurement?.elapsedMs}));
  }
  report.sourceAfter=await rendererEvidenceSource('tools/renderer-performance-campaign.mjs',{root:sourceRoot});report.sourceChanged=report.sourceAfter.runtimeDigest!==report.sourceBefore.runtimeDigest;
  report.status=report.sourceChanged?'MIXED_SOURCE':report.errors.length?'MEASURED_WITH_ERRORS':report.cases.every(row=>row.status==='MEASURED')?'MEASURED':'INCOMPLETE';
}catch(error){report.status='FAILED';report.error=String(error?.stack||error);process.exitCode=1;}
finally{report.finishedAt=new Date().toISOString();await save();await page?.close().catch(()=>{});await browser?.close();server?.kill();}
