// Paired observational timing. Counters/traces/assertions are outside timed steps.
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {cpus,loadavg,platform,arch} from 'node:os';
import {createHash} from 'node:crypto';
import {getCourse,compileCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
import {createWitnessController} from './witness-controller.mjs';
import {createStaticMotionPrototype} from './static-motion-prototype.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),ticks=3000,warmup=300,passes=4;
function statistics(values){const sorted=[...values].sort((a,b)=>a-b),at=p=>sorted[Math.min(sorted.length-1,Math.floor(p*(sorted.length-1)))];return {samples:sorted.length,p50:at(.5),p95:at(.95),p99:at(.99),max:sorted.at(-1),mean:values.reduce((a,b)=>a+b,0)/values.length};}
const prototype=await createStaticMotionPrototype(),report={generated:new Date().toISOString(),physicsVersion:prototype.reference.PHYSICS_VERSION,sourceSHA256:prototype.sourceSHA256,candidateSHA256:prototype.candidateSHA256,scope:'Node cloud observation of a one-line static-pose candidate. Time covers step only, with trace/counters disabled. No device or frame-rate acceptance gate.',environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,loadBefore:loadavg()},method:{ticks,warmup,passes,order:'reference/candidate on even passes, reversed on odd passes',units:'milliseconds per fixed tick'},rows:[],status:'INCOMPLETE'};
try {
  for(const name of ['spillway','pendulum','foundry-ii','stress'])for(const hz of [66,100]) {
    const document=name==='stress'?generateStressCourse('motion-sampling-profile'):getCourse(name),scene=compileCourse(document),recording=prototype.reference.createSimulation(scene,{hz}),inputs=[],resets=[];let controller=name==='stress'?null:createWitnessController(document);
    const input=state=>controller?controller.input(state):{strafe:1,yaw:state.contact==='SURF'?Math.atan2(state.normal[2],-state.normal[0]):state.yaw};
    for(let i=0;i<ticks;i++){if(recording.state.done||recording.state.falls||recording.state.invalid){recording.reset();resets.push(i);controller=name==='stress'?null:createWitnessController(document);}const value=input(recording.state);inputs.push(value);recording.step(value);controller?.observe(recording.state);}
    const expected=hash(recording.state),resetSet=new Set(resets),row={name,hz,triangles:recording.world.triangles,dynamicRecords:recording.world.dynamicRecords.length,inputSHA256:hash(inputs),resetTicks:resets,expectedFinalSHA256:expected,passes:[],aggregate:{}};const samples={reference:[],candidate:[]};
    for(let pass=0;pass<passes;pass++)for(const version of pass%2?['candidate','reference']:['reference','candidate']) {
      const sim=prototype[version].createSimulation(scene,{hz}),elapsed=[];
      for(let i=0;i<ticks;i++){if(resetSet.has(i))sim.reset();const start=performance.now();sim.step(inputs[i]);const duration=performance.now()-start;if(i>=warmup)elapsed.push(duration);}
      assert.equal(hash(sim.state),expected,version+' final state');samples[version].push(...elapsed);row.passes.push({pass,version,statistics:statistics(elapsed)});
    }
    for(const version of ['reference','candidate'])row.aggregate[version]=statistics(samples[version]);report.rows.push(row);console.log(name+' '+hz+'Hz p50 '+row.aggregate.reference.p50.toFixed(6)+'→'+row.aggregate.candidate.p50.toFixed(6)+' ms; p95 '+row.aggregate.reference.p95.toFixed(6)+'→'+row.aggregate.candidate.p95.toFixed(6)+' ms');
  }
  report.environment.loadAfter=loadavg();report.status='OBSERVED';await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/static-motion-cost.json',JSON.stringify(report,null,2)+'\n');
}finally{await prototype.dispose();}
