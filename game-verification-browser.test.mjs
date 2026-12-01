import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {newObject} from './scene-objects.mjs';
import {normalizeDocument} from './map-schema.mjs';

const port=4201,origin='http://127.0.0.1:'+port,directory=process.env.WEBSURF_VERIFICATION_EVIDENCE;
const sources=['game.mjs','index.html','game.css','run-system.mjs','replay.mjs','simulation.mjs','collision.mjs','physics.mjs','courses.mjs','scene-compiler.mjs','scene-objects.mjs','map-schema.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const before=await hashes();
const course=normalizeDocument({version:2,id:'verification-endurance',name:'Verification endurance specimen',theme:0,mode:'standard',launch:0,spawn:[0,1016,100],yaw:0,
  stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false,split:'Measured departure',finishDepth:120}],
  objects:[{...newObject('floor'),id:'waiting-deck',x:0,y:980,z:-350,w:800,h:40,d:2000,material:'tile'}]});
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,page,watchdog,activePhase='startup',watchdogReason='';const errors=[],outsideHost=[],observations={};
function phase(name){
  activePhase=name;clearTimeout(watchdog);console.log('Game verification:',name);
  watchdog=setTimeout(async()=>{watchdogReason='No completion within 45 seconds: '+activePhase;console.error(watchdogReason);await browser?.close().catch(()=>{});server.kill();},45000);
}
try{
  phase('startup');
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Verification server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});server.once('exit',code=>{clearTimeout(timer);reject(Error('Verification server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  context.setDefaultTimeout(15000);context.setDefaultNavigationTimeout(20000);
  await context.route('**/*',route=>{if(new URL(route.request().url()).hostname==='127.0.0.1')return route.continue();outsideHost.push(route.request().url());return route.abort();});
  await context.addInitScript(course=>{
    if(location.protocol!=='http:')return;
    if(!sessionStorage.getItem('websurf-verification-qa')){
      localStorage.setItem('websurf-workshop',JSON.stringify(course));
      localStorage.setItem('websurf-runs-v2',JSON.stringify({version:2,records:[]}));
      localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,effects:0,reducedMotion:true,audio:false}));
      sessionStorage.setItem('websurf-verification-qa','1');
    }
    window.verificationPBWrites=[];
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='websurf-runs-v2'&&window.websurfTest){const state=websurfTest.state();verificationPBWrites.push({tick:state.tick,identity:state.identity.key,verified:state.run.verification?.ok===true});}
      return write.call(this,key,value);
    };
    window.verificationFinishInputs=(prefix=10000)=>{
      for(let left=prefix;left>0;left-=6000)websurfTest.step(Math.min(6000,left),{forward:0,strafe:0,yaw:0,pitch:0},false);
      const standing=websurfTest.state();
      if(standing.done||standing.falls||standing.invalid||standing.assisted)throw Error('Neutral standing prefix lost its clean state');
      const state=websurfTest.step(1000,{forward:1,strafe:0,yaw:0,pitch:0},true);
      if(!state.done||state.falls||state.invalid||state.assisted)throw Error('Ordinary forward input failed the authored finish');
      return state;
    };
    window.verificationAfterProgress=async action=>{
      const pending=websurfTest.whenVerified();
      const at=await new Promise((resolve,reject)=>{
        const started=performance.now(),timer=setInterval(()=>{
          const state=websurfTest.state();
          if(!state.run.verifying){clearInterval(timer);reject(Error('Verification settled before the requested UI action'));return;}
          if(state.run.verificationProgress?.tick>0){
            clearInterval(timer);const progress=state.run.verificationProgress;
            if(action==='cancel')document.getElementById('cancel-finish-check').click();
            else if(action==='reset')document.getElementById('reset').click();
            else if(action==='clear')document.getElementById('clear-pb').click();
            else if(action==='course'||action==='rate'){const select=document.getElementById(action==='course'?'course':'rate');select.value=action==='course'?'0':'100';select.dispatchEvent(new Event('change',{bubbles:true}));}
            resolve(progress);
          }else if(performance.now()-started>10000){clearInterval(timer);reject(Error('No cooperative verification progress'));}
        },0);
      });
      const settled=await pending;await new Promise(resolve=>setTimeout(resolve,0));
      return {at,settled,state:websurfTest.state(),finishStatus:document.body.dataset.finishStatus,resultsHidden:document.getElementById('results').hidden,menuHidden:document.getElementById('menu').hidden,pb:localStorage.getItem('websurf-runs-v2')};
    };
  },course);
  page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/index.html?workshop=1&test=1');await page.waitForFunction(()=>Boolean(window.websurfTest?.whenVerified));
  const initial=await page.evaluate(()=>websurfTest.state()),initialPB=await page.evaluate(()=>localStorage.getItem('websurf-runs-v2'));
  assert.equal(initial.run.status,'ready');assert.equal(initial.identity.courseId,course.id);
  phase('clean finish and pending export');
  await page.click('#play');await page.waitForFunction(()=>document.pointerLockElement&&document.body.classList.contains('riding'));
  const pendingExport=page.waitForEvent('download');
  const pending=await page.evaluate(()=>{
    const state=verificationFinishInputs();window.verificationBeats=0;window.verificationStarted=performance.now();
    window.verificationPulse=setInterval(()=>{if(document.body.dataset.finishStatus==='verifying')verificationBeats++;},0);
    window.verificationPending=websurfTest.whenVerified();document.getElementById('export-replay').click();
    return {done:state.done,ticks:state.tick,status:state.run.status,result:state.run.result,verifying:state.run.verifying,
      finishStatus:document.body.dataset.finishStatus,panelVisible:!document.getElementById('results').hidden,progressVisible:!document.getElementById('finish-verification').hidden,
      pointerLocked:Boolean(document.pointerLockElement),pb:localStorage.getItem('websurf-runs-v2'),writes:verificationPBWrites};
  });
  assert.equal(pending.done,true);assert.equal(pending.status,'verifying');assert.equal(pending.result,null);assert.equal(pending.verifying,true);
  assert.equal(pending.finishStatus,'verifying');assert.equal(pending.panelVisible,true);assert.equal(pending.progressVisible,true);
  await page.waitForFunction(()=>!document.pointerLockElement);
  assert.equal(pending.pb,initialPB);assert.deepEqual(pending.writes,[]);
  const longReplay=JSON.parse(await readFile(await(await pendingExport).path(),'utf8'));
  assert.equal(longReplay.complete,true);assert.equal(longReplay.final.done,true);assert.equal(longReplay.ticks,pending.ticks);assert.ok(longReplay.ticks>=10000);
  phase('clean verification completion');
  const verified=await page.evaluate(async()=>{const state=await verificationPending;clearInterval(verificationPulse);return {state,beats:verificationBeats,elapsedMs:performance.now()-verificationStarted,writes:verificationPBWrites};});
  assert.equal(verified.state.run.result.clean,true);assert.equal(verified.state.run.result.newBest,true);assert.equal(verified.state.run.verification.ok,true);
  assert.ok(verified.beats>2,'browser task callbacks must run between verification slices');assert.equal(verified.writes.length,1);assert.equal(verified.writes[0].verified,true);
  assert.equal(await page.locator('#finish-verification').isVisible(),false);assert.match(await page.locator('#result-kind').textContent(),/PERSONAL BEST.*VERIFIED/);
  const retainedPB=await page.evaluate(()=>localStorage.getItem('websurf-runs-v2'));
  observations.clean={ticks:verified.state.tick,heartbeats:verified.beats,verificationMs:verified.elapsedMs,writes:verified.writes.length};
  if(directory){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/finish-verified.png',fullPage:true});}
  await page.evaluate(()=>websurfTest.reset());phase('cancelled finish');
  const cancelled=await page.evaluate(async()=>{verificationFinishInputs();return verificationAfterProgress('cancel');});
  assert.ok(cancelled.at.tick>0);assert.equal(cancelled.state.run.result.clean,false);assert.equal(cancelled.state.run.result.verification.cancelled,true);assert.equal(cancelled.finishStatus,'invalid');assert.equal(cancelled.pb,retainedPB);
  assert.match(await page.locator('#result-kind').textContent(),/VERIFICATION CANCELLED/);
  const cancelledExport=page.waitForEvent('download');await page.click('#export-bundle');
  const cancelledBundle=JSON.parse(await readFile(await(await cancelledExport).path(),'utf8'));
  assert.equal(cancelledBundle.replay.complete,true);assert.equal(cancelledBundle.replay.final.done,true);assert.equal(cancelledBundle.context.status,'invalid');assert.equal(cancelledBundle.context.competitiveEligibility,'not-established-by-playback');
  if(directory)await page.screenshot({path:directory+'/finish-cancelled.png',fullPage:true});
  observations.cancel={progressTick:cancelled.at.tick,ticks:cancelledBundle.replay.ticks,completeExport:true,pbUnchanged:true};
  for(const action of ['reset','course','rate']){
    phase('finish replacement: '+action);await page.evaluate(()=>websurfTest.reset());
    const replaced=await page.evaluate(async action=>{verificationFinishInputs();return verificationAfterProgress(action);},action);
    assert.ok(replaced.at.tick>0);assert.equal(replaced.settled,null,'a superseded waiter cannot return the replacement run as its result');
    assert.equal(replaced.state.tick,0);assert.equal(replaced.state.run.status,'ready');assert.equal(replaced.state.run.result,null);assert.equal(replaced.finishStatus,'idle');assert.equal(replaced.resultsHidden,true);assert.equal(replaced.menuHidden,false);assert.equal(replaced.pb,retainedPB);
    observations[action]={progressTick:replaced.at.tick,staleResult:null,newReady:true,pbUnchanged:true};
    if(action==='course')await page.selectOption('#course','custom');if(action==='rate')await page.selectOption('#rate','66');
  }
  await page.evaluate(()=>websurfTest.reset());phase('PB clear during verification');
  const cleared=await page.evaluate(async()=>{verificationFinishInputs();return verificationAfterProgress('clear');});
  assert.equal(cleared.state.run.result.verification.cancelled,true);assert.equal(JSON.parse(cleared.pb).records.length,0);
  await page.evaluate(()=>websurfTest.reset());phase('pagehide and history return');
  // This later listener observes the application's cancellation; it does not change the run.
  await page.evaluate(()=>window.addEventListener('pagehide',()=>{const state=websurfTest.state();sessionStorage.setItem('websurf-verification-pagehide',JSON.stringify({verifying:state.run.verifying,cancelled:state.run.verification?.cancelled||false,pb:localStorage.getItem('websurf-runs-v2')}));},{once:true}));
  await page.evaluate(()=>{verificationFinishInputs();location.href='classic.html';});await page.waitForURL(/classic\.html/);
  const hidden=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('websurf-verification-pagehide')));
  assert.equal(hidden.verifying,false);assert.equal(hidden.cancelled,true);assert.equal(JSON.parse(hidden.pb).records.length,0);
  await page.goBack();await page.waitForFunction(()=>Boolean(window.websurfTest?.whenVerified));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-runs-v2')).records.length),0);
  await page.evaluate(()=>websurfTest.reset());phase('controlled persisted lifecycle');
  const persisted=await page.evaluate(async()=>{
    verificationFinishInputs();const pending=websurfTest.whenVerified();
    dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    const stale=await pending;await new Promise(requestAnimationFrame);const state=websurfTest.state();
    return {stale,status:document.body.dataset.finishStatus,verifying:state.run.verifying,cancelled:state.run.verification?.cancelled,progressHidden:document.getElementById('finish-verification').hidden,pb:localStorage.getItem('websurf-runs-v2')};
  });
  assert.equal(persisted.stale,null);assert.equal(persisted.status,'invalid');assert.equal(persisted.verifying,false);assert.equal(persisted.cancelled,true);assert.equal(persisted.progressHidden,true);assert.equal(JSON.parse(persisted.pb).records.length,0);
  observations.persistedLifecycle={scope:'Controlled persisted PageTransitionEvents; no claim that native BFCache restored the page',cancelledPanelRefreshed:true};
  await page.evaluate(()=>websurfTest.reset());phase('dismissed finish and reopen');
  const short=await page.evaluate(async()=>{verificationFinishInputs(0);document.getElementById('close-results').click();const state=await websurfTest.whenVerified();return {state,resultsHidden:document.getElementById('results').hidden,menuHidden:document.getElementById('menu').hidden,replay:websurfTest.replay()};});
  assert.equal(short.state.run.result.clean,true);assert.equal(short.resultsHidden,true);assert.equal(short.menuHidden,false,'finishing verification cannot reopen a dismissed panel');
  await page.click('#view-result');assert.equal(await page.locator('#results').isVisible(),true);assert.match(await page.locator('#result-kind').textContent(),/VERIFIED/);await page.click('#close-results');
  const shortReplay=short.replay,pbBeforeImports=await page.evaluate(()=>localStorage.getItem('websurf-runs-v2'));
  assert.ok(shortReplay.ticks<longReplay.ticks);observations.dismissedResultReopened=true;
  await page.click('#reset');assert.equal(await page.locator('#view-result').isVisible(),false);await page.locator('#options summary').click();
  const upload=(replay,name='game-ghost.json')=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(replay))});
  const importGhost=async replay=>{
    const old=await page.evaluate(()=>websurfTest.ghostImport().generation);await page.locator('#replay-import').setInputFiles(upload(replay));
    await page.waitForFunction(previous=>{const state=websurfTest.ghostImport();return state.generation>previous&&state.generation===state.settledGeneration;},old);
    return page.evaluate(()=>websurfTest.ghostImport());
  };
  phase('initial verified ghost');const firstGhost=await importGhost(shortReplay);assert.equal(firstGhost.status,'ready');assert.equal(firstGhost.importedTicks,shortReplay.ticks);assert.equal(firstGhost.selected,'imported');
  const armGhostAction=action=>page.evaluate(action=>{
    window.ghostActionDone=new Promise((resolve,reject)=>{
      const started=performance.now(),timer=setInterval(()=>{
        const job=websurfTest.ghostImport();
        if(job.status==='verifying'&&job.progress?.tick>0){
          clearInterval(timer);
          if(action==='cancel')document.getElementById('cancel-ghost-import').click();
          else{const select=document.getElementById('ghost');select.value='off';select.dispatchEvent(new Event('change',{bubbles:true}));}
          resolve({progressTick:job.progress.tick,state:websurfTest.ghostImport()});
        }else if(performance.now()-started>10000){clearInterval(timer);reject(Error('No yielding ghost verification progress'));}
      },0);
    });
  },action);
  for(const action of ['cancel','off']){
    phase('active ghost import: '+action);await armGhostAction(action);await page.locator('#replay-import').setInputFiles(upload(longReplay));
    const interrupted=await page.evaluate(()=>ghostActionDone);
    assert.ok(interrupted.progressTick>0);assert.equal(interrupted.state.status,'cancelled');assert.equal(interrupted.state.generation,interrupted.state.settledGeneration);
    assert.equal(interrupted.state.importedTicks,shortReplay.ticks);assert.equal(interrupted.state.selected,action==='off'?'off':'imported');
    observations['ghost-'+action]={progressTick:interrupted.progressTick,previousRetained:true,selection:interrupted.state.selected};
  }
  await page.evaluate(()=>{window.ghostVerificationBeats=0;window.ghostPulse=setInterval(()=>{if(document.body.dataset.ghostImportStatus==='verifying')ghostVerificationBeats++;},0);});
  phase('long ghost import');const longGhost=await importGhost(longReplay),ghostBeats=await page.evaluate(()=>{clearInterval(ghostPulse);return ghostVerificationBeats;});
  assert.equal(longGhost.status,'ready');assert.equal(longGhost.importedTicks,longReplay.ticks);assert.equal(longGhost.selected,'imported');assert.ok(ghostBeats>2);
  assert.equal((await page.evaluate(()=>websurfTest.state())).tick,0,'ghost verification cannot step the live player');observations.longGhost={ticks:longReplay.ticks,heartbeats:ghostBeats};
  phase('rejected ghost import');const damaged=structuredClone(longReplay);damaged.samples[1][1]+=10;
  const rejected=await importGhost(damaged);assert.equal(rejected.status,'rejected');assert.equal(rejected.importedTicks,longReplay.ticks);assert.equal(rejected.selected,'imported');
  assert.match(await page.locator('#ghost-import-status').textContent(),/differs/);
  await page.evaluate(()=>{
    const original=File.prototype.text;window.heldGameReads=new Map();
    File.prototype.text=function(){
      if(!this.name.startsWith('held-game-'))return original.call(this);
      const file=this;return new Promise((resolve,reject)=>heldGameReads.set(file.name,async failure=>{
        if(failure)reject(Error('Controlled stale ghost read failed'));else resolve(await original.call(file));
        await Promise.resolve();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      }));
    };
    window.restoreGameFileRead=()=>{File.prototype.text=original;delete window.heldGameReads;};
  });
  const importObservation=()=>page.evaluate(()=>({job:websurfTest.ghostImport(),status:document.getElementById('ghost-import-status').textContent,notice:document.getElementById('notice').textContent,identity:websurfTest.state().identity.key}));
  for(const [name,old,next,failure] of [['held-game-valid.json',longReplay,shortReplay,false],['held-game-invalid.json',damaged,longReplay,false],['held-game-failure.json',longReplay,shortReplay,true]]){
    phase('latest ghost read: '+name);await page.locator('#replay-import').setInputFiles(upload(old,name));assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).status,'reading');
    const accepted=await importGhost(next);assert.equal(accepted.status,'ready');assert.equal(accepted.importedTicks,next.ticks);const retained=await importObservation();
    await page.evaluate(({name,failure})=>heldGameReads.get(name)(failure),{name,failure});assert.deepEqual(await importObservation(),retained,'a stale read cannot replace the newer ghost or notification');
  }
  phase('held read cancellation and compact layout');const heldCancel='held-game-cancel.json';
  await page.locator('#replay-import').setInputFiles(upload(longReplay,heldCancel));assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).status,'reading');
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.locator('#ghost-import-check').scrollIntoViewIfNeeded();
  if(directory)await page.screenshot({path:directory+'/ghost-import-compact.png',fullPage:true});await page.click('#cancel-ghost-import');
  const cancelledRead=await importObservation();assert.equal(cancelledRead.job.status,'cancelled');assert.equal(cancelledRead.job.importedTicks,shortReplay.ticks);
  await page.evaluate(name=>heldGameReads.get(name)(),heldCancel);assert.deepEqual(await importObservation(),cancelledRead);await page.setViewportSize({width:1440,height:1000});
  for(const action of ['reset','rate','course']){
    phase('ghost read replacement: '+action);await importGhost(shortReplay);const name='held-game-'+action+'.json';await page.locator('#replay-import').setInputFiles(upload(longReplay,name));
    await page.evaluate(action=>{if(action==='reset')document.getElementById('reset').click();else{const select=document.getElementById(action);select.value=action==='rate'?'100':'0';select.dispatchEvent(new Event('change',{bubbles:true}));}},action);
    const after=await importObservation();assert.equal(after.job.generation,after.job.settledGeneration);
    if(action==='reset')assert.equal(after.job.importedTicks,shortReplay.ticks);else assert.equal(after.job.importedIdentity,null);
    await page.evaluate(name=>heldGameReads.get(name)(),name);assert.deepEqual(await importObservation(),after,'replaced run identity cannot accept a delayed ghost read');
    if(action==='rate')await page.selectOption('#rate','66');if(action==='course')await page.selectOption('#course','custom');
  }
  await page.evaluate(()=>window.restoreGameFileRead());
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pbBeforeImports,'ghost verification and import controls leave PB storage byte-for-byte unchanged');
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-workshop')),JSON.stringify(course),'qualification inputs and verification preserve the exact Workshop document');
  assert.deepEqual(errors,[]);assert.deepEqual(outsideHost,[]);const after=await hashes();assert.deepEqual(after,before,'the gate must qualify one stable source snapshot');
  const evidence={browser:browser.version(),scope:'Actual game UI and Chromium/SwiftShader; normal fixed-tick neutral/forward inputs, no player-state injection. Precise interleavings activate real DOM controls after observed verification progress; file-read delays and persisted lifecycle events are explicitly controlled. Timer heartbeats demonstrate cooperative task scheduling, not physical input latency or owner acceptance.',
    physics:initial.identity.physicsVersion,fixture:course.id,observations,cleanPBOnlyAfterExactVerification:true,pendingExport:true,cancelledCompleteExport:true,resetCourseRateIsolation:true,pagehideCancellation:true,pbClearCancelsWriter:true,dismissedResultStaysClosed:true,resultReopen:true,
    longGhostVerified:true,oldGhostPreservedOnRejectAndCancel:true,offChoiceCancelsImport:true,latestReadWins:true,readCancellation:true,ghostResetCourseRateIsolation:true,pbUnchangedByImports:true,compactOverflow:false,sourceHashes:after,errors,outsideHost};
  if(directory){await mkdir(directory,{recursive:true});await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');}
  console.log(JSON.stringify(evidence,null,2));console.log('Game asynchronous verification Chromium/WebGL qualification PASS');
}catch(error){
  if(page){const state=await Promise.race([page.evaluate(()=>{const s=window.websurfTest?.state();return {finish:document.body?.dataset.finishStatus,ghost:document.body?.dataset.ghostImportStatus,notice:document.getElementById('notice')?.textContent,importNotice:document.getElementById('ghost-import-status')?.textContent,tick:s?.tick,run:s&&{status:s.run.status,verifying:s.run.verifying,progress:s.run.verificationProgress,verification:s.run.verification},import:window.websurfTest?.ghostImport()};}).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve({diagnostic:'Page did not answer within three seconds'}),3000))]);console.log('Verification gate failure',activePhase,JSON.stringify(state));
    if(directory){await mkdir(directory,{recursive:true});await writeFile(directory+'/incomplete.json',JSON.stringify({ok:false,reason:watchdogReason||error.message,phase:activePhase,observations,state},null,2)+'\n');await page.screenshot({path:directory+'/failure.png',fullPage:true}).catch(()=>{});}}
  throw error;
}finally{clearTimeout(watchdog);await browser?.close();server.kill();}
