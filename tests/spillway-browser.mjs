import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {spillwayCourse} from '../spillway-courses.mjs';

const port=4194,origin='http://127.0.0.1:'+port;
const options={side:1,faceFraction:.4,lookahead:600};
const paths=['spillway-courses.mjs','scene-compiler.mjs','scene-objects.mjs','simulation.mjs','physics.mjs','route-guidance.mjs','game.mjs','render-world.mjs','workshop.mjs','run-system.mjs','replay.mjs','tests/spillway-browser.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(paths.map(async path=>[path,createHash('sha256').update(await readFile(path)).digest('hex')])));
const before=await hashes(),results=[],errors=[],outsideHost=[];let browser;
await mkdir('artifacts/spillway',{recursive:true});
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('server exit '+code)));});
async function report(passed,error){
  const after=await hashes();
  await writeFile('artifacts/spillway-browser.json',JSON.stringify({version:1,passed,at:new Date().toISOString(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),qualificationCommit:process.env.QUALIFICATION_COMMIT||null,sourceHashes:before,sourceHashesAfter:after,mixedSourceSnapshot:paths.some(path=>before[path]!==after[path]),courseSHA256:createHash('sha256').update(JSON.stringify(spillwayCourse)).digest('hex'),scope:'Actual Chromium/WebGL application and Workshop, normal-schema development course, ordinary input/view guidance. Fast-forward specimens do not establish human feel, owner acceptance or owner-device performance. Riding CSS hides menus only for line screenshots.',options,errors,outsideHost,error:error?.message||null,results},null,2)+'\n');
}
try{
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();outsideHost.push(url.origin);return route.abort();});
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/classic.html');await page.evaluate(course=>{localStorage.setItem('websurf-workshop',JSON.stringify(course));localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,reducedMotion:true,effects:0,volume:0}));},spillwayCourse);
  for(const hz of [66,100]){
    await page.goto(origin+'/index.html?workshop=1&test=1&hz='+hz);await page.waitForFunction(()=>window.websurfTest&&websurfTest.renderState().calls>0);
    assert.equal(await page.locator('#course').inputValue(),'custom');
    if(hz===66){await page.click('#overview');await page.waitForTimeout(100);await page.screenshot({path:'artifacts/spillway/overview.png'});await page.click('#overview');}
    await page.evaluate(async({course,options})=>{const {createRoutePursuit}=await import('./route-guidance.mjs');window.spillwayPursuit=createRoutePursuit(course,course.design.routes[0].stages,options);window.spillwayMetrics={splits:[],contacts:{AIR:0,SURF:0,GROUND:0,WALL:0},peakSpeed:0,speedSum:0,ticks:0,samples:[]};},{course:spillwayCourse,options});
    const advance=async({stage=99,limit=hz*45}={})=>page.evaluate(async({stage,limit,hz})=>{
      let state=websurfTest.state();
      while(state.tick<limit&&!state.done&&!state.falls&&!state.invalid){
        const input={...spillwayPursuit.input(state),pitch:-.08};state=websurfTest.step(1,input,false);
        for(const event of state.events)if(event.type==='split')spillwayMetrics.splits.push(event.id);
        const speed=Math.hypot(state.velocity[0],state.velocity[2]);spillwayMetrics.contacts[state.contact]++;spillwayMetrics.peakSpeed=Math.max(spillwayMetrics.peakSpeed,speed);spillwayMetrics.speedSum+=speed;spillwayMetrics.ticks++;
        if(state.tick%Math.max(1,Math.floor(hz/8))===0)spillwayMetrics.samples.push({tick:state.tick,stage:spillwayPursuit.stage,contact:state.contact,speed,position:state.position});
        if(spillwayPursuit.stage>=stage&&state.contact==='SURF')break;
      }
      websurfTest.step(0,{},true);if(state.done)state=await websurfTest.whenVerified();return {state,metrics:spillwayMetrics,renderer:websurfTest.renderState()};
    },{stage,limit,hz});
    if(hz===66){for(const [stage,name] of [[1,'channel-entry'],[3,'channel-line']]){await advance({stage});await page.evaluate(()=>document.body.classList.add('riding'));await page.waitForTimeout(100);await page.screenshot({path:'artifacts/spillway/'+name+'.png'});await page.evaluate(()=>document.body.classList.remove('riding'));}}
    const outcome=await advance(),state=outcome.state;
    assert.equal(state.done,true,'Spillway finishes at '+hz+' Hz');assert.equal(state.falls,0);assert.equal(state.assisted,false);assert.equal(state.invalid,false);assert.equal(state.teleports,0);assert.equal(state.run.status,'finished');assert.deepEqual(outcome.metrics.splits,spillwayCourse.design.routes[0].stages.map(stage=>'stage:'+stage+':split'));
    if(hz===66)await page.screenshot({path:'artifacts/spillway/finish.png'});
    results.push({hz,ticks:state.tick,finished:state.done,falls:state.falls,invalid:state.invalid,simulationUnassisted:!state.assisted,runStatus:state.run.status,metrics:outcome.metrics,render:outcome.renderer});
    console.log('Spillway application PASS',hz,'Hz',state.tick+' ticks',JSON.stringify(outcome.metrics.contacts));
  }
  await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>window.workshopTest);assert.equal((await page.evaluate(()=>workshopTest.validate())).valid,true);
  await page.click('#frame');await page.selectOption('#cameraMode','Orbit');await page.waitForTimeout(100);await page.screenshot({path:'artifacts/spillway/workshop.png'});
  assert.deepEqual(errors,[]);assert.deepEqual(outsideHost,[]);await report(true);
}catch(error){await report(false,error);throw error;}finally{await browser?.close();server.kill();}
