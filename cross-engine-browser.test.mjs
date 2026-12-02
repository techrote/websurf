import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,firefox} from 'playwright';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {compileCourse,getCourse} from './courses.mjs';
import {createWitnessController} from './tools/witness-controller.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {ReplayRecorder,verifyReplay,captureState,stateFingerprint} from './replay.mjs';

// This observes cross-engine portability; it does not weaken exact replay checks.
const specimens=[];
for(const [id,hz] of [['helix',66],['foundry-ii',66],['tidal-bowl',100]]) {
  const document=getCourse(id),compiled=compileCourse(document),factory=()=>createSimulation(compiled,{hz}),sim=factory();
  const identity=makeRunIdentity({course:document,physicsVersion:PHYSICS_VERSION,hz,settings:{launch:compiled.launch,gravity:800}}),recorder=new ReplayRecorder(identity,{initialState:sim.state}),controller=createWitnessController(document),inputs=[];
  for(let tick=0;tick<hz*60&&!sim.state.done;tick++) {const input=controller.input(sim.state);inputs.push(input);sim.step(input);recorder.record(input,sim.state);controller.observe(sim.state);}
  assert.ok(sim.state.done);assert.equal(sim.state.assisted,false);assert.equal(sim.state.invalid,false);const replay=recorder.finish(sim.state),sameRuntime=verifyReplay(replay,factory,identity);assert.equal(sameRuntime.ok,true,JSON.stringify(sameRuntime));
  specimens.push({id,hz,document,identity,inputs,replay,node:{runtime:process.version,sameRuntime,final:captureState(sim.state),fingerprint:stateFingerprint(sim.state)}});
}
const port=4194,server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']});
const evidence={generated:new Date().toISOString(),scope:'Exact input replay verification across selected cloud runtimes, without WebGL. Observations do not guarantee bit-identical trigonometry on all engines, architectures or future versions. Cross-runtime divergence is rejected, never accepted with tolerance.',physicsVersion:PHYSICS_VERSION,specimens:specimens.map(({id,hz,node})=>({id,hz,node,engines:[]}))};
try {
  await Promise.race([once(server.stdout,'data'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Module probe server unavailable')),10000))]);
  for(const engine of [chromium,firefox]) {
    const browser=await engine.launch(engine===chromium?{headless:true,args:['--disable-gpu','--disable-dev-shm-usage']}:{headless:true,firefoxUserPrefs:{'layers.acceleration.disabled':true,'gfx.webrender.force-disabled':true}});
    try {
      const page=await browser.newPage();await page.goto(`http://127.0.0.1:${port}/lab.html`);await page.waitForSelector('#stats');
      for(const [i,specimen] of specimens.entries()) {
        const result=await page.evaluate(async specimen=>{
          const {createSimulation}=await import('./simulation.mjs'),{compileCourse}=await import('./courses.mjs'),{ReplayRecorder,verifyReplay,captureState,stateFingerprint}=await import('./replay.mjs');
          const factory=()=>createSimulation(compileCourse(specimen.document),{hz:specimen.hz}),sim=factory(),recorder=new ReplayRecorder(specimen.identity,{initialState:sim.state});
          for(const input of specimen.inputs){sim.step(input);recorder.record(input,sim.state);}
          const replay=recorder.finish(sim.state);
          return {sameRuntime:verifyReplay(replay,factory,specimen.identity),nodeReplay:verifyReplay(specimen.replay,factory,specimen.identity),final:captureState(sim.state),fingerprint:stateFingerprint(sim.state)};
        },specimen);
        assert.equal(result.sameRuntime.ok,true,`${engine.name()} ${specimen.id} within-runtime replay`);
        assert.equal(result.final.done,true,`${engine.name()} ${specimen.id} finished`);assert.equal(result.final.falls,0);assert.equal(result.final.assisted,false);assert.equal(result.final.invalid,false);
        const exact=result.fingerprint===specimen.node.fingerprint,positionDelta=Math.hypot(...result.final.position.map((v,j)=>v-specimen.node.final.position[j])),velocityDelta=Math.hypot(...result.final.velocity.map((v,j)=>v-specimen.node.final.velocity[j]));
        if(!exact)assert.equal(result.nodeReplay.ok,false,'Cross-engine state divergence must be rejected');
        evidence.specimens[i].engines.push({engine:engine.name(),version:browser.version(),...result,exactNodeFinalState:exact,finalPositionDelta:positionDelta,finalVelocityDelta:velocityDelta,finishTickMatches:result.final.tick===specimen.node.final.tick&&result.final.done===specimen.node.final.done,crossRuntimeDisposition:result.nodeReplay.ok?'EXACT_VERIFIED':'REJECTED_INCOMPATIBLE'});
        console.log(engine.name(),specimen.id,'same-runtime PASS; Node replay',result.nodeReplay.ok?'EXACT VERIFIED':`REJECTED at tick ${result.nodeReplay.tick}: ${result.nodeReplay.reason}`);
      }
    } finally {await browser.close();}
  }
  await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/cross-engine-replay.json',JSON.stringify(evidence,null,2)+'\n');
} finally {server.kill();}
