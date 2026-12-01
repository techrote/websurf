import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {connectedCourses} from '../connected-courses.mjs';
import {experimentalCourses} from '../experimental-courses.mjs';
import {expeditionCourses} from '../expedition-courses.mjs';

const available=[...connectedCourses,...experimentalCourses,...expeditionCourses],selection=process.env.WEBSURF_CONNECTED_COURSES?.split(',').filter(Boolean),documents=selection?available.filter(document=>selection.includes(document.id)):available,port=4187,origin='http://127.0.0.1:'+port;
if(selection)assert.equal(documents.length,new Set(selection).size,'every requested course must exist');
const evidencePath=selection?'artifacts/selected-connected-courses-browser.json':'artifacts/connected-courses-browser.json';
const sourceFiles=['connected-courses.mjs','experimental-courses.mjs','expedition-courses.mjs','course-construction.mjs','scene-objects.mjs','scene-compiler.mjs','map-schema.mjs','physics.mjs','simulation.mjs','game.mjs','render-world.mjs','world-atmosphere.mjs','workshop.mjs','workshop-handles.mjs','route-guidance.mjs','tools/route-pursuit.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async path=>[path,createHash('sha256').update(await readFile(path)).digest('hex')])));
const before=await hashes(),errors=[],outsideHost=[],results=[];
await mkdir('artifacts/connected-courses',{recursive:true});
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('server exit '+code)));});
let browser;
async function report(passed,error) {
  const after=await hashes(),changed=sourceFiles.filter(file=>before[file]!==after[file]);
  await writeFile(evidencePath,JSON.stringify({version:1,passed,at:new Date().toISOString(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),qualificationCommit:process.env.QUALIFICATION_COMMIT||null,scope:'Actual Chromium game and Workshop, custom normal-schema documents, ordinary input/view controller at both tick rates. Fast-forward qualification is not owner input, subjective feel, latency or device performance. First-person scene screenshots use the normal riding CSS to hide navigation while simulation stays under the explicit test input driver.',sourceHashes:before,sourceHashesAfter:after,mixedSourceSnapshot:changed.length>0,changedDuringGate:changed,errors,outsideHost,error:error?.message||null,results},null,2)+'\n');
}
try {
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();outsideHost.push(url.origin);return route.abort();});
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/classic.html');
  await page.evaluate(()=>localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,reducedMotion:true,effects:0,volume:0})));
  for(const document of documents) {
    await page.evaluate(document=>localStorage.setItem('websurf-workshop',JSON.stringify(document)),document);
    const routes=document.design.routes;
    for(const hz of [66,100])for(const [routeIndex,route] of routes.entries()) {
      await page.goto(origin+'/index.html?workshop=1&test=1&hz='+hz);await page.waitForFunction(()=>window.websurfTest&&websurfTest.renderState().calls>0);
      assert.equal(await page.locator('#course').inputValue(),'custom');
      const options=document.id==='meridian'?{lookahead:600,faceFraction:.1}:document.id==='spiral-atrium'?{lookahead:800,faceFraction:.25}:document.id==='braid-junction'?(routeIndex===0?{lookahead:800,faceFraction:.1,side:1}:{lookahead:600,faceFraction:.5,side:-1}):document.id==='springwell'?{lookahead:600,faceFraction:.25}:{lookahead:300,faceFraction:.25};
      if(hz===66&&routeIndex===0){await page.click('#overview');await page.waitForTimeout(150);await page.screenshot({path:'artifacts/connected-courses/'+document.id+'-overview.png'});await page.click('#overview');}
      await page.evaluate(async({document,route,options})=>{const {createRoutePursuit}=await import('./tools/route-pursuit.mjs');window.connectedPursuit=createRoutePursuit(document,route,options);window.connectedCourseId=document.id;window.connectedSplits=[];window.connectedBounces=[];}, {document,route:route.stages,options});
      const stopAt=document.id==='meridian'?550:document.id==='spiral-atrium'?280:document.id==='counterweight'?240:document.id==='springwell'?260:220;
      const advance=async limit=>page.evaluate(async limit=>{
        let state=websurfTest.state();
        while(state.tick<limit&&!state.done&&!state.falls&&!state.invalid){
          const input=connectedPursuit.input(state);if(connectedCourseId==='springwell')input.pitch=state.tick<240?-.12:.08;
          state=websurfTest.step(1,input,false);
          for(const event of state.events){if(event.type==='split')connectedSplits.push(event.id);if(event.type==='bounce')connectedBounces.push(event.id);}
        }
        websurfTest.step(0,{},true);if(state.done)state=await websurfTest.whenVerified();return {state,splits:connectedSplits,bounces:connectedBounces,renderer:websurfTest.renderState()};
      },limit);
      if(hz===66&&routeIndex===0){await advance(stopAt);await page.evaluate(()=>document.body.classList.add('riding'));await page.waitForTimeout(100);await page.screenshot({path:'artifacts/connected-courses/'+document.id+'-line.png'});await page.evaluate(()=>document.body.classList.remove('riding'));}
      const outcome=await advance(hz*40),state=outcome.state;
      assert.equal(state.done,true,document.id+' '+hz+' '+route.name+' finishes in the application');assert.equal(state.falls,0);assert.equal(state.assisted,false);assert.equal(state.invalid,false);assert.equal(state.teleports,0);
      assert.deepEqual(outcome.splits,route.stages.filter(stage=>document.stageProperties[stage].split).map(stage=>'stage:'+stage+':split'));
      assert.equal(state.run.status,document.mode==='lab'?'assisted':'finished','LAB remains outside clean personal bests');
      assert.ok(outcome.renderer.calls>0&&outcome.renderer.triangles>0);
      if(document.id==='springwell')assert.deepEqual(outcome.bounces,['object:springwell-bounce']);
      results.push({id:document.id,hz,route:route.stages,routeName:route.name,settings:options,ticks:state.tick,simulationUnassisted:!state.assisted,runStatus:state.run.status,splits:outcome.splits,bounces:outcome.bounces,render:outcome.renderer});
      console.log('Application PASS',document.id,hz,route.name,state.tick+' ticks');
    }
    await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>window.workshopTest);
    const check=await page.evaluate(()=>workshopTest.validate());assert.equal(check.valid,true,document.id+' editable Workshop document');
    await page.selectOption('#cameraMode','Orbit');await page.selectOption('#tool','orbit');await page.click('#frame');await page.waitForTimeout(120);
    await page.screenshot({path:'artifacts/connected-courses/'+document.id+'-workshop.png'});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(outsideHost,[]);await report(true);console.log('Connected course browser PASS: '+documents.length+' editable worlds, all selected routes at both tick rates, real rendering, LAB validity boundary and local-only loading.');
}catch(error){await report(false,error);throw error;}finally{await browser?.close();server.kill();}
