import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const port=4197,directory=process.env.WEBSURF_PRESENTATION_EVIDENCE;
const files=['render-world.mjs','world-atmosphere.mjs','world-presentation.mjs','courses.mjs','connected-courses.mjs','scene-compiler.mjs','simulation.mjs','stage-practice.mjs','tools/route-pursuit.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const before=await hashes(),server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
let browser,page;
try{
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Presentation server timeout')),10000);server.stdout.once('data',()=>{clearTimeout(t);resolve();});server.once('exit',code=>{clearTimeout(t);reject(Error('Presentation server exited '+code));});});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:960,height:600},deviceScaleFactor:2});const errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.route('**/presentation-qa.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0;overflow:hidden"></body>'}));
  await page.goto('http://127.0.0.1:'+port+'/presentation-qa.html');
  const result=await page.evaluate(async()=>{
    const {createWorldRenderer}=await import('/render-world.mjs'),{courses,compileCourse,getCourse}=await import('/courses.mjs'),{createSimulation,sampleMotion,PHYSICS_VERSION}=await import('/simulation.mjs'),{generateStressCourse}=await import('/course-generator.mjs'),{makeStagePractice}=await import('/stage-practice.mjs');
    const view=createWorldRenderer({pixelRatio:1}),gl=view.renderer.getContext();window.presentationQA={view,courses,compileCourse,getCourse,createSimulation,makeStagePractice};
    const plane={spawn:[0,2000,4000],objects:[{kind:'ramp',id:'readability-plane',color:0xd8b67e,triangles:[[[ -600,0,-600],[600,0,-600],[600,0,600]],[[-600,0,-600],[600,0,600],[-600,0,600]]]}]};
    const outside={position:[100000,100000,100000],velocity:[0,0,0],yaw:0,pitch:0,tick:0,time:0};view.load(plane,{theme:0,legacy:true});
    const luminance=pitch=>{view.render(outside,{spectator:{mode:'orbit',target:[0,0,0],distance:350,pitch,yaw:0},reducedMotion:true});const rgba=new Uint8Array(48*48*4);gl.readPixels((gl.drawingBufferWidth-48)/2,(gl.drawingBufferHeight-48)/2,48,48,gl.RGBA,gl.UNSIGNED_BYTE,rgba);let sum=0;for(let i=0;i<rgba.length;i+=4)sum+=.2126*rgba[i]+.7152*rgba[i+1]+.0722*rgba[i+2];return sum/(48*48);};
    const face={front:luminance(.8),reverse:luminance(-.8)};
    const compiled=compileCourse('glass-river'),sim=createSimulation(compiled,{hz:66,launch:compiled.launch});view.load(compiled,courses.find(c=>c.id==='glass-river'));
    const checksum=()=>{const data=new Uint8Array(64*64*4);gl.readPixels(10,10,64,64,gl.RGBA,gl.UNSIGNED_BYTE,data);let value=2166136261;for(const n of data)value=Math.imul(value^n,16777619);return value>>>0;};
    view.render(sim.state,{reducedMotion:true,fov:95,effects:1});const first=checksum(),fov=view.camera.fov;
    view.render({...sim.state,time:300,velocity:[12000,0,0]},{reducedMotion:true,fov:95,effects:1});const second=checksum();const reducedMotion={first,second,fov,afterFov:view.camera.fov};
    const dpi=[];for(const ratio of [1.5,.75,1]){view.setPixelRatio(ratio);view.render(sim.state,{reducedMotion:true});dpi.push({ratio,...view.stats(),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]});}
    const profiles=[];
    for(const id of ['glass-river','helix','foundry-ii','stress-64']){
      const doc=id==='stress-64'?generateStressCourse('presentation-profile'):null,course=id==='stress-64'?doc:courses.find(c=>c.id===id),compiled=compileCourse(doc||id),state=createSimulation(compiled,{hz:66,launch:compiled.launch}).state;
      view.load(compiled,course);const samples={off:[],on:[]};
      for(const enabled of [false,true]){view.render(state,{overview:true,atmosphere:enabled});gl.finish();}
      let off,on;
      for(let round=0;round<8;round++)for(const enabled of (round%2?[true,false]:[false,true])){const started=performance.now();view.render(state,{overview:true,atmosphere:enabled});gl.finish();samples[enabled?'on':'off'].push(performance.now()-started);enabled?on=view.stats():off=view.stats();}
      const finishLabels=[];view.scene.traverse(o=>{if(o.userData.signalLabel==='finish')finishLabels.push(o.id);});
      profiles.push({id,off,on,samples,finishLabels:finishLabels.length});
    }
    const labelProjection=[];
    for(const distance of [20,70,200,1200]){
      view.load({spawn:[0,60,0],objects:[{id:'label-probe',kind:'checkpoint',label:'Stage 2 recovery',pos:[0,0,-distance],size:[10,10,10]}]},{legacy:true});
      view.render({position:[0,60,0],velocity:[0,0,0],tick:0,yaw:0,pitch:0},{reducedMotion:true});
      view.scene.traverse(o=>{if(o.userData.signalLabel)labelProjection.push({distance,visible:o.visible,...o.userData.projectedLabel});});
    }
    const cueScene={spawn:[0,100,0],objects:[{id:'cue-checkpoint',kind:'checkpoint',pos:[-500,0,-1200],size:[1200,700,90],yaw:37,motion:{type:'oscillate',axis:'x',amplitude:150,period:4,rotation:20}},{id:'cue-split',kind:'split',pos:[500,0,-1800],size:[1200,700,90],yaw:-20}]},cueBefore=JSON.stringify(cueScene);
    view.load(cueScene,{legacy:true});view.render({position:[0,100,0],velocity:[0,0,0],time:1.25,yaw:0,pitch:0},{reducedMotion:true});
    const cuePose=sampleMotion(cueScene.objects[0],1.25);let actualCue;
    view.scene.traverse(o=>{if(o.userData.courseObjectId==='cue-checkpoint')actualCue={position:o.position.toArray(),yaw:o.rotation.y,lines:o.children.filter(child=>child.isLineSegments).length};});
    const gateCues={...view.stats(),sourceUnchanged:cueBefore===JSON.stringify(cueScene),actual:actualCue,expected:{position:cuePose.pivot.map((n,i)=>n+cuePose.offset[i]),yaw:cuePose.yaw}};
    const ghostState={position:[0,100,0],velocity:[0,0,0],tick:0,time:0,yaw:0,pitch:0},coincident={position:[0,100,0],yaw:0},ghostBefore=JSON.stringify(coincident);
    view.load({spawn:[0,100,0],objects:[]},{legacy:true,theme:0});
    const ghostPixels=()=>{const data=new Uint8Array(256*256*4);gl.readPixels((gl.drawingBufferWidth-256)/2,(gl.drawingBufferHeight-256)/2,256,256,gl.RGBA,gl.UNSIGNED_BYTE,data);let value=2166136261;for(const n of data)value=Math.imul(value^n,16777619);return value>>>0;};
    view.render(ghostState,{reducedMotion:true,atmosphere:false});const ghostBaseline=ghostPixels();
    view.render(ghostState,{reducedMotion:true,atmosphere:false,ghost:{position:[0,100,-160],yaw:0}});const warmGhost=view.stats();
    const ghostSamples=[];
    for(const distance of [0,24,48,72,96,160]){view.render(ghostState,{reducedMotion:true,atmosphere:false,ghost:{position:[0,100,-distance],yaw:0}});ghostSamples.push({distance,pixels:ghostPixels(),...view.stats().ghost});}
    for(let i=0;i<20;i++)view.render(ghostState,{reducedMotion:true,atmosphere:false,ghost:i%2?coincident:{position:[0,100,-160],yaw:0}});
    const afterGhost=view.stats();view.render(ghostState,{reducedMotion:true,atmosphere:false,ghost:coincident,spectator:{mode:'orbit',distance:300,pitch:.4}});
    const ghostVisibility={baseline:ghostBaseline,samples:ghostSamples,spectator:view.stats().ghost,sourceUnchanged:ghostBefore===JSON.stringify(coincident),resources:{before:{geometries:warmGhost.geometries,textures:warmGhost.textures},after:{geometries:afterGhost.geometries,textures:afterGhost.textures}}};
    return {physicsVersion:PHYSICS_VERSION,face,reducedMotion,dpi,profiles,labelProjection,gateCues,ghostVisibility};
  });
  assert.ok(result.face.front>40,'ramp front is visible');assert.ok(result.face.reverse<result.face.front*.7,'ramp reverse is visibly darker');
  assert.equal(result.reducedMotion.first,result.reducedMotion.second,'static atmosphere does not animate with time or speed');assert.equal(result.reducedMotion.fov,95);assert.equal(result.reducedMotion.afterFov,95);
  for(const row of result.dpi){assert.equal(row.pixelRatio,row.ratio);assert.deepEqual(row.buffer,[960*row.ratio,600*row.ratio]);}
  for(const profile of result.profiles){assert.ok(profile.on.calls<=profile.off.calls+2,'atmosphere uses at most two draws');assert.ok(profile.on.sceneryTriangles<=1500,'distant geometry stays bounded');assert.ok(profile.finishLabels>=1,'finish label survives the shared sprite budget');}
  assert.equal(result.labelProjection[0].visible,false,'near labels cannot cover the camera');
  assert.equal(result.labelProjection.at(-1).visible,true,'approachable distant gates remain labelled');
  for(const label of result.labelProjection){assert.ok(label.pixelWidth<=220);assert.ok(label.pixelHeight<=42);}
  assert.equal(result.gateCues.lightGateCount,2);assert.equal(result.gateCues.geometryTriangles,0,'split/checkpoint cues no longer add translucent volume faces');
  assert.equal(result.gateCues.sourceUnchanged,true,'rendering keeps exact trigger positions, dimensions and motion');
  assert.deepEqual(result.gateCues.actual.position,result.gateCues.expected.position);assert.equal(result.gateCues.actual.yaw,result.gateCues.expected.yaw);assert.equal(result.gateCues.actual.lines,2,'moving cues retain bounded line batches');
  for(const row of result.ghostVisibility.samples){assert.equal(row.visible,row.distance>48);assert.equal(row.fade,Math.max(0,Math.min(1,(row.distance-48)/48)));if(row.distance<=48)assert.equal(row.pixels,result.ghostVisibility.baseline,'a close ghost cannot paint over the camera');else assert.notEqual(row.pixels,result.ghostVisibility.baseline,'separated ghosts remain visible');}
  assert.equal(result.ghostVisibility.spectator.visible,true);assert.equal(result.ghostVisibility.spectator.fade,1);assert.equal(result.ghostVisibility.sourceUnchanged,true);assert.deepEqual(result.ghostVisibility.resources.before,result.ghostVisibility.resources.after,'ghost fading creates no additional GPU resources');
  const quantiles=values=>{const sorted=[...values].sort((a,b)=>a-b);return {samples:sorted.length,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]};};
  for(const profile of result.profiles)profile.observedRenderMs={off:quantiles(profile.samples.off),on:quantiles(profile.samples.on)};
  if(directory){
    await mkdir(directory,{recursive:true});
    for(const [id,overview] of [['glass-river',true],['helix',true],['foundry-ii',false],['cathedral',false]]){
      await page.evaluate(({id,overview})=>{const {view,courses,compileCourse,createSimulation}=presentationQA,course=courses.find(c=>c.id===id),compiled=compileCourse(id),state=createSimulation(compiled,{hz:66,launch:compiled.launch}).state;view.load(compiled,course);view.render(state,{overview,reducedMotion:true});},{id,overview});await page.screenshot({path:directory+'/'+id+'.png'});
    }
    await page.evaluate(()=>{const {view,getCourse,compileCourse,createSimulation,makeStagePractice}=presentationQA,practice=makeStagePractice(getCourse('glass-river'),{stage:1,side:-1,speed:800}),compiled=compileCourse(practice),sim=createSimulation(compiled,{hz:66,launch:800});for(let i=0;i<17;i++)sim.step({yaw:sim.state.yaw,pitch:0});view.load(compiled,practice);view.render(sim.state,{reducedMotion:true});});
    await page.screenshot({path:directory+'/glass-river-practice.png'});
    await page.setViewportSize({width:1440,height:900});result.connectedViews=[];
    for(const [id,ticks,overview] of [['loom',220,false],['counterweight',240,false],['spiral-atrium',280,false],['spiral-atrium',280,true]]){
      const row=await page.evaluate(async({id,ticks,overview})=>{
        const {view,getCourse,compileCourse,createSimulation}=presentationQA,{createRoutePursuit}=await import('/tools/route-pursuit.mjs');
        const course=getCourse(id),compiled=compileCourse(course),source=JSON.stringify(compiled),sim=createSimulation(compiled,{hz:66,launch:compiled.launch});
        const controller=createRoutePursuit(course,course.design.routes[0].stages,{lookahead:id==='spiral-atrium'?800:300,faceFraction:.25});
        for(let tick=0;tick<ticks;tick++)sim.step(controller.input(sim.state));
        view.load(compiled,course);view.render(sim.state,{overview,reducedMotion:true});
        return {id,overview,tick:sim.state.tick,falls:sim.state.falls,sourceUnchanged:source===JSON.stringify(compiled),...view.stats()};
      },{id,ticks,overview});
      assert.equal(row.sourceUnchanged,true);assert.equal(row.falls,0);assert.ok(row.lightGateCount>0);result.connectedViews.push(row);
      await page.screenshot({path:directory+'/'+id+(overview?'-overview':'-line')+'.png'});
    }
  }
  const after=await hashes(),mixed=JSON.stringify(before)!==JSON.stringify(after);assert.deepEqual(errors,[]);
  const evidence={status:mixed?'MIXED_SOURCE':'PASS',browser:browser.version(),scope:'Hosted Chromium/SwiftShader rendering correctness and small paired render submissions including gl.finish. Timings are environment observations, not gameplay frame rate or owner-device performance. Static scenery is decorative and absent from collision.',sourceSHA256:before,sourceSHA256After:after,...result,errors};
  if(directory)await writeFile(directory+'/qualification.json',JSON.stringify(evidence,null,2)+'\n');
  await page.evaluate(()=>presentationQA.view.dispose());assert.equal(await page.locator('canvas').count(),0);
  console.log(JSON.stringify({status:evidence.status,face:result.face,reducedMotion:result.reducedMotion,labelProjection:result.labelProjection,profiles:result.profiles.map(p=>({id:p.id,draws:[p.off.calls,p.on.calls],sceneryTriangles:p.on.sceneryTriangles,finishLabels:p.finishLabels,observedRenderMs:p.observedRenderMs})),errors},null,2));
  console.log('Presentation Chromium/WebGL qualification '+evidence.status);
}catch(error){if(directory){await mkdir(directory,{recursive:true});await writeFile(directory+'/incomplete.json',JSON.stringify({status:'INCOMPLETE',reason:error.message,sourceSHA256:before},null,2)+'\n');}throw error;}
finally{await browser?.close();server.kill();}
