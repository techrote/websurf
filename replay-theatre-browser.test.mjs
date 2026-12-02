import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const port=4195,server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,page;
const directory=process.env.WEBSURF_THEATRE_EVIDENCE;
try{
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Theatre server did not start')),10000);server.stdout.once('data',()=>{clearTimeout(timeout);resolve();});server.once('exit',code=>{clearTimeout(timeout);reject(Error('Theatre server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto('http://127.0.0.1:'+port+'/replay-theatre.html?test=1');await page.waitForFunction(()=>Boolean(window.websurfTheatreTest));
  assert.equal(await page.locator('#empty-view').isVisible(),true);assert.equal(await page.locator('#play-replay').isDisabled(),true);
  const fixtures=await page.evaluate(async()=>{
    const {compileCourse}=await import('/courses.mjs'),{createSimulation,PHYSICS_VERSION}=await import('/simulation.mjs'),{makeRunIdentity,createRunTracker,RunStore,RUN_STORAGE_KEY}=await import('/run-system.mjs'),{makeReplayBundle,stageTheatreReplay}=await import('/replay-session.mjs'),{openAttemptLibrary,captureAttempt}=await import('/attempt-library.mjs'),{ReplayRecorder}=await import('/replay.mjs');
    const course={version:2,id:'theatre-qa-line',name:'Theatre qualification line',theme:1,mode:'standard',launch:650,stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false,split:'First face',finishDepth:120}],objects:[]},compiled=compileCourse(course);
    const make=hz=>{const options={hz,launch:compiled.launch,gravity:800,killY:compiled.killY},identity=makeRunIdentity({course,courseId:course.id,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime:navigator.userAgent}}),factory=()=>createSimulation(compiled,{...options,trace:true}),sim=factory(),store=new RunStore(),run=createRunTracker({identity,store,simulationFactory:factory}),contactTicks=[];run.reset(sim.state);
      while(!sim.state.done&&sim.state.tick<150){const input={forward:0,strafe:0,jump:false,yaw:sim.state.yaw,pitch:0};sim.step(input);run.update(input,sim.state);if(sim.state.trace.contacts.length)contactTicks.push(sim.state.tick);}if(!run.result?.clean)throw Error('Authored theatre fixture did not yield a clean finish');const contactTick=contactTicks.find(tick=>tick<sim.state.tick);if(!contactTick)throw Error('Theatre fixture needs an observed pre-finish contact');return {bundle:makeReplayBundle({replay:run.replay,course,context:{label:'Theatre qualification recording'}}),record:run.result,contactTick};};
    const a=make(66),other=make(100);stageTheatreReplay(a.bundle);
    const incompatible=structuredClone(other.bundle);incompatible.replay.identity=makeRunIdentity({course,physicsVersion:'unsupported-theatre-test-version',hz:100,settings:{fixture:true}});
    const attempts=await openAttemptLibrary(),saved=await attempts.put(captureAttempt({course,replay:a.bundle.replay,run:{status:'assisted',assists:1,assistReasons:['Pause outside the input stream'],maxSpeed:a.record.maxSpeed},label:'Latest transfer / assisted'}));
    const partialSim=createSimulation(compiled,{hz:66,launch:compiled.launch,gravity:800,killY:compiled.killY}),partialRecorder=new ReplayRecorder(a.bundle.replay.identity,{initialState:partialSim.state});
    for(let i=0;i<10;i++){const input={strafe:0,yaw:partialSim.state.yaw,pitch:0};partialSim.step(input);partialRecorder.record(input,partialSim.state);}
    const partial=await attempts.put(captureAttempt({course,replay:partialRecorder.finish(partialSim.state),run:{status:'running',maxSpeed:1000},label:'Unfinished transfer'}));attempts.close();
    localStorage.removeItem('websurf-workshop');
    return {bundle:a.bundle,other:other.bundle,incompatible,contactTick:a.contactTick,key:a.bundle.replay.identity.key,attemptId:saved.id,partialId:partial.id,store:localStorage.getItem(RUN_STORAGE_KEY)};
  });
  await page.reload();await page.click('#refresh-library');await page.selectOption('#library',fixtures.key);await page.click('#open-local');
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().status==='ready');
  let state=await page.evaluate(()=>websurfTheatreTest.snapshot());assert.ok(state.verified);assert.equal(state.tick,0);assert.ok(state.renderer.calls>0);assert.equal(state.summary.finished,true);
  assert.match(await page.locator('#run-context').textContent(),/Stored local PB/);assert.equal(await page.locator('#camera-help').isVisible(),true);
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().library.attempts===2);
  await page.selectOption('#library','attempt:'+fixtures.partialId);await page.click('#open-local');await page.waitForFunction(id=>websurfTheatreTest.snapshot().attemptId===id&&websurfTheatreTest.snapshot().status==='ready',fixtures.partialId);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).summary.finished,false);assert.match(await page.locator('#run-context').textContent(),/unfinished attempt/);
  await page.selectOption('#library','attempt:'+fixtures.attemptId);await page.click('#open-local');
  await page.waitForFunction(id=>websurfTheatreTest.snapshot().attemptId===id&&websurfTheatreTest.snapshot().status==='ready',fixtures.attemptId);
  assert.match(await page.locator('#run-context').textContent(),/source marked this attempt assisted/);assert.doesNotMatch(await page.locator('#run-context').textContent(),/Stored local PB/);
  assert.equal(await page.locator('#compare-pb').isEnabled(),true);await page.click('#compare-pb');await page.waitForFunction(()=>websurfTheatreTest.snapshot().reference);
  const attemptDownload=page.waitForEvent('download');await page.click('#export-attempt');const exportedAttempt=JSON.parse(await readFile(await (await attemptDownload).path(),'utf8'));assert.equal(exportedAttempt.context.status,'assisted');assert.equal(exportedAttempt.context.competitiveEligibility,'not-established-by-playback');
  if(directory){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/theatre-attempts.png',fullPage:true});}
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'attempt controls fit the compact layout');await page.setViewportSize({width:1440,height:1000});
  await page.goto('http://127.0.0.1:'+port+'/replay-theatre.html?attempt='+fixtures.attemptId+'&test=1');await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified);assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).attemptId,fixtures.attemptId);
  await page.goto('http://127.0.0.1:'+port+'/replay-theatre.html?pb='+fixtures.key+'&test=1');await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified);assert.match(await page.locator('#run-context').textContent(),/Stored local PB/);
  await page.goto('about:blank');await page.goBack();await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified&&websurfTheatreTest.snapshot().library.status.mode==='indexeddb');
  await page.selectOption('#camera-mode','first');await page.waitForFunction(()=>{const s=websurfTheatreTest.snapshot();return s.renderer.camera.every((n,i)=>n===s.state.position[i]);});
  await page.selectOption('#playback-rate','0.25');await page.click('#play-replay');await page.waitForFunction(()=>websurfTheatreTest.snapshot().tick>=2);await page.click('#play-replay');
  const paused=await page.evaluate(()=>websurfTheatreTest.snapshot().tick);assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).playing,false);
  await page.locator('#scrub').evaluate(input=>{input.value=12;input.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).tick,12);await page.click('#step-next');assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).tick,13);await page.click('#step-back');assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).tick,12);
  for(const mode of ['chase','orbit','free','overview']){await page.selectOption('#camera-mode',mode);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const s=await page.evaluate(()=>websurfTheatreTest.snapshot());assert.equal(s.cameraMode,mode);assert.ok(s.renderer.camera.every(Number.isFinite));assert.notDeepEqual(s.renderer.camera,s.state.position);}
  await page.selectOption('#camera-mode','free');await page.locator('#viewport').focus();const cameraBefore=(await page.evaluate(()=>websurfTheatreTest.snapshot())).renderer.camera;
  await page.keyboard.down('d');await page.waitForFunction(position=>{const s=websurfTheatreTest.snapshot();return s.renderer.camera.some((v,i)=>Math.abs(v-position[i])>5);},cameraBefore);await page.keyboard.up('d');
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).tick,12,'free camera cannot advance the replay or game simulation');
  const upload=bundle=>({name:'qualification-replay.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))});
  const importRecording=async(bundle,asReference=false)=>{
    const before=await page.evaluate(()=>websurfTheatreTest.snapshot().loadGeneration);
    await page.locator(asReference?'#comparison-import':'#replay-import').setInputFiles(upload(bundle));
    await page.waitForFunction(previous=>{const state=websurfTheatreTest.snapshot();return state.loadGeneration>previous&&state.settledLoadGeneration===state.loadGeneration;},before);
    return page.evaluate(()=>websurfTheatreTest.snapshot());
  };
  await importRecording(fixtures.bundle,true);assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).reference,true);
  assert.match(await page.locator('#comparison-status').textContent(),/Same observed gate and portal sequence/);
  await importRecording(fixtures.other,true);assert.match(await page.locator('#notice').textContent(),/same course, physics, tick rate/);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).reference,true,'rejected reference leaves the verified comparison intact');
  assert.deepEqual(JSON.parse(await page.locator('#identity').textContent()),fixtures.bundle.replay.identity,'rejected reference cannot replace the visible verified identity');
  await importRecording(fixtures.incompatible);assert.match(await page.locator('#notice').textContent(),/unsupported-theatre-test-version/);
  const retained=await page.evaluate(()=>websurfTheatreTest.snapshot());assert.equal(retained.identity.key,fixtures.key);assert.equal(retained.tick,12);assert.equal(retained.reference,true);assert.equal(retained.playing,false);
  assert.deepEqual(JSON.parse(await page.locator('#identity').textContent()),fixtures.bundle.replay.identity,'rejected primary import retains the playback identity in the descriptor panel');
  await importRecording(fixtures.bundle);assert.equal(await page.locator('#notice').getAttribute('class'),'success');
  const restored=await page.evaluate(()=>websurfTheatreTest.snapshot());assert.equal(restored.identity.key,fixtures.key);assert.equal(restored.tick,0);assert.equal(restored.reference,false);
  assert.deepEqual(JSON.parse(await page.locator('#identity').textContent()),fixtures.bundle.replay.identity,'a subsequent valid import restores normal verified state');
  const damaged=structuredClone(fixtures.bundle);damaged.replay.samples[1][1]+=10;
  await importRecording(damaged);assert.match(await page.locator('#notice').textContent(),/differs/);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).verified,true,'rejected import preserves the previous verified recording');
  // Controlled local File.text delays expose request-order races without
  // bypassing parsing, simulation, verification or the actual import controls.
  await page.evaluate(()=>{
    const original=File.prototype.text;window.heldTheatreReads=new Map();
    File.prototype.text=function(){
      if(!this.name.startsWith('held-theatre-'))return original.call(this);
      const file=this;return new Promise((resolve,reject)=>window.heldTheatreReads.set(file.name,async failure=>{
        if(failure)reject(Error('Controlled older file read failed'));else resolve(await original.call(file));
        await Promise.resolve();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      }));
    };
    window.restoreTheatreFileRead=()=>{File.prototype.text=original;delete window.heldTheatreReads;};
  });
  const importObservation=()=>page.evaluate(()=>{const state=websurfTheatreTest.snapshot();return {
    status:state.status,identity:state.identity,tick:state.tick,reference:state.reference,
    generation:state.loadGeneration,settled:state.settledLoadGeneration,
    descriptor:document.getElementById('identity').textContent,notice:document.getElementById('notice').textContent};});
  const replacementCases=[
    {name:'held-theatre-valid.json',old:fixtures.bundle,next:fixtures.other},
    {name:'held-theatre-invalid.json',old:fixtures.incompatible,next:fixtures.bundle},
    {name:'held-theatre-failed-read.json',old:fixtures.other,next:fixtures.bundle,failure:true},
  ];
  for(const specimen of replacementCases){
    await page.locator('#replay-import').setInputFiles({...upload(specimen.old),name:specimen.name});
    assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).status,'reading');
    const newer=await importRecording(specimen.next);assert.equal(newer.identity.key,specimen.next.replay.identity.key);assert.equal(newer.status,'ready');
    const retained=await importObservation();
    await page.evaluate(({name,failure})=>window.heldTheatreReads.get(name)(failure),{name:specimen.name,failure:Boolean(specimen.failure)});
    assert.deepEqual(await importObservation(),retained,'a slower earlier read cannot replace a newer verified selection or its notice');
  }
  const heldCancel='held-theatre-cancel.json';
  await page.locator('#replay-import').setInputFiles({...upload(fixtures.other),name:heldCancel});
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).status,'reading');
  await page.click('#cancel-verify');const cancelledRead=await importObservation();
  assert.equal(cancelledRead.status,'ready');assert.equal(cancelledRead.identity.key,fixtures.key);assert.match(cancelledRead.notice,/cancelled/);
  assert.equal(cancelledRead.generation,cancelledRead.settled);
  await page.evaluate(name=>window.heldTheatreReads.get(name)(),heldCancel);
  assert.deepEqual(await importObservation(),cancelledRead,'cancelling a pending file read cannot start verification when the read later completes');
  await page.evaluate(()=>window.restoreTheatreFileRead());
  const sameFileBefore=(await page.evaluate(()=>websurfTheatreTest.snapshot())).loadGeneration;
  const sameFile=await importRecording(fixtures.bundle);
  assert.ok(sameFile.loadGeneration>sameFileBefore);assert.equal(sameFile.settledLoadGeneration,sameFile.loadGeneration);
  assert.equal(sameFile.identity.key,fixtures.key);assert.equal(sameFile.status,'ready');
  await page.locator('.descriptor summary').click();
  const exported=page.waitForEvent('download');await page.click('#export-bundle');const file=await exported;const parsed=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(parsed.format,'websurf-replay-bundle');assert.equal(parsed.replay.identity.key,fixtures.key);assert.equal(parsed.context.competitiveEligibility,'not-established-by-playback');
  const csvPromise=page.waitForEvent('download');await page.click('#export-csv');const csv=await csvPromise;assert.match(await readFile(await csv.path(),'utf8'),/horizontal_speed/);
  await page.locator('#scrub').evaluate((input,tick)=>{input.value=tick;input.dispatchEvent(new Event('input',{bubbles:true}));},fixtures.contactTick);
  await page.locator('#contact-panel summary').click();await page.click('#contact-panel [data-ui="inspect"]');
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().contactInspection.status==='ready');
  const contactSnapshot=(await page.evaluate(()=>websurfTheatreTest.snapshot())).contactInspection;
  assert.ok(contactSnapshot.rows>0&&contactSnapshot.rows<=65);assert.ok(contactSnapshot.contacts>0,'the selected pre-finish contact is observed from the exact solver');
  assert.match(await page.locator('#contact-panel .contact-card').first().textContent(),/Relative tangent speed/);
  await page.check('#contact-panel [data-ui="overlay"]');await page.waitForFunction(()=>websurfTheatreTest.snapshot().renderer.inspection.visible);
  const overlay=(await page.evaluate(()=>websurfTheatreTest.snapshot())).renderer.inspection;assert.ok(overlay.lines<=192);assert.ok(overlay.contacts<=12);assert.ok(overlay.segments<=32);
  const contactJSONPromise=page.waitForEvent('download');await page.click('#contact-panel [data-ui="export"]');const contactJSON=JSON.parse(await readFile(await (await contactJSONPromise).path(),'utf8'));
  assert.equal(contactJSON.format,'websurf-replay-contacts');assert.equal(contactJSON.inspection.identity.key,fixtures.key);assert.ok(contactJSON.inspection.totals.contacts>0);
  const contactCSVPromise=page.waitForEvent('download');await page.click('#contact-panel [data-ui="csv"]');assert.match(await readFile(await (await contactCSVPromise).path(),'utf8'),/relative_normal_in/);
  if(directory){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/theatre-contacts.png',fullPage:true});}
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'open contact inspector has no compact overflow');
  if(directory)await page.screenshot({path:directory+'/theatre-contacts-compact.png',fullPage:true});await page.setViewportSize({width:1440,height:1000});
  await page.locator('#scrub').evaluate(input=>{input.value=0;input.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.match(await page.locator('#contact-panel [data-ui="row-title"]').textContent(),/outside this window/);
  await page.waitForFunction(()=>!websurfTheatreTest.snapshot().renderer.inspection.visible);
  const longBundle=await page.evaluate(async()=>{
    const {getCourse,compileCourse}=await import('/courses.mjs'),{createSimulation,PHYSICS_VERSION}=await import('/simulation.mjs'),{makeRunIdentity}=await import('/run-system.mjs'),{ReplayRecorder}=await import('/replay.mjs'),{makeReplayBundle}=await import('/replay-session.mjs');
    const course=getCourse('helix'),compiled=compileCourse(course),options={hz:66,launch:compiled.launch,gravity:800,killY:compiled.killY},identity=makeRunIdentity({course,courseId:course.id,physicsVersion:PHYSICS_VERSION,hz:66,settings:{...options,numericRuntime:navigator.userAgent}}),sim=createSimulation(compiled,options),recorder=new ReplayRecorder(identity,{initialState:sim.state});
    for(let i=0;i<1000&&!sim.state.done;i++){const input={strafe:1,yaw:sim.state.yaw,pitch:0};sim.step(input);recorder.record(input,sim.state);}return makeReplayBundle({replay:recorder.finish(sim.state),course,context:{status:'assisted',label:'Cancellable contact specimen'}});
  });
  assert.ok(longBundle.replay.ticks>400,'the cancellation specimen spans more than one verification slice');
  const longLoaded=await importRecording(longBundle);assert.equal(longLoaded.status,'ready');assert.equal(longLoaded.identity.key,longBundle.replay.identity.key);assert.equal(longLoaded.summary.ticks,longBundle.replay.ticks);
  await page.evaluate(()=>{document.querySelector('#contact-panel [data-ui="inspect"]').click();document.querySelector('#contact-panel [data-ui="cancel"]').click();});
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().contactInspection.status==='cancelled');
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).contactInspection.rows,0,'cancelled inspection discards all partial rows');
  const lifecycle=[];
  for(let i=0;i<3;i++){const loaded=await importRecording(fixtures.bundle);assert.equal(loaded.status,'ready');assert.equal(loaded.identity.key,fixtures.key);await page.evaluate(()=>new Promise(requestAnimationFrame));lifecycle.push((await page.evaluate(()=>websurfTheatreTest.snapshot())).renderer);}
  assert.equal(lifecycle[1].geometries,lifecycle[2].geometries);assert.equal(lifecycle[1].textures,lifecycle[2].textures);
  await page.goto('http://127.0.0.1:'+port+'/replay-theatre.html?session=1&test=1');await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).identity.key,fixtures.key,'same-tab game handoff loads and verifies');
  await page.waitForFunction(()=>websurfTheatreTest.snapshot().library.attempts===2);
  await page.selectOption('#library','attempt:'+fixtures.attemptId);await page.click('#remove-attempt');await page.waitForFunction(()=>websurfTheatreTest.snapshot().library.attempts===1);
  await page.selectOption('#library','attempt:'+fixtures.partialId);await page.click('#remove-attempt');await page.waitForFunction(()=>websurfTheatreTest.snapshot().library.attempts===0);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).verified,true,'removing stored attempts does not close the detached verified playback');
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),fixtures.store,'all theatre controls and imports leave the PB store byte-for-byte unchanged');
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'compact layout has no horizontal overflow');
  await page.setViewportSize({width:1440,height:1000});
  if(directory){
    await mkdir(directory,{recursive:true});await page.locator('#scrub').evaluate(input=>{input.value=17;input.dispatchEvent(new Event('input',{bubbles:true}));});await page.selectOption('#camera-mode','chase');
    await page.screenshot({path:directory+'/theatre-desktop.png',fullPage:true});
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:directory+'/theatre-compact.png',fullPage:true});
  }
  assert.deepEqual(errors,[]);
  const evidence={browser:browser.version(),scope:'Actual theatre UI, exact in-browser input replay and Chromium/SwiftShader rendering. Camera controls are spectator-only. No physical feel, owner-device performance or Firefox WebGL claim.',verified:true,localPB:true,sessionHandoff:true,attemptDeepLink:true,groupedAttemptPicker:true,unfinishedPlayback:true,assistedContextPreserved:true,localPBReference:true,originalCourseRecoveredFromAttempt:true,attemptExport:true,attemptRemoval:true,historyReturn:true,scrubbing:true,cameraModes:5,comparison:true,incompatibleRejected:true,rejectedImportRetainsIdentity:true,validInvalidValidImport:true,latestFileRequestWins:true,pendingFileReadCancellation:true,loadGenerationWaits:true,tamperRejected:true,PBStoreUnchanged:true,portableExport:true,CSV:true,contactInspection:contactSnapshot,contactOverlay:overlay,contactJSON:true,contactCSV:true,contactCancellation:true,compactOverflow:false,lifecycle:lifecycle.map(({geometries,textures})=>({geometries,textures})),errors};
  if(directory)await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence,null,2));console.log('Replay theatre Chromium/WebGL qualification PASS');
}catch(error){if(directory&&page){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/failure.png',fullPage:true}).catch(()=>{});console.log('Theatre failure',await page.evaluate(()=>({status:document.body.dataset.replayStatus,notice:document.getElementById('notice')?.textContent,snapshot:window.websurfTheatreTest?.snapshot()})).catch(()=>null));}throw error;}
finally{await browser?.close();server.kill();}
