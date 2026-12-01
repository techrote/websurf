import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {courses,getCourse,compileCourse} from '../courses.mjs';
import {createWitnessController} from './witness-controller.mjs';

const evidence={physicsVersion:PHYSICS_VERSION,scope:'Synthetic input-only route reachability using the actual fixed-tick movement and collision. No state injection, finish injection or hidden teleports. This is not human play, subjective feel, latency, visual quality or owner acceptance.',controllerNotes:'Normal-feedback strafing on seven courses; finite lookahead/tangent steering on Helix; forward channel steering in the true U-shaped Tidal Bowl. World teleports remain authored gameplay objects. Both tick rates have independent results.',results:[]};
for(const hz of [66,100])for(const course of courses.filter(c=>!c.legacy)) {
  const document=getCourse(course.id),sim=createSimulation(compileCourse(document),{hz}),controller=createWitnessController(document),inputHash=createHash('sha256');
  let contacts=0,candidateTotal=0,candidatePeak=0,speedPeak=0,stepMs=0;const route=[],splits=[];
  for(let tick=0;tick<hz*60&&!sim.state.done;tick++) {
    const input=controller.input(sim.state);inputHash.update(JSON.stringify(input)+'\n');const start=performance.now();sim.step(input);stepMs+=performance.now()-start;controller.observe(sim.state);
    contacts+=sim.state.metrics.contacts;candidateTotal+=sim.state.metrics.candidates;candidatePeak=Math.max(candidatePeak,sim.state.metrics.candidates);speedPeak=Math.max(speedPeak,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));
    for(const event of sim.state.events){if(event.type==='teleport')route.push(event.targetStage);if(event.type==='split')splits.push({id:event.id,tick:event.tick});}
  }
  assert.equal(sim.state.done,true,`${course.id} ${hz} Hz finish`);assert.equal(sim.state.falls,0,`${course.id} ${hz} Hz no fall`);assert.equal(sim.state.assisted,false);assert.equal(sim.state.invalid,false);
  evidence.results.push({course:course.id,name:course.name,hz,mode:course.mode,controller:course.id==='helix'?'tangent-lookahead':course.id==='tidal-bowl'?'channel-forward':'contact-normal-feedback',finish:true,ticks:sim.state.tick,seconds:sim.state.time,falls:sim.state.falls,assisted:sim.state.assisted,invalid:sim.state.invalid,teleports:sim.state.teleports,route,splits,peakSpeed:speedPeak,contacts,candidatePeak,candidateMean:candidateTotal/sim.state.tick,hostNodeMeanSimulationMs:stepMs/sim.state.tick,courseSHA256:createHash('sha256').update(JSON.stringify(document)).digest('hex'),inputSHA256:inputHash.digest('hex'),finalStateSHA256:createHash('sha256').update(JSON.stringify(sim.state)).digest('hex')});
  console.log('PASS',course.id,hz+'Hz',sim.state.tick+' ticks',sim.state.teleports+' authored teleports');
}
await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/course-movement-witnesses.json',JSON.stringify(evidence,null,2)+'\n');console.log('All 18 new-course route witnesses PASS');
