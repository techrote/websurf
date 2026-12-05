import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,firefox} from 'playwright';
const port=4198,directory=process.env.WEBSURF_ATTEMPT_EVIDENCE,engine=process.env.WEBSURF_ATTEMPT_BROWSER||'chromium';
assert.ok(['chromium','firefox'].includes(engine));
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,page;
try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Attempt test server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});server.once('exit',code=>{clearTimeout(timer);reject(Error('Attempt test server exited '+code));});});
  browser=await (engine==='firefox'?firefox:chromium).launch({headless:true,...(engine==='chromium'?{args:['--disable-dev-shm-usage','--disable-gpu','--disable-webgl']}:{firefoxUserPrefs:{'webgl.disabled':true,'layers.acceleration.disabled':true}})});
  page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/attempt-storage-qa.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Native attempt storage qualification</title><body>IndexedDB qualification · no WebGL</body>'}));
  await page.goto('http://127.0.0.1:'+port+'/attempt-storage-qa.html');
  const initial=await page.evaluate(async()=>{
    const api=await import('/attempt-library.mjs'),{compileCourse}=await import('/courses.mjs'),{createSimulation,PHYSICS_VERSION}=await import('/simulation.mjs'),{makeRunIdentity}=await import('/run-system.mjs'),{ReplayRecorder}=await import('/replay.mjs');
    const capture=index=>{
      const course={version:2,id:'attempt-browser-'+index,name:'Storage line '+index,theme:1,mode:'standard',launch:800,stages:[[0,1000,0,0,1800,400,1.5,[]]],stageProperties:[{scenery:false}],objects:[]},compiled=compileCourse(course),options={hz:66,launch:800},identity=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:66,settings:options}),sim=createSimulation(compiled,options),recorder=new ReplayRecorder(identity,{initialState:sim.state});
      for(let tick=0;tick<20;tick++){const input={strafe:index%2,yaw:sim.state.yaw};sim.step(input);recorder.record(input,sim.state);}
      return api.captureAttempt({course,replay:recorder.finish(sim.state),run:{status:index%2?'assisted':'running',maxSpeed:800},savedAt:Date.now()+index});
    };
    const a=await api.openAttemptLibrary(),b=await api.openAttemptLibrary();await a.clear();
    const captures=[capture(0),capture(1),capture(2)],sentinel='PB store must remain untouched';localStorage.setItem('websurf-runs-v2',sentinel);
    const results=await Promise.all([a.put(captures[0]),b.put(captures[1]),a.put(captures[2])]);
    window.attemptQA={...api,capture,a,b,captures,sentinel};
    return {results,rows:await b.list(),status:a.status};
  });
  assert.equal(initial.status.mode,'indexeddb');assert.equal(initial.rows.length,3);assert.ok(initial.results.every(result=>result.ok&&result.durable&&result.recordingStored));
  const firstIDs=initial.rows.map(row=>row.id);
  await page.reload();
  const reloaded=await page.evaluate(async()=>{const api=await import('/attempt-library.mjs'),library=await api.openAttemptLibrary();window.attemptQA={...api,library};const rows=await library.list();library.close();const suspended=library.status.mode;const opened=await library.get(rows[0].id);return {rows,suspended,reopened:library.status.mode,hasBundle:Boolean(opened.bundle)};});
  assert.deepEqual(reloaded.rows.map(row=>row.id),firstIDs);assert.equal(reloaded.suspended,'suspended');assert.equal(reloaded.reopened,'indexeddb');assert.equal(reloaded.hasBundle,true);
  const outcomes=await page.evaluate(async()=>{
    const {library,openAttemptLibrary,ATTEMPT_DB_NAME,ATTEMPT_STORE_NAME}=attemptQA;
    const rows=await library.list(),first=await library.get(rows[0].id),base=first.bundle;
    const capture=index=>attemptQA.captureAttempt({course:base.course,replay:{...structuredClone(base.replay),reason:'specimen-'+index},run:{status:index%2?'assisted':'running'},savedAt:Date.now()+index,label:'Attempt '+index});
    const corrupt=await new Promise((resolve,reject)=>{const request=indexedDB.open(ATTEMPT_DB_NAME,1);request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);});
    await new Promise((resolve,reject)=>{const tx=corrupt.transaction(ATTEMPT_STORE_NAME,'readwrite'),store=tx.objectStore(ATTEMPT_STORE_NAME),request=store.get(rows[0].id);request.onsuccess=()=>{store.put({...request.result,bundleJSON:'{'});store.put({id:'invalid-neighbor',version:999});};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});corrupt.close();
    const salvaged=await library.list(),salvageWarning=library.status.warning;
    const originalPut=IDBObjectStore.prototype.put,failed=capture(50);let injected=0,failure;
    try{IDBObjectStore.prototype.put=function(value){if(this.name===ATTEMPT_STORE_NAME){injected++;throw new DOMException('Injected transaction failure','DataCloneError');}return originalPut.call(this,value);};failure=await library.put(failed);}finally{IDBObjectStore.prototype.put=originalPut;}
    const disk=await openAttemptLibrary(),afterRollback=await disk.list();
    const quota=capture(60);let quotaWrites=0,quotaResult;
    try{IDBObjectStore.prototype.put=function(value){if(this.name===ATTEMPT_STORE_NAME&&value.bundleJSON){quotaWrites++;throw new DOMException('Injected quota rejection','QuotaExceededError');}return originalPut.call(this,value);};quotaResult=await disk.put(quota);}finally{IDBObjectStore.prototype.put=originalPut;}
    const afterQuota=await disk.list();
    for(let i=100;i<115;i++)await disk.put(capture(i));
    const bounded=await disk.list(),boundedStatus=disk.status;await disk.remove(bounded[0].id);const afterRemove=await disk.list();await disk.clear();const afterClear=await disk.list();
    const memory=await library.get(failed.id);library.close();disk.close();
    // Genuine IndexedDB on the retry, with an explicitly injected transient
    // initial-open failure. A second connection writes while the first is in memory.
    const retryName=ATTEMPT_DB_NAME+'-recovery-qa';let opens=0;
    const flaky={open(...args){if(++opens===1)throw new DOMException('Injected transient open failure','UnknownError');return indexedDB.open(...args);}};
    const recovering=await openAttemptLibrary({indexedDB:flaky,name:retryName});
    const neighbor=await openAttemptLibrary({name:retryName});await neighbor.clear();
    const localCapture=capture(201),neighborCapture=capture(202);
    const local=await recovering.put(localCapture),concurrent=await neighbor.put(neighborCapture);
    const recovered=await recovering.recoverDurable(local.id),recoveredRows=await neighbor.list();
    const retry={opens,local,concurrent,recovered,ids:recoveredRows.map(row=>row.id),expected:[neighborCapture.id,localCapture.id],recordings:recoveredRows.filter(row=>row.recordingAvailable).length};
    await neighbor.clear();recovering.close();neighbor.close();
    return {retry,salvaged,salvageWarning,failure,injected,memoryRetained:Boolean(memory?.bundle),afterRollback,failedID:failed.id,quotaResult,quotaWrites,afterQuota,bounded,boundedStatus,afterRemove:afterRemove.length,afterClear:afterClear.length,pb:localStorage.getItem('websurf-runs-v2')};
  });
  assert.equal(outcomes.salvaged.length,3);assert.equal(outcomes.salvaged.filter(row=>row.recordingAvailable).length,2);assert.ok(outcomes.salvageWarning);
  assert.equal(outcomes.failure.durable,false);assert.equal(outcomes.memoryRetained,true);assert.ok(outcomes.injected>0);assert.ok(!outcomes.afterRollback.some(row=>row.id===outcomes.failedID));assert.equal(outcomes.afterRollback.filter(row=>row.recordingAvailable).length,2);
  assert.equal(outcomes.quotaResult.durable,true);assert.equal(outcomes.quotaResult.recordingStored,false);assert.match(outcomes.quotaResult.warning,/summaries/);assert.ok(outcomes.quotaWrites>0);assert.ok(outcomes.afterQuota.every(row=>!row.recordingAvailable));
  assert.equal(outcomes.retry.opens,2);assert.equal(outcomes.retry.local.durable,false);assert.equal(outcomes.retry.concurrent.durable,true);
  assert.equal(outcomes.retry.recovered.durable,true);assert.equal(outcomes.retry.recovered.recordingStored,true);
  assert.deepEqual(outcomes.retry.ids.sort(),outcomes.retry.expected.sort());assert.equal(outcomes.retry.recordings,2);
  assert.equal(outcomes.bounded.length,12);assert.ok(outcomes.boundedStatus.recordingBytes<=8_000_000);assert.equal(outcomes.afterRemove,11);assert.equal(outcomes.afterClear,0);assert.equal(outcomes.pb,'PB store must remain untouched');assert.deepEqual(errors,[]);
  const evidence={status:'PASS',engine,browser:browser.version(),scope:'Native '+engine+' IndexedDB transactions with WebGL disabled. Failure and quota paths use explicitly injected browser API exceptions; no claim that the physical device quota was exhausted.',reloadPersistence:true,concurrentWriters:true,closedConnectionReopened:true,damagedPayloadSummary:true,invalidNeighborIgnored:true,atomicRollback:true,memoryFallback:true,quotaSummaryFallback:true,explicitDurableRecoveryWithConcurrentWriter:true,summaryLimit:12,observedPayloadBytes:outcomes.boundedStatus.recordingBytes,PBStoreUnchanged:true,remove:true,clear:true,errors};
  if(directory){await mkdir(directory,{recursive:true});await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');}
  console.log(JSON.stringify(evidence,null,2));console.log('Attempt library native IndexedDB qualification PASS');
}finally{await browser?.close();server.kill();}
