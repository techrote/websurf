import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const port=4198,origin='http://127.0.0.1:'+port,directory=process.env.WEBSURF_EXAMPLE_EVIDENCE;
const files=['replay-example-panel.mjs','replay-theatre.mjs','replay-theatre.html','replay-theatre.css','replay-analysis.mjs','course-demonstration.mjs','route-guidance.mjs','simulation.mjs','physics.mjs','replay.mjs','run-system.mjs','render-world.mjs','connected-courses.mjs','experimental-courses.mjs','game.mjs','index.html','game.css'];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const before=await hashes(),server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
const errors=[],outsideHost=[],observations=[];let browser,page;
try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Example server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});server.once('exit',code=>{clearTimeout(timer);reject(Error('Example server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  await context.route('**/*',route=>{if(new URL(route.request().url()).hostname==='127.0.0.1')return route.continue();outsideHost.push(route.request().url());return route.abort();});
  page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/classic.html');
  const pbBefore=await page.evaluate(()=>{
    const value=JSON.stringify({version:2,records:[]},null,2);localStorage.setItem('websurf-runs-v2',value);
    localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,reducedMotion:true,pixelRatio:1,effects:0,volume:0}));return value;
  });
  const snapshot=()=>page.evaluate(()=>websurfTheatreTest.snapshot());
  const ready=()=>page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().example.phase==='ready',null,{timeout:30000});
  await page.goto(origin+'/replay-theatre.html?example=loom&hz=66&test=1');await ready();
  const loom=await snapshot();assert.equal(loom.verified,true);assert.equal(loom.identity.courseId,'loom');assert.equal(loom.identity.hz,66);assert.equal(loom.summary.finished,true);assert.equal(loom.summary.falls,0);
  assert.equal(loom.playing,false);assert.equal(loom.tick,0);assert.ok(loom.renderer.calls>0);assert.equal(loom.library.attempts,0);
  assert.match(await page.locator('#run-context').textContent(),/Controller demonstration.*assisted.*never submitted/);
  assert.equal(await page.locator('#view-source').textContent(),'CONTROLLER DEMONSTRATION');assert.equal(await page.locator('#examples').getAttribute('open'),'');
  assert.equal(await page.locator('#ride-example').getAttribute('href'),'index.html?course=loom&hz=66');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal((await snapshot()).tick,0,'generating a line never autoplays the spectator');
  await page.click('#play-replay');await page.waitForFunction(()=>websurfTheatreTest.snapshot().tick>10);await page.click('#play-replay');assert.equal((await snapshot()).playing,false);
  observations.push({id:'loom',hz:66,ticks:loom.summary.ticks,verified:loom.verified,initiallyPaused:true});

  await page.selectOption('#example-course','braid-junction');assert.equal(await page.locator('#example-route option').count(),2);
  await page.selectOption('#example-route','1');await page.selectOption('#example-hz','100');await page.click('#create-example');await ready();
  const braid=await snapshot();assert.equal(braid.identity.courseId,'braid-junction');assert.equal(braid.identity.hz,100);assert.equal(braid.example.routeIndex,1);assert.equal(braid.summary.finished,true);assert.equal(braid.playing,false);
  assert.match(await page.locator('#run-name').textContent(),/example line/);assert.equal(await page.locator('#compare-pb').isDisabled(),true);
  await page.locator('.descriptor summary').click();const downloadPromise=page.waitForEvent('download');await page.click('#export-bundle');
  const bundle=JSON.parse(await readFile(await (await downloadPromise).path(),'utf8'));
  assert.equal(bundle.context.source,'Controller demonstration');assert.equal(bundle.context.status,'assisted');assert.equal(bundle.context.competitiveEligibility,'not-established-by-playback');assert.equal(bundle.replay.identity.hz,100);assert.equal(bundle.replay.final.done,true);
  const intended=bundle.course.design.routes[1].stages.filter(stage=>bundle.course.stageProperties[stage].split).map(stage=>'stage:'+stage+':split');
  assert.deepEqual(bundle.replay.events.filter(event=>event.type==='split').map(event=>event.id),intended,'the selected alternate branch is preserved in the portable example');
  observations.push({id:'braid-junction',hz:100,routeIndex:1,ticks:bundle.replay.ticks,verified:braid.verified,splits:intended});
  const otherBranch=await page.evaluate(async()=>{const {buildCourseDemonstration}=await import('/course-demonstration.mjs');const result=await buildCourseDemonstration('braid-junction',{hz:100,routeIndex:0});if(!result.ok)throw Error(result.reason);return result.bundle;});
  await page.locator('#comparison-import').setInputFiles({name:'other-braid-route.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(otherBranch))});
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().reference&&document.body.dataset.replayStatus==='ready');
  assert.match(await page.locator('#comparison-status').textContent(),/Different observed gate or portal sequences/);
  assert.deepEqual(await page.locator('#route .stage-route').allTextContents(),['1','3','4','5']);
  const comparisonDownload=page.waitForEvent('download');await page.click('#export-analysis');const comparisonJSON=JSON.parse(await readFile(await (await comparisonDownload).path(),'utf8'));
  assert.equal(comparisonJSON.comparison.routeRelation,'different');assert.equal(comparisonJSON.comparison.samePortalRoute,true);assert.equal(comparisonJSON.comparison.sameGateRoute,false);assert.notDeepEqual(comparisonJSON.comparison.gateRouteA,comparisonJSON.comparison.gateRouteB);
  await page.selectOption('#camera-mode','overview');
  if(directory){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/example-desktop.png',fullPage:true});}
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'expanded example controls fit a compact viewport');
  if(directory)await page.screenshot({path:directory+'/example-compact.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});
  const retained=(await snapshot()).identity.key;
  await page.evaluate(()=>{
    const course=document.querySelector('#example-course');course.value='counterweight';course.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#create-example').click();document.querySelector('#cancel-example').click();
  });
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().example.phase==='cancelled');
  assert.equal((await snapshot()).identity.key,retained);assert.equal((await snapshot()).example.busy,false);assert.equal((await snapshot()).verified,true);
  assert.match(await page.locator('#example-status').textContent(),/cancelled/);
  await page.goto(origin+'/replay-theatre.html?example=braid-junction&route=1&hz=100&test=1');await ready();
  assert.equal((await snapshot()).identity.key,retained,'the route/rate deep link resolves the same strict replay identity');assert.equal((await snapshot()).example.routeIndex,1);
  for(const query of ['example=missing-course&hz=66','example=loom&route=99&hz=100','example=loom&hz=50']){
    await page.goto(origin+'/replay-theatre.html?'+query+'&test=1');await page.waitForFunction(()=>window.websurfTheatreTest);
    const invalid=await snapshot();assert.equal(invalid.example.phase,'error');assert.equal(invalid.verified,false);assert.equal(invalid.renderer,null);assert.equal(invalid.library.attempts,0);
    assert.match(await page.locator('#example-status').textContent(),/does not select an available/);
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pbBefore,'generation, playback, cancellation and export never write the PB store');
  await page.goto(origin+'/index.html?course=loom&hz=66&test=1');await page.waitForFunction(()=>window.websurfTest);
  assert.equal(await page.locator('#watch-example').isVisible(),true);assert.match(await page.locator('#watch-example').getAttribute('href'),/example=loom&hz=66/);
  await page.selectOption('#rate','100');assert.match(await page.locator('#watch-example').getAttribute('href'),/example=loom&hz=100/);
  const gameAttempt=await page.evaluate(()=>{websurfTest.step(20,{strafe:1,yaw:0,pitch:0});const state=websurfTest.state();return {ticks:state.tick,identity:state.identity};});
  await page.click('#watch-example');await page.waitForURL(/replay-theatre\.html\?example=loom&hz=100/);
  await page.waitForFunction(()=>document.body.dataset.replayStatus==='ready'&&document.querySelector('#run-context').textContent.includes('Controller demonstration'));
  const savedAttempt=await page.evaluate(async identity=>{const {openAttemptLibrary}=await import('/attempt-library.mjs'),library=await openAttemptLibrary();try{const entries=await library.list(),entry=entries.find(row=>row.identity.key===identity.key);return entry?await library.get(entry.id):null;}finally{library.close();}},gameAttempt.identity);
  assert.ok(savedAttempt?.bundle,'Watch example awaits the durable attempt capture before navigation');assert.equal(savedAttempt.ticks,gameAttempt.ticks);assert.equal(savedAttempt.bundle.replay.ticks,gameAttempt.ticks);assert.equal(savedAttempt.bundle.course.id,'loom');
  assert.equal(await page.locator('#example-hz').inputValue(),'100');assert.equal(await page.locator('#play-replay').textContent(),'Play','game handoff does not autoplay the example');
  await page.evaluate(async()=>{const {getCourse}=await import('/courses.mjs'),custom=getCourse('loom');custom.name='Workshop impostor';localStorage.setItem('websurf-workshop',JSON.stringify(custom));});
  await page.goto(origin+'/index.html?workshop=1&test=1');await page.waitForFunction(()=>window.websurfTest);assert.equal(await page.locator('#course').inputValue(),'custom');assert.equal(await page.locator('#watch-example').isHidden(),true,'an imported course cannot request a curated example by copying its ID');
  await page.goto(origin+'/index.html?course=training-ridge&test=1');await page.waitForFunction(()=>window.websurfTest);assert.equal(await page.locator('#watch-example').isHidden(),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pbBefore,'the unfinished game handoff also leaves competitive records unchanged');
  assert.deepEqual(errors,[]);assert.deepEqual(outsideHost,[]);
  const after=await hashes(),mixed=JSON.stringify(before)!==JSON.stringify(after);
  const evidence={status:mixed?'MIXED_SOURCE':'PASS',browser:browser.version(),scope:'Actual local game/theatre UI, ordinary-input controller generation and strict replay verification in hosted Chromium/SwiftShader. No human-completion, subjective movement, physical mouse or owner-device performance claim.',sourceSHA256:before,sourceSHA256After:after,observations,gameHandoff:{capturedTicks:savedAttempt.ticks,status:savedAttempt.status},checks:{queryAndControls:true,alternateRoute:true,bothTickRates:true,observedGateComparison:true,observedStagePath:true,comparisonExport:true,initiallyPaused:true,explicitPlayback:true,cancellationPreservesPrevious:true,portableProvenance:true,noPBWrites:true,theatreDoesNotSaveAttempts:true,invalidQueryRejected:true,gameLinkEligibility:true,gameRateLink:true,gameAttemptRetained:true,compactOverflow:false,localOnly:true},errors,outsideHost};
  if(directory)await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify({status:evidence.status,observations,checks:evidence.checks,errors},null,2));
  assert.equal(mixed,false,'qualification source remained stable');
  console.log('Replay example Chromium/WebGL qualification PASS');
}catch(error){if(directory){await mkdir(directory,{recursive:true});await writeFile(directory+'/incomplete.json',JSON.stringify({status:'INCOMPLETE',reason:error.message,sourceSHA256:before,errors},null,2)+'\n');}throw error;}
finally{await browser?.close();server.kill();}
