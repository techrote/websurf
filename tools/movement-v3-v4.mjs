// Intentional version-migration observation using frozen ordinary input streams.
// Old PBs/replays remain incompatible; no replay verifier tolerance is changed.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {getCourse,compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const baseline=JSON.parse(await readFile('tests/fixtures/movement-v3-reference.json','utf8'));assert.equal(baseline.physicsVersion,'websurf-surf-renaissance-3');
const report={generated:new Date().toISOString(),referencePhysicsVersion:baseline.physicsVersion,physicsVersion:PHYSICS_VERSION,scope:'All 62 frozen v3 ordinary-input witnesses applied without extension or adaptation to the current solver. Numerical/finish changes are observed explicitly; this does not make old replays compatible or replace current-version input-only course qualification.',referenceSourceSHA256:baseline.sourceSHA256,sourceSHA256:{},results:[]};
for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs'])report.sourceSHA256[path]=hash(await readFile(path,'utf8'));
for(const specimen of baseline.specimens) {
  const document=getCourse(specimen.course),compiled=compileCourse(document),label=specimen.course+' '+specimen.hz+' Hz '+specimen.route.join('→');assert.equal(hash(document),specimen.documentSHA256,label+' authored document unchanged');assert.equal(hash(compiled),specimen.compiledGeometrySHA256,label+' compiled geometry unchanged');
  const sim=createSimulation(compiled,{hz:specimen.hz,trace:true}),wanted=new Map(specimen.checkpoints.map(state=>[state.tick,state])),inputHash=createHash('sha256'),observations=[],events=[];let totalInputs=0;
  for(const [forward,strafe,jump,yaw,pitch,count] of specimen.inputRuns)for(let i=0;i<count;i++) {
    inputHash.update(JSON.stringify([forward,strafe,jump,yaw,pitch])+'\n');totalInputs++;
    if(sim.state.done||sim.state.falls||sim.state.invalid)continue;
    sim.step({forward,strafe,jump,yaw,pitch});assert.ok(sim.state.position.every(Number.isFinite)&&sim.state.velocity.every(Number.isFinite),label+' finite state');events.push(...sim.state.events);
    const previous=wanted.get(sim.state.tick);if(previous)observations.push({tick:sim.state.tick,positionDistance:Math.hypot(...sim.state.position.map((v,j)=>v-previous.position[j])),velocityDistance:Math.hypot(...sim.state.velocity.map((v,j)=>v-previous.velocity[j])),contactChanged:sim.state.contact!==previous.contact,referenceDone:previous.done,done:sim.state.done});
  }
  assert.equal(totalInputs,specimen.ticks);assert.equal(inputHash.digest('hex'),specimen.inputSHA256,label+' frozen input integrity');
  const referenceFinal=specimen.checkpoints.at(-1),clean=sim.state.done&&!sim.state.falls&&!sim.state.assisted&&!sim.state.invalid,timeline=list=>list.map(event=>[event.type,event.id,event.tick]);
  const result={course:specimen.course,hz:specimen.hz,route:specimen.route,referenceTicks:specimen.ticks,ticks:sim.state.tick,finish:sim.state.done,clean,falls:sim.state.falls,invalid:sim.state.invalid,finishTickDelta:sim.state.done?sim.state.tick-specimen.ticks:null,eventTimelineSame:JSON.stringify(timeline(events))===JSON.stringify(timeline(specimen.events)),referenceEvents:specimen.events,events,peakCheckpointPositionDistance:Math.max(0,...observations.map(o=>o.positionDistance)),peakCheckpointVelocityDistance:Math.max(0,...observations.map(o=>o.velocityDistance)),finalPositionDistance:Math.hypot(...sim.state.position.map((v,j)=>v-referenceFinal.position[j])),finalVelocityDistance:Math.hypot(...sim.state.velocity.map((v,j)=>v-referenceFinal.velocity[j])),referenceCheckpoints:specimen.checkpoints.length,comparedCheckpoints:observations.length,observations,inputSHA256:specimen.inputSHA256,courseSHA256:specimen.documentSHA256};report.results.push(result);
  console.log(clean?'CLEAN':'CHANGED',label,result.finishTickDelta===null?'not finished':result.finishTickDelta+' tick delta',result.peakCheckpointPositionDistance.toFixed(4)+' peak sampled position delta');
}
report.summary={witnesses:report.results.length,clean:report.results.filter(r=>r.clean).length,unchangedFinishTick:report.results.filter(r=>r.finishTickDelta===0).length,unchangedEventTimeline:report.results.filter(r=>r.eventTimelineSame).length,peakCheckpointPositionDistance:Math.max(...report.results.map(r=>r.peakCheckpointPositionDistance)),peakCheckpointVelocityDistance:Math.max(...report.results.map(r=>r.peakCheckpointVelocityDistance))};report.status='OBSERVED';await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/movement-v3-v4-comparison.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary));
