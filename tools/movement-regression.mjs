// Compare current movement with preserved, ordinary v2 input streams. This is an
// intentional physics-version migration specimen, not a portable replay import.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {getCourse,compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const baseline=JSON.parse(await readFile('tests/fixtures/movement-v2-reference.json','utf8'));
assert.equal(baseline.physicsVersion,'websurf-surf-renaissance-2');
const report={generated:new Date().toISOString(),referencePhysicsVersion:baseline.physicsVersion,physicsVersion:PHYSICS_VERSION,scope:'Exactly the preserved v2 ordinary inputs applied to the current authoritative simulation, with the unchanged authored course. This compares an intentional movement-version change; it does not declare old PBs or replays compatible.',referenceSourceSHA256:baseline.sourceSHA256,sourceSHA256:{},results:[]};
for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs'])report.sourceSHA256[path]=hash(await readFile(path,'utf8'));
for(const specimen of baseline.specimens) {
  const document=getCourse(specimen.course),label=specimen.course+' '+specimen.hz+' Hz';
  assert.equal(hash(document),specimen.documentSHA256,label+' authored course unchanged');assert.equal(hash(specimen.inputs),specimen.inputSHA256,label+' frozen input integrity');
  const sim=createSimulation(compileCourse(document),{hz:specimen.hz}),wanted=new Map(specimen.checkpoints.map(s=>[s.tick,s])),observations=[],events=[];
  for(const [forward,strafe,jump,yaw,pitch] of specimen.inputs) {
    if(sim.state.done)break;
    sim.step({forward,strafe,jump,yaw,pitch});assert.equal(sim.state.invalid,false,label+' valid at tick '+sim.state.tick);assert.equal(sim.state.falls,0,label+' no fall at tick '+sim.state.tick);assert.ok(sim.state.position.every(Number.isFinite)&&sim.state.velocity.every(Number.isFinite),label+' finite state');events.push(...sim.state.events);
    const prior=wanted.get(sim.state.tick);if(prior)observations.push({tick:sim.state.tick,positionDistance:Math.hypot(...sim.state.position.map((v,i)=>v-prior.position[i])),velocityDistance:Math.hypot(...sim.state.velocity.map((v,i)=>v-prior.velocity[i])),contactChanged:sim.state.contact!==prior.contact});
  }
  assert.equal(sim.state.done,true,label+' finish within preserved input duration');assert.equal(sim.state.assisted,false,label+' no assistance');
  const prior=specimen.checkpoints.at(-1),result={course:specimen.course,hz:specimen.hz,referenceTicks:specimen.ticks,ticks:sim.state.tick,finishTickDelta:sim.state.tick-specimen.ticks,finishTimeDelta:sim.state.time-specimen.seconds,clean:true,referenceCheckpoints:specimen.checkpoints.length,comparedCheckpoints:observations.length,peakCheckpointPositionDistance:Math.max(0,...observations.map(o=>o.positionDistance)),peakCheckpointVelocityDistance:Math.max(0,...observations.map(o=>o.velocityDistance)),contactChangeSamples:observations.filter(o=>o.contactChanged).map(o=>o.tick),finalPositionDistance:Math.hypot(...sim.state.position.map((v,i)=>v-prior.position[i])),courseSHA256:specimen.documentSHA256,inputSHA256:specimen.inputSHA256,referenceEvents:specimen.events,events,observations};
  report.results.push(result);console.log('PASS',label,'same inputs finish clean;',result.finishTickDelta+' tick change,',result.peakCheckpointPositionDistance.toExponential(3)+' peak checkpoint position delta');
}
report.status='PASS';await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/movement-v2-v'+PHYSICS_VERSION.split('-').at(-1)+'-comparison.json',JSON.stringify(report,null,2)+'\n');
