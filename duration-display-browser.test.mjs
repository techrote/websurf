import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {newObject} from './scene-objects.mjs';
import {normalizeDocument} from './map-schema.mjs';

const port=4203,origin='http://127.0.0.1:'+port,directory=process.env.WEBSURF_DURATION_EVIDENCE;
const sources=['run-system.mjs','game.mjs','replay-theatre.mjs','replay-recording-library.mjs','collection.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const before=await hashes();
const course=normalizeDocument({version:2,id:'duration-display-specimen',name:'Long duration display specimen',theme:0,mode:'standard',launch:0,spawn:[0,1016,100],yaw:0,
  stages:[[0,1000,0,0,800,400,1.5,[]]],stageProperties:[{scenery:false,split:'Measured departure',finishDepth:120}],
  objects:[{...newObject('floor'),id:'waiting-deck',x:0,y:980,z:-350,w:800,h:40,d:2000,material:'tile'}]});
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,page,timer;const errors=[],observations={};
try{
  timer=setTimeout(async()=>{console.error('Duration display gate exceeded 60 seconds');await browser?.close().catch(()=>{});server.kill();},60000);
  await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(Error('Duration server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(deadline);resolve();});server.once('exit',code=>{clearTimeout(deadline);reject(Error('Duration server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});context.setDefaultTimeout(15000);
  await context.addInitScript(course=>{
    if(location.protocol!=='http:')return;
    const url=new URL(location.href);url.searchParams.set('test','1');history.replaceState(null,'',url);
    if(!sessionStorage.getItem('duration-display-qa')){
      localStorage.setItem('websurf-workshop',JSON.stringify(course));
      localStorage.setItem('websurf-settings-v2',JSON.stringify({version:2,pixelRatio:1,effects:0,reducedMotion:true,audio:false}));
      sessionStorage.setItem('duration-display-qa','1');
    }
  },course);
  page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/index.html?workshop=1');await page.waitForFunction(()=>Boolean(window.websurfTest?.whenVerified));
  await page.locator('#options summary').click();await page.click('#keep-course');await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('saved to your collection'));await page.locator('#options summary').click();
  const finished=await page.evaluate(async()=>{
    const original=CanvasRenderingContext2D.prototype.fillText,labels=[];
    CanvasRenderingContext2D.prototype.fillText=function(...args){if(this.canvas.id==='speed-chart')labels.push(String(args[0]));return original.apply(this,args);};
    try{
      websurfTest.step(4100,{forward:0,strafe:0,yaw:0,pitch:0},false);
      const pending=websurfTest.step(1000,{forward:1,strafe:0,yaw:0,pitch:0},true),pendingText=document.getElementById('result-time').textContent;
      const state=await websurfTest.whenVerified();await new Promise(requestAnimationFrame);
      return {ticks:state.tick,clean:state.run.result.clean,identity:state.identity,pendingVerifying:pending.run.verifying,pendingText,text:document.getElementById('result-time').textContent,split:document.getElementById('split-toast').textContent,labels,replay:websurfTest.replay()};
    }finally{CanvasRenderingContext2D.prototype.fillText=original;}
  });
  assert.equal(finished.ticks,4299);assert.equal(finished.clean,true);assert.equal(finished.pendingVerifying,true);
  assert.equal(finished.pendingText,'1:05.136');assert.equal(finished.text,'1:05.136');assert.equal(finished.split,'Measured departure / 1:04.000');assert.doesNotMatch(finished.split,/\d+:\d+\.\d+ s/);
  assert.ok(finished.labels.includes('1:05.14'));assert.ok(finished.labels.every(label=>!(/\d+:\d+\.\d+ s/.test(label))));
  const pb=await page.evaluate(()=>localStorage.getItem('websurf-runs-v2'));
  observations.game={ticks:finished.ticks,hz:finished.identity.hz,pending:finished.pendingText,result:finished.text,split:finished.split,chartLabels:finished.labels,verifiedClean:true};
  if(directory){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/game-long-finish.png',fullPage:true});}
  await page.click('#analyse-run');await page.waitForURL(/replay-theatre\.html/);await page.waitForFunction(()=>window.websurfTheatreTest?.snapshot().verified);
  assert.equal(await page.locator('#duration').textContent(),'1:05.136');assert.equal(await page.locator('#time-total').textContent(),'1:05.136');
  await page.waitForFunction(()=>document.getElementById('library').textContent.includes('1:05.136'));
  const library=await page.locator('#library').textContent();assert.doesNotMatch(library,/1:05\.136 s/);
  observations.theatre={duration:await page.locator('#duration').textContent(),total:await page.locator('#time-total').textContent(),library};
  if(directory)await page.screenshot({path:directory+'/theatre-long-replay.png',fullPage:true});
  await page.goto(origin+'/collection.html');const card=page.locator('article[data-course-id="duration-display-specimen"]');await card.waitFor();
  const collectionLabel=await card.locator('.course-pb').textContent();assert.match(collectionLabel,/Clean PB · 1:05\.136/);assert.doesNotMatch(collectionLabel,/1:05\.136 s/);observations.collection=collectionLabel;
  if(directory)await card.screenshot({path:directory+'/collection-long-pb.png'});
  await page.goto(origin+'/index.html?workshop=1');await page.waitForFunction(()=>Boolean(window.websurfTest?.ghostImport));await page.locator('#options summary').click();
  await page.evaluate(()=>{
    const original=File.prototype.text;File.prototype.text=function(){if(this.name!=='held-duration-replay.json')return original.call(this);const file=this;return new Promise(resolve=>{window.releaseDurationRead=async()=>{resolve(await original.call(file));await Promise.resolve();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);};});};
    window.restoreDurationRead=()=>{File.prototype.text=original;};
  });
  await page.locator('#replay-import').setInputFiles({name:'held-duration-replay.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(finished.replay))});
  await page.waitForFunction(()=>websurfTest.ghostImport().status==='reading');await page.setViewportSize({width:390,height:844});await page.locator('#ghost-import-check').scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  const box=await page.locator('#cancel-ghost-import').boundingBox();assert.ok(box.y>=0&&box.y+box.height<=844,'the actual import cancel control must be visible in the compact screenshot');
  if(directory)await page.screenshot({path:directory+'/ghost-import-controls-compact.png'});
  await page.click('#cancel-ghost-import');assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).status,'cancelled');
  await page.evaluate(()=>releaseDurationRead());assert.equal((await page.evaluate(()=>websurfTest.ghostImport())).status,'cancelled');await page.evaluate(()=>restoreDurationRead());
  assert.equal(await page.evaluate(()=>localStorage.getItem('websurf-runs-v2')),pb);observations.compact={width:390,height:844,importControlVisible:true,overflow:false,cancelledReadStayedCancelled:true,pbUnchanged:true};
  assert.deepEqual(errors,[]);const after=await hashes();assert.deepEqual(after,before,'duration evidence must describe a stable source snapshot');
  const report={browser:browser.version(),scope:'Focused duration-label and import-controls UI check. A genuine authored finish uses ordinary neutral/forward fixed-tick inputs; no player-state injection or fabricated PB. One local file read is controlled to expose the reading/cancel UI. No owner-device latency or physical acceptance claim.',physics:finished.identity.physicsVersion,observations,sourceHashes:after,errors};
  if(directory)await writeFile(directory+'/qualification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));console.log('Long duration display and compact import controls PASS');
}catch(error){
  if(directory&&page){await mkdir(directory,{recursive:true});await page.screenshot({path:directory+'/incomplete.png',fullPage:true}).catch(()=>{});}
  throw error;
}finally{clearTimeout(timer);await browser?.close();server.kill();}
