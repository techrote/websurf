import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const directory=process.env.WEBSURF_GRAND_THEATRE_EVIDENCE||'artifacts/grand-portfolio-theatre';
await mkdir(directory,{recursive:true});
const report={source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),scope:'Actual Chromium UI and exact browser replay verification. Controller example never submitted as a human PB.',status:'RUNNING',rows:[],errors:[],outside:[]};
const save=()=>writeFile(directory+'/qualification.json',JSON.stringify(report,null,2)+'\n');
const server=spawn(process.execPath,['tools/serve.mjs',...(process.env.WEBSURF_STATIC_ROOT?[process.env.WEBSURF_STATIC_ROOT]:[])],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser,page;
try{
 const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1200,height:800},acceptDownloads:true});
 await context.route('**/*',route=>{if(new URL(route.request().url()).hostname==='127.0.0.1')return route.continue();report.outside.push(route.request().url());return route.abort();});
 page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text());});
 await page.goto(origin+'/classic.html');
 const pb=await page.evaluate(()=>{const text=JSON.stringify({version:2,records:[]});localStorage.setItem('websurf-runs-v2',text);localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,reducedMotion:true,effects:0,volume:0}));return text;});
 const catalogue=[['amber-switchbacks',52],['prismatic-longwater',64],['celestial-escarpment',46]];
 for(const [id,stages] of catalogue)for(const hz of [66,100]){
  await page.goto(origin+'/replay-theatre.html?example='+id+'&hz='+hz+'&test=1');
  await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().example.phase==='ready',null,{timeout:120000});
  const state=await page.evaluate(()=>websurfTheatreTest.snapshot());
  assert.ok(state.verified);assert.equal(state.identity.courseId,id);assert.equal(state.identity.hz,hz);assert.equal(state.summary.finished,true);assert.equal(state.summary.falls,0);assert.ok(state.summary.ticks/hz>=120);assert.equal(state.playing,false);
  assert.equal(await page.locator('#compare-pb').isDisabled(),true);
  assert.equal(await page.locator('#ride-example').getAttribute('href'),'index.html?course='+id+'&hz='+hz);
  for(const fraction of [.25,.5,.9,1]){
   const tick=Math.round(state.summary.ticks*fraction);
   await page.locator('#scrub').evaluate((input,t)=>{input.value=t;input.dispatchEvent(new Event('input',{bubbles:true}));},tick);
   await page.waitForFunction(t=>websurfTheatreTest.snapshot().tick===t,tick);
   const at=await page.evaluate(()=>websurfTheatreTest.snapshot());assert.equal(at.playing,false);assert.ok(at.state.position.every(Number.isFinite));assert.ok(at.renderer.calls>0);
  }
  await page.selectOption('#camera-mode','overview');
  await page.screenshot({path:directory+'/'+id+'-overview-'+hz+'.png'});
  await page.locator('.descriptor summary').click();
  const pending=page.waitForEvent('download');await page.click('#export-bundle');const bundle=JSON.parse(await readFile(await (await pending).path(),'utf8'));
  assert.equal(bundle.context.status,'assisted');assert.equal(bundle.context.source,'Controller demonstration');assert.equal(bundle.course.stages.length,stages);
  assert.equal(bundle.replay.final.done,true);assert.equal(bundle.replay.final.teleports,0);
  assert.deepEqual(bundle.replay.events.filter(e=>e.type==='split').map(e=>e.id),Array.from({length:stages},(_,i)=>'stage:'+i+':split'));
  await writeFile(directory+'/verified-'+id+'-'+hz+'.json',JSON.stringify(bundle)+'\n');
  report.rows.push({id,hz,ticks:bundle.replay.ticks,seconds:bundle.replay.ticks/hz,bytes:JSON.stringify(bundle).length,verified:state.verified,splits:stages,renderer:state.renderer.activeBackend});
  await save();
 }
 assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pb);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.outside,[]);
 report.status='PASS';console.log('Grand portfolio native theatre PASS',JSON.stringify(report.rows));
}catch(error){report.status='FAIL';report.failure=String(error.stack||error);if(page)await page.screenshot({path:directory+'/failure.png'}).catch(()=>{});process.exitCode=1;}
finally{await save();await browser?.close();server.kill();}
