import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {compileCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
const document=generateStressCourse('surf-renaissance-001'),compileStart=performance.now(),compiled=compileCourse(document),compileMs=performance.now()-compileStart;
const evidence={physicsVersion:PHYSICS_VERSION,runtime:process.version,scope:'Cloud-host Node simulation only. No renderer, browser frame-time, input-latency or owner-device claim. Timing has no CI pass threshold.',specimen:{seed:document.generator.seed,stages:document.stages.length,authoredObjects:document.objects.length,compiledObjects:compiled.objects.length,triangles:compiled.objects.reduce((n,o)=>n+(o.triangles?.length||0),0),movingObjects:compiled.objects.filter(o=>o.motion).length,compileMs},rates:[]};
for(const hz of [66,100]) {
  const memoryBefore=process.memoryUsage(),start=performance.now(),sim=createSimulation(compiled,{hz}),initializeMs=performance.now()-start,timings=[];let maxCandidates=0,sumCandidates=0,maxContacts=0;
  for(let tick=0;tick<4000;tick++) {
    const yaw=sim.state.contact==='SURF'?Math.atan2(sim.state.normal[2],-sim.state.normal[0]):sim.state.yaw,t0=performance.now();sim.step({strafe:1,yaw});const elapsed=performance.now()-t0;
    if(tick>=200)timings.push(elapsed);maxCandidates=Math.max(maxCandidates,sim.state.metrics.candidates);sumCandidates+=sim.state.metrics.candidates;maxContacts=Math.max(maxContacts,sim.state.metrics.contacts);
    assert.ok(sim.state.position.every(Number.isFinite));assert.ok(sim.state.velocity.every(Number.isFinite));assert.equal(sim.state.invalid,false);
    if(sim.state.done)sim.reset();
  }
  timings.sort((a,b)=>a-b);const percentile=p=>timings[Math.min(timings.length-1,Math.floor(timings.length*p))],memoryAfter=process.memoryUsage(),meanCandidates=sumCandidates/4000;
  assert.ok(meanCandidates<sim.world.records.length*.1,'Broadphase keeps the sparse stress path below 10% of all solids per tick');
  evidence.rates.push({hz,measuredTicks:timings.length,warmupTicks:200,initializeMs,simulationMs:{mean:timings.reduce((a,b)=>a+b,0)/timings.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:timings.at(-1)},collisions:{records:sim.world.records.length,staticRecords:sim.world.staticRecords.length,dynamicRecords:sim.world.dynamicRecords.length,meanCandidates,maxCandidates,maxContacts,budgetHits:sim.state.metrics.budgetHits},memory:{rssBytes:memoryAfter.rss,heapUsedBytes:memoryAfter.heapUsed,rssDelta:memoryAfter.rss-memoryBefore.rss,heapDelta:memoryAfter.heapUsed-memoryBefore.heapUsed},finite:true,invalid:false});
  console.log('PASS stress',hz+'Hz',evidence.specimen.triangles+' triangles',meanCandidates.toFixed(1)+' average candidates',percentile(.95).toFixed(3)+'ms p95 Node simulation');
}
await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/movement-stress.json',JSON.stringify(evidence,null,2)+'\n');
