// Work-count observation in an isolated exact-output copy; no elapsed-time claim.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {compileCourse,getCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
import {createWitnessController} from './witness-controller.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
function once(source,from,to){assert.equal(source.split(from).length,2,'Profile patch anchor: '+from);return source.replace(from,to);}
const instrumentation=`
let motionObservation=null;
export function beginMotionObservation(){motionObservation={calls:0,staticCalls:0,dynamicCalls:0,unusedStaticTriangleCalls:0,staticObjects:new Set(),dynamicTimes:new Map()};}
function observeMotion(object,time,label){if(!motionObservation)return;const r=motionObservation;r.calls++;if(!object.motion){r.staticCalls++;r.staticObjects.add(object);if(label==='triangle-entry')r.unusedStaticTriangleCalls++;}else{r.dynamicCalls++;let times=r.dynamicTimes.get(object);if(!times){times=new Set();r.dynamicTimes.set(object,times);}times.add(Object.is(time,-0)?'-0':time);}}
export function readMotionObservation(){const r=motionObservation,uniqueDynamic=[...r.dynamicTimes.values()].reduce((sum,times)=>sum+times.size,0);return {calls:r.calls,staticCalls:r.staticCalls,dynamicCalls:r.dynamicCalls,unusedStaticTriangleCalls:r.unusedStaticTriangleCalls,uniqueStaticObjects:r.staticObjects.size,uniqueDynamicTimes:uniqueDynamic,repeatedStatic:r.staticCalls-r.staticObjects.size,repeatedDynamic:r.dynamicCalls-uniqueDynamic};}
`;
const directory=await mkdtemp(join(tmpdir(),'websurf-motion-profile-')),sourceSHA256={},instrumentedSHA256={};
try {
  for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs']){
    const source=await readFile(new URL('../'+path,import.meta.url),'utf8');let text=source;sourceSHA256[path]=hash(source);
    if(path==='simulation.mjs') {text=once(text,'export function sampleMotion(object,time=0) {','export function sampleMotion(object,time=0,label) {\n  observeMotion(object,time,label);');text=once(text,'const p0=sampleMotion(o,t0),p1=sampleMotion(o,t1),','const p0=sampleMotion(o,t0,\'triangle-entry\'),p1=sampleMotion(o,t1,\'triangle-entry\'),');text+=instrumentation;}
    instrumentedSHA256[path]=hash(text);await writeFile(join(directory,path),text);
  }
  const observed=await import(pathToFileURL(join(directory,'simulation.mjs')).href),rows=[];
  for(const name of ['spillway','pendulum','foundry-ii','stress'])for(const hz of [66,100]) {
    const document=name==='stress'?generateStressCourse('motion-sampling-profile'):getCourse(name),scene=compileCourse(document),reference=createSimulation(scene,{hz,trace:true}),sim=observed.createSimulation(scene,{hz,trace:true}),controller=name==='stress'?null:createWitnessController(document),totals={},peaks={};let ticks=0;
    while(ticks<(name==='stress'?1000:3000)&&!reference.state.done&&!reference.state.falls&&!reference.state.invalid){const state=reference.state,input=controller?controller.input(state):{strafe:1,yaw:state.contact==='SURF'?Math.atan2(state.normal[2],-state.normal[0]):state.yaw};observed.beginMotionObservation();reference.step(input);sim.step(input);assert.deepEqual(sim.state,reference.state);controller?.observe(state);const work=observed.readMotionObservation();for(const [key,value] of Object.entries(work)){totals[key]=(totals[key]||0)+value;peaks[key]=Math.max(peaks[key]||0,value);}ticks++;}
    rows.push({name,hz,ticks,done:reference.state.done,falls:reference.state.falls,invalid:reference.state.invalid,triangles:sim.world.triangles,dynamicRecords:sim.world.dynamicRecords.length,exact:true,totals,peaks,finalStateSHA256:hash(JSON.stringify(reference.state))});
  }
  const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,sourceSHA256,instrumentedSHA256,scope:'Count repeated analytic motion samples per fixed tick. Instrumented and ordinary simulation are exact at every tick; instrumentation is not used for timing.',rows,status:'OBSERVED'};await mkdir(new URL('../docs/evidence/',import.meta.url),{recursive:true});await writeFile(new URL('../docs/evidence/motion-sampling-profile.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(rows.map(row=>({name:row.name,hz:row.hz,ticks:row.ticks,calls:row.totals.calls,unusedStaticTriangleCalls:row.totals.unusedStaticTriangleCalls,repeatedDynamic:row.totals.repeatedDynamic,peakUniqueDynamic:row.peaks.uniqueDynamicTimes,exact:row.exact}))));
}finally{await rm(directory,{recursive:true,force:true});}
