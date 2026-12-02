import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {newObject} from './scene-objects.mjs';
import {normalizeDocument} from './map-schema.mjs';

const port=4204,origin='http://127.0.0.1:'+port,directory=process.env.WEBSURF_RUNTIME_IDENTITY_EVIDENCE;
const sources=['runtime-identity.mjs','run-system.mjs','game.mjs','replay-theatre.mjs','replay-race.mjs','simulation.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const before=await hashes(),errors=[];
const course=normalizeDocument({version:2,id:'locale-comparison-specimen',name:'Locale comparison specimen',theme:0,mode:'standard',launch:0,spawn:[0,1016,100],yaw:0,
  stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false,split:'Departure',finishDepth:120}],
  objects:[{...newObject('floor'),id:'waiting-deck',x:0,y:980,z:-350,w:800,h:40,d:2000,material:'tile'}]});
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,timer,page;
async function openContext(locale,{pb=null,handoff=null}={}){
  const context=await browser.newContext({locale,viewport:{width:1440,height:1000},acceptDownloads:true});context.setDefaultTimeout(15000);
  await context.addInitScript(({course,pb,handoff})=>{
    if(location.protocol!=='http:')return;const url=new URL(location.href);url.searchParams.set('test','1');history.replaceState(null,'',url);
    if(sessionStorage.getItem('locale-identity-qa'))return;
    localStorage.setItem('websurf-workshop',JSON.stringify(course));
    localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,effects:0,reducedMotion:true,audio:false}));
    if(pb)localStorage.setItem('websurf-runs-v2',pb);if(handoff)sessionStorage.setItem('websurf-race-target-v1',JSON.stringify(handoff));
    sessionStorage.setItem('locale-identity-qa','1');
  },{course,pb,handoff});
  const p=await context.newPage();p.on('pageerror',error=>errors.push(error.message));p.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await p.goto(origin+'/index.html?workshop=1');await p.waitForFunction(()=>Boolean(window.websurfTest?.whenVerified));return {context,page:p};
}
async function runtimeProbe(p){
  return p.evaluate(async()=>{
    const [{resolvedTriggerCollation},{newObject},{compileCourse},{createSimulation,PHYSICS_VERSION},{makeRunIdentity}]=await Promise.all([import('./runtime-identity.mjs'),import('./scene-objects.mjs'),import('./courses.mjs'),import('./simulation.mjs'),import('./run-system.mjs')]);
    const portalCourse={version:2,id:'locale-portal-specimen',name:'Equal-time portal specimen',theme:0,mode:'standard',spawn:[0,100,0],yaw:0,launch:2000,killY:-10000,
      stages:[[6000,5000,6000,0,800,400,1.5,[]]],stageProperties:[{scenery:false,boosters:false,ceiling:false,checkpoint:false}],
      objects:['a','A'].map((id,index)=>({...newObject('teleport'),id,x:0,y:100,z:-20,w:100,h:100,d:16,dx:index?1000:-1000,dy:100,dz:0,velocityPolicy:'preserve'}))};
    const compiled=compileCourse(portalCourse),rows=[];
    for(const hz of [66,100]){const options={hz,launch:2000,gravity:0,killY:compiled.killY},sim=createSimulation(compiled,options);sim.step({});rows.push({hz,identity:makeRunIdentity({course:portalCourse,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime:navigator.userAgent}}),position:[...sim.state.position],events:structuredClone(sim.state.events)});}
    return {userAgent:navigator.userAgent,collation:resolvedTriggerCollation(),comparison:['a','A'].sort((a,b)=>a.localeCompare(b)),identity:websurfTest.state().identity,rows};
  });
}
const upload=replay=>({name:'locale-identity-replay.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(replay))});
try{
  timer=setTimeout(async()=>{console.error('Runtime identity browser gate exceeded 75 seconds');await browser?.close().catch(()=>{});server.kill();},75000);
  await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(Error('Runtime server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(deadline);resolve();});server.once('exit',code=>{clearTimeout(deadline);reject(Error('Runtime server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const english=await openContext('en-US');page=english.page;const en=await runtimeProbe(page);
  const saved=await page.evaluate(async course=>{
    const [{makeReplayBundle},{makeRaceHandoff},{compileCourse},{createSimulation,PHYSICS_VERSION},{RunTracker,RunStore},{hashData}]=await Promise.all([import('./replay-session.mjs'),import('./replay-race.mjs'),import('./courses.mjs'),import('./simulation.mjs'),import('./run-system.mjs'),import('./replay.mjs')]);
    const reached=websurfTest.step(1000,{forward:1,strafe:0,yaw:0,pitch:0},true);if(!reached.done)throw Error('Ordinary inputs did not reach the finish');
    const state=await websurfTest.whenVerified(),replay=websurfTest.replay(),bundle=makeReplayBundle({replay,course,context:{source:'Game result',status:'finished',label:course.name}});
    // Reproduce the former identity algorithm around a fresh, ordinary-input
    // simulation. This is an explicit migration fixture, not a historical PB.
    const compiled=compileCourse(course),options={hz:66,launch:compiled.launch,gravity:800,killY:compiled.killY};
    const descriptor={version:2,courseId:course.id,courseHash:hashData(course),physicsVersion:PHYSICS_VERSION,hz:66,settingsHash:hashData({...options,numericRuntime:navigator.userAgent})};
    const legacyIdentity={...descriptor,key:'surf2-'+hashData(descriptor)},legacyStore=new RunStore(null),factory=()=>createSimulation(compiled,options),legacySim=factory(),legacyRun=new RunTracker({identity:legacyIdentity,store:legacyStore,simulationFactory:factory});legacyRun.reset(legacySim.state);
    for(let tick=0;tick<1000&&!legacySim.state.done;tick++){const input={forward:1,strafe:0,yaw:0,pitch:0};legacyRun.update(input,legacySim.step(input));}
    if(!legacyRun.result?.clean||!legacyRun.verification?.ok)throw Error('Legacy migration fixture did not verify');
    return {state,replay,pb:localStorage.getItem('websurf-runs-v2'),handoff:makeRaceHandoff({bundle,source:'Game recording'}),legacy:{identity:legacyIdentity,pb:legacyStore.export(),replay:JSON.parse(legacyRun.exportReplay())}};
  },course);
  assert.equal(saved.state.run.result.clean,true);assert.equal(saved.state.run.verification.ok,true);
  await page.click('#close-results');await page.click('#reset');await page.locator('#options summary').click();
  await page.locator('#replay-import').setInputFiles(upload(saved.replay));await page.waitForFunction(()=>websurfTest.ghostImport().status==='ready');
  assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).importedIdentity.key,en.identity.key);
  await page.click('#watch-pb');await page.waitForURL(/replay-theatre\.html/);await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified);
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).identity.key,en.identity.key);
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),saved.pb);await english.context.close();
  const danish=await openContext('da-DK',{pb:saved.pb,handoff:saved.handoff});page=danish.page;const da=await runtimeProbe(page);
  assert.equal(en.userAgent,da.userAgent);assert.equal(en.identity.courseHash,da.identity.courseHash);assert.equal(en.identity.physicsVersion,da.identity.physicsVersion);assert.equal(en.identity.hz,da.identity.hz);
  assert.notEqual(en.identity.settingsHash,da.identity.settingsHash);assert.notEqual(en.identity.key,da.identity.key);assert.notDeepEqual(en.comparison,da.comparison);
  for(let i=0;i<en.rows.length;i++){assert.equal(en.rows[i].identity.courseHash,da.rows[i].identity.courseHash);assert.notEqual(en.rows[i].identity.key,da.rows[i].identity.key);assert.notDeepEqual(en.rows[i].position,da.rows[i].position);}
  const idle=await page.evaluate(()=>websurfTest.state());assert.equal(idle.run.best,null);assert.match(await page.locator('#pb').textContent(),/Personal best —/);
  await page.locator('#options summary').click();await page.locator('#replay-import').setInputFiles(upload(saved.replay));await page.waitForFunction(()=>websurfTest.ghostImport().status==='rejected');
  const ghost=await page.evaluate(()=>websurfTest.ghostImport());assert.equal(ghost.progress,null);assert.equal(ghost.importedIdentity,null);assert.equal(ghost.importedTicks,0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),saved.pb);
  if(directory){await mkdir(directory,{recursive:true});await page.locator('#ghost-import-check').scrollIntoViewIfNeeded();await page.screenshot({path:directory+'/locale-ghost-rejection.png'});}
  const ghostMessage=await page.locator('#ghost-import-status').textContent();
  await page.goto(origin+'/replay-theatre.html?pb='+encodeURIComponent(en.identity.key));await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().status==='rejected');
  assert.equal((await page.evaluate(()=>websurfTheatreTest.snapshot())).verified,false);const theatreMessage=await page.locator('#notice').textContent();assert.match(theatreMessage,/runtime|settings/);
  if(directory)await page.screenshot({path:directory+'/locale-theatre-rejection.png'});
  await page.goto(origin+'/index.html?race=1');await page.waitForFunction(()=>window.websurfTest?.target().status==='rejected');
  const target=await page.evaluate(()=>websurfTest.target());assert.equal(target.available,false);assert.equal((await page.evaluate(()=>websurfTest.state())).tick,0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),saved.pb);await danish.context.close();page=null;
  const legacy=await openContext('en-US',{pb:saved.legacy.pb});page=legacy.page;
  const legacyState=await page.evaluate(()=>websurfTest.state());assert.equal(legacyState.identity.key,en.identity.key);assert.notEqual(legacyState.identity.key,saved.legacy.identity.key);assert.equal(legacyState.run.best,null);
  assert.match(await page.locator('#pb').textContent(),/Personal best —/);await page.locator('#options summary').click();
  const exportPromise=page.waitForEvent('download');await page.click('#export-records');const exported=JSON.parse(await readFile(await(await exportPromise).path(),'utf8'));assert.deepEqual(exported,JSON.parse(saved.legacy.pb));
  await page.locator('#replay-import').setInputFiles(upload(saved.legacy.replay));await page.waitForFunction(()=>websurfTest.ghostImport().status==='rejected');
  const legacyMessage=await page.locator('#ghost-import-status').textContent();assert.match(legacyMessage,/different.*settings/);assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).progress,null);
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),saved.legacy.pb);
  if(directory){await page.locator('#ghost-import-check').scrollIntoViewIfNeeded();await page.screenshot({path:directory+'/legacy-identity-retained.png'});}
  await legacy.context.close();page=null;
  assert.deepEqual(errors,[]);const after=await hashes();assert.deepEqual(after,before);
  const evidence={browser:browser.version(),scope:'Sequential Chromium contexts with identical user agents and Playwright locale overrides en-US/da-DK. Actual ordinary-input clean Game finish and same-locale ghost/Theatre verification; foreign-locale PB, ghost, Theatre and Race isolation. The equal-time portal fixture also reproduces actual locale-dependent v4 destinations at66/100Hz. An explicitly generated migration fixture uses the former identity hash algorithm with a fresh strictly verified ordinary-input simulation; it is not a historical PB. No simulation state injection or cross-engine equivalence claim.',english:en,danish:da,observations:{cleanTicks:saved.state.tick,sameLocaleGhostVerified:true,sameLocaleTheatreVerified:true,foreignPBNotCompared:true,foreignGhostRejectedBeforeSimulation:ghost.progress===null,foreignTheatreRejected:true,foreignTargetRejected:true,oldPBBytesRetained:true,ghostMessage,theatreMessage,legacy:{key:saved.legacy.identity.key,storedUnchanged:true,exportedUnchanged:true,notCompared:true,importRejectedBeforeSimulation:true,message:legacyMessage}},sourceHashes:after,errors};
  if(directory)await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence,null,2));console.log('Runtime collation identity Game/Theatre/Race qualification PASS');
}catch(error){if(directory&&page){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/incomplete.png',fullPage:true}).catch(()=>{});}throw error;}
finally{clearTimeout(timer);await browser?.close();server.kill();}
