import assert from 'node:assert/strict';
import {chromium,firefox} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';

const engine=process.env.WEBSURF_DEMONSTRATION_BROWSER||'chromium';
assert.ok(['chromium','firefox'].includes(engine));
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
  browser=await (engine==='firefox'?firefox:chromium).launch({headless:true,...(engine==='chromium'?{args:['--disable-gpu','--disable-webgl']}:{firefoxUserPrefs:{'webgl.disabled':true}})});
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/classic.html');
  const evidence=await page.evaluate(async()=>{
    const {demonstrationCatalog,buildCourseDemonstration}=await import('./course-demonstration.mjs');
    const {hashData}=await import('./replay.mjs');
    const rows=[],before=localStorage.getItem('websurf-runs-v2');
    for(const course of demonstrationCatalog())for(let routeIndex=0;routeIndex<course.routes.length;routeIndex++)for(const hz of [66,100]) {
      const result=await buildCourseDemonstration(course.id,{hz,routeIndex,numericRuntime:navigator.userAgent});
      rows.push({course:course.id,routeIndex,hz,ok:result.ok,verified:result.verification?.ok,reason:result.reason||'',guideAttempt:result.provenance?.guideAttempt,ticks:result.bundle?.replay.ticks,source:result.bundle?.context.source,status:result.bundle?.context.status,stages:result.provenance?.physicalStages,expectedStages:course.routes[routeIndex].stages,identity:result.bundle?.replay.identity.key,inputHash:result.bundle?hashData(result.bundle.replay.frames):null});
    }
    const cancellations=[];
    for(const phase of ['recording','verifying']){const abort=new AbortController();const result=await buildCourseDemonstration('loom',{signal:abort.signal,onProgress(progress){if(progress.phase===phase&&progress.tick>0)abort.abort();}});cancellations.push({phase,cancelled:result.cancelled,noBundle:result.bundle===null});}
    return {runtime:navigator.userAgent,rows,cancellations,PBUnchanged:before===localStorage.getItem('websurf-runs-v2')};
  });
  // Persist every result before enforcing the gate, including adverse rows.
  const report={...evidence,engine,version:browser.version(),at:new Date().toISOString(),scope:'Actual browser numeric simulation and exact input verification with WebGL disabled. Controller-generated examples are learning references, not human runs or PB submissions. No rendering, physical input or owner acceptance claim.',errors};
  const directory=process.env.WEBSURF_DEMONSTRATION_EVIDENCE||'docs/evidence/course-demonstrations';await mkdir(directory,{recursive:true});await writeFile(directory+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
  for(const row of evidence.rows.filter(row=>!row.ok||!row.verified))console.error('ADVERSE',JSON.stringify(row));
  assert.equal(evidence.rows.length,70);
  for(const row of evidence.rows){assert.equal(row.ok,true,row.course+' route '+row.routeIndex+' '+row.hz+': '+row.reason);assert.equal(row.verified,true);assert.deepEqual(row.stages,row.expectedStages);assert.equal(row.source,'Controller demonstration');assert.equal(row.status,'assisted');if(['open-valley-descent','amber-switchbacks','prismatic-longwater','celestial-escarpment'].includes(row.course))assert.ok(row.ticks/row.hz>=120);}
  assert.ok(evidence.cancellations.every(row=>row.cancelled&&row.noBundle));assert.equal(evidence.PBUnchanged,true);assert.deepEqual(errors,[]);
  console.log('Demonstrations PASS:',engine,report.rows.length,'verified route/rate examples; cancellation and unchanged PB storage.');
}finally{await browser?.close();server.kill();}
