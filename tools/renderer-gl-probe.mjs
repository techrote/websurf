import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {rendererEvidenceSource} from './renderer-evidence.mjs';
const port=4276,server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port)},stdio:['ignore','pipe','pipe']});
let browser;
try{
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('exit',()=>reject(Error('Server exited')));});
  browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:480,height:270}}),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.route('**/renderer-gl-qa.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));await page.goto(`http://127.0.0.1:${port}/renderer-gl-qa.html`);
  const result=await page.evaluate(async()=>{
    const{createWorldRenderer}=await import('/render-world.mjs'),{compileCourse}=await import('/courses.mjs'),{createSimulation}=await import('/simulation.mjs'),{normaliseXenoProfile}=await import('/xenofx-profile.mjs');
    const view=createWorldRenderer({pixelRatio:1,antialias:true}),compiled=compileCourse('training-ridge'),sim=createSimulation(compiled),identity=JSON.stringify(sim.state);view.load(compiled);
    const bytes=()=>{const gl=view.renderer.getContext(),data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    view.render(sim.state,{environmentTime:0});const baseline=bytes();
    const profile=normaliseXenoProfile({enabled:true,id:'renderer-gl-qualification',quality:'performance',sky:{family:'nebula'},material:{style:'spectral'},clouds:{density:.3,coverage:.35},volume:{enabled:false}});
    await view.setEnvironment(profile);for(let i=0;i<31;i++){view.render(sim.state,{environmentTime:i/60});await new Promise(requestAnimationFrame);}
    let active=view.stats();for(let i=0;i<40&&active.backend.gpuTiming.available&&active.backend.gpuTiming.pending;i++){await new Promise(requestAnimationFrame);active=view.stats();}
    view.render(sim.state,{environmentTime:.51});const nonUniform=bytes().some((value,index,array)=>index>4&&value!==array[index%4]);
    const histories={before:active.environment.effects.history};await view.setEnvironment({...profile,intensity:.7},{continuous:true});view.render(sim.state,{environmentTime:.55});histories.after=view.stats().environment.effects.history;
    window.glQA={view,sim,profile};const aaActive=active.backend.actualAntialias;
    await view.setEnvironment({...profile,intensity:0});view.render(sim.state,{environmentTime:0});const neutral=bytes(),neutralEqual=neutral.every((value,index)=>value===baseline[index]),disabled=view.stats();
    await view.setEnvironment(profile);view.render(sim.state,{environmentTime:.6});
    return{active,disabled,aaActive,nonUniform,neutralEqual,histories,simulationUnchanged:identity===JSON.stringify(sim.state)};
  });
  assert.equal(result.active.activeBackend,'webgl');assert.equal(result.active.environment.error,'');assert.equal(result.active.environment.effects.failed,false);assert.equal(result.aaActive,true);assert.match(result.active.backend.antialiasMethod,/FXAA/);assert.ok(result.active.calls>5);assert.equal(result.nonUniform,true);assert.equal(result.neutralEqual,true);assert.equal(result.simulationUnchanged,true);assert.equal(result.disabled.backend.postAA,null);
  assert.equal(result.histories.before.resets,result.histories.after.resets);
  if(result.active.backend.gpuTiming.available){assert.ok(result.active.backend.gpuTiming.samples>0);assert.equal(result.active.backend.gpuTiming.latest.submittedGpuSpanMs,null);assert.ok(result.active.backend.gpuTiming.passes.FXAA.samples>0);}
  await mkdir('docs/evidence/xenoscape',{recursive:true});await page.screenshot({path:'docs/evidence/xenoscape/renderer-gl-fxaa.png'});
  assert.deepEqual(errors,[]);await page.evaluate(()=>glQA.view.dispose());
  const evidence={source:await rendererEvidenceSource('tools/renderer-gl-probe.mjs'),scope:'Hosted Linux Chromium/SwiftShader GL shader/AA/timing correctness; not owner hardware performance',browser:browser.version(),result,errors};await writeFile('docs/evidence/xenoscape/renderer-gl-timing.json',JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({status:'pass',aa:result.active.backend.antialiasMethod,gpuTiming:result.active.backend.gpuTiming,neutralEqual:result.neutralEqual},null,2));
}finally{await browser?.close();server.kill();}
