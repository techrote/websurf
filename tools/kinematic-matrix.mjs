// Reconstructed research runner after the executor reset; reports are regenerated.
// Finer motion subdivision is a reference experiment, not a replacement physics mode.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createSimulation,PHYSICS_VERSION,SIMULATION_LIMITS,CONTACT_TRACE_LIMITS} from '../simulation.mjs';
import {KINEMATIC_SPECIMENS,kinematicSpecimen} from './kinematic-specimens.mjs';
const hash=text=>createHash('sha256').update(typeof text==='string'?text:JSON.stringify(text)).digest('hex');
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const phases=[0,.125,.25,.375,.5,.625,.75,.875],speeds=[0,650,1800,3500],rates=[66,100];
function run(factory,specimen) {
  const sim=factory(specimen.scene,specimen.options);sim.setState(specimen.initial);
  const snapshots=[],events=[],contactOrder=[],releases=[],omitted={contacts:0,segments:0,triggers:0},peak={candidates:0,contacts:0,contactPlanes:0,motionSlices:0,speed:0},traceHash=createHash('sha256');
  let firstContact=null,contacts=0,activeRelease=null,causalViolations=0,previousContact=sim.state.contact;
  for(let tick=1;tick<=specimen.hz*specimen.seconds;tick++) {
    sim.step(specimen.input(tick));const state=sim.state;assert.ok(state.position.every(Number.isFinite)&&state.velocity.every(Number.isFinite));traceHash.update(JSON.stringify(state.trace));
    for(const key of ['candidates','contacts','contactPlanes','motionSlices'])peak[key]=Math.max(peak[key],state.metrics[key]);peak.speed=Math.max(peak.speed,Math.hypot(...state.velocity));
    for(const key of Object.keys(omitted))omitted[key]+=state.trace.omitted[key];
    for(const event of state.events)events.push(structuredClone(event));
    for(const contact of state.trace.contacts) {
      contacts++;if(contactOrder.at(-1)!==contact.id)contactOrder.push(contact.id);
      if(!firstContact){const relative=contact.incoming.map((v,i)=>v-contact.bodyVelocity[i]),normalSpeed=dot(relative,contact.normal);firstContact={...structuredClone(contact),relativeNormalSpeed:normalSpeed,relativeTangentSpeed:Math.sqrt(Math.max(0,dot(relative,relative)-normalSpeed**2))};}
    }
    const terminal=state.trace.triggers.find(hit=>['teleport','finish','void'].includes(hit.kind));if(terminal)causalViolations+=state.trace.contacts.filter(hit=>hit.time>terminal.time+1e-10).length;
    const uninterrupted=state.contact==='AIR'&&!state.trace.contacts.length&&!state.events.some(event=>['boost','teleport','recover','fall'].includes(event.type));
    if(activeRelease&&uninterrupted){activeRelease.endTick=tick;activeRelease.maxHorizontalDrift=Math.max(activeRelease.maxHorizontalDrift,Math.hypot(state.velocity[0]-activeRelease.velocity[0],state.velocity[2]-activeRelease.velocity[2]));}else activeRelease=null;
    if(previousContact==='GROUND'&&state.contact==='AIR') {activeRelease={tick,endTick:tick,reason:state.events.some(event=>event.type==='jump')?'jump':'edge-or-contact-loss',position:[...state.position],velocity:[...state.velocity],maxHorizontalDrift:0};releases.push(activeRelease);}
    previousContact=state.contact;snapshots.push({tick:state.tick,position:[...state.position],velocity:[...state.velocity]});
    if(state.invalid||state.falls||state.done)break;
  }
  const final=structuredClone(sim.state);delete final.trace;
  const outcome=final.invalid?'rejected':final.falls?'recovered':final.teleports?'portal-handoff':contacts?'contact-observed':'no-contact-observed';
  return {summary:{specimen:specimen.id,hz:specimen.hz,phase:specimen.phase,requestedSpeed:specimen.speed,requestedWindowSeconds:specimen.seconds,observedTicks:final.tick,observedSeconds:final.time,initialComponentLimitExceeded:specimen.initialComponentLimitExceeded,outcome,reason:final.invalid||null,contacts,contactOrder,firstContact,events,releases,peak,omitted,causalViolations,final,stateSHA256:hash(final),traceSHA256:traceHash.digest('hex')},snapshots};
}
function compare(a,b) {
  const shared=Math.min(a.snapshots.length,b.snapshots.length);let maxPosition=0,maxVelocity=0;
  for(let i=0;i<shared;i++){assert.equal(a.snapshots[i].tick,b.snapshots[i].tick);maxPosition=Math.max(maxPosition,distance(a.snapshots[i].position,b.snapshots[i].position));maxVelocity=Math.max(maxVelocity,distance(a.snapshots[i].velocity,b.snapshots[i].velocity));}
  const sameWindow=a.summary.observedTicks===b.summary.observedTicks,eventOrder=s=>s.events.map(e=>[e.type,e.id]),eventTicks=s=>s.events.map(e=>[e.type,e.id,e.tick]);
  return {commonTicks:shared,sameObservedWindow:sameWindow,maxPosition,maxVelocity,finalPosition:sameWindow?distance(a.summary.final.position,b.summary.final.position):null,finalVelocity:sameWindow?distance(a.summary.final.velocity,b.summary.final.velocity):null,firstContactTimeDelta:a.summary.firstContact&&b.summary.firstContact?a.summary.firstContact.time-b.summary.firstContact.time:null,sameOutcome:a.summary.outcome===b.summary.outcome&&a.summary.reason===b.summary.reason,sameEventOrder:JSON.stringify(eventOrder(a.summary))===JSON.stringify(eventOrder(b.summary)),sameEventTicks:JSON.stringify(eventTicks(a.summary))===JSON.stringify(eventTicks(b.summary)),sameContactOrder:JSON.stringify(a.summary.contactOrder)===JSON.stringify(b.summary.contactOrder)};
}
function replaceOnce(source,from,to){assert.equal(source.split(from).length,2,'Reference patch anchor: '+from);return source.replace(from,to);}
const directory=await mkdtemp(join(tmpdir(),'websurf-kinematic-reference-')),sourceSHA256={},source={};
try {
  for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs']){source[path]=await readFile(new URL('../'+path,import.meta.url),'utf8');sourceSHA256[path]=hash(source[path]);}
  const references=[];
  for(const configuration of [{name:'fine-a',rotationSliceDegrees:.125,maxMotionChordError:.001,maxMotionSlices:256},{name:'fine-b',rotationSliceDegrees:.0625,maxMotionChordError:.00025,maxMotionSlices:512}]) {
    const path=join(directory,configuration.name);await mkdir(path);const hashes={};
    for(const filename of Object.keys(source)) {
      let text=source[filename];if(filename==='simulation.mjs'){
        text=replaceOnce(text,'maxMotionSlices:8,rotationSliceDegrees:2,maxMotionChordError:.25',`maxMotionSlices:${configuration.maxMotionSlices},rotationSliceDegrees:${configuration.rotationSliceDegrees},maxMotionChordError:${configuration.maxMotionChordError}`);
        text=replaceOnce(text,'CONTACT_TRACE_LIMITS = Object.freeze({contacts:256,segments:128,triggers:256})','CONTACT_TRACE_LIMITS = Object.freeze({contacts:4096,segments:4096,triggers:4096})');
        text=replaceOnce(text,`export const PHYSICS_VERSION = '${PHYSICS_VERSION}';`,`export const PHYSICS_VERSION = '${PHYSICS_VERSION}-motion-reference-${configuration.name}';`);
      }
      hashes[filename]=hash(text);await writeFile(join(path,filename),text);
    }
    const module=await import(pathToFileURL(join(path,'simulation.mjs')).href);references.push({configuration,sourceSHA256:hashes,createSimulation:module.createSimulation});
  }
  const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,node:process.version,sourceSHA256,productionLimits:SIMULATION_LIMITS,productionTraceLimits:CONTACT_TRACE_LIMITS,scope:'Initialized one-second phase/velocity research, stopping at first invalid state, recovery or finish. Not an input-only playable-course claim. Finer references keep the gameplay tick rate and only refine kinematic subdivision.',axes:{specimens:KINEMATIC_SPECIMENS,rates,phases,requestedSpeeds:speeds},references:references.map(({configuration,sourceSHA256})=>({configuration,sourceSHA256})),production:[],comparisons:[],status:'OBSERVED'};
  for(const id of KINEMATIC_SPECIMENS)for(const hz of rates)for(const phase of phases)for(const speed of speeds)report.production.push(run(createSimulation,kinematicSpecimen(id,{hz,phase,speed})).summary);
  const selected=[];for(const id of KINEMATIC_SPECIMENS)for(const hz of rates)selected.push({id,hz,phase:.125,speed:1800});
  for(const id of ['rotating-thin-bar','rotating-ramp'])for(const hz of rates)for(const phase of [0,.375])selected.push({id,hz,phase,speed:3500});
  for(const parameters of selected) {
    const specimen=kinematicSpecimen(parameters.id,parameters),production=run(createSimulation,specimen),again=run(createSimulation,specimen);assert.deepEqual(production,again,'Production initialized replay must repeat exactly');
    const fineA=run(references[0].createSimulation,specimen),fineB=run(references[1].createSimulation,specimen),productionToFineA=compare(production,fineA),fineAToFineB=compare(fineA,fineB);
    let classification='same-observed-topology';
    if(production.summary.reason)classification='production-rejected:'+production.summary.reason;
    else if(fineA.summary.reason||fineB.summary.reason)classification='reference-rejected';
    else if([production,fineA,fineB].some(result=>Object.values(result.summary.omitted).some(Boolean)))classification='trace-incomplete';
    else if(!fineAToFineB.sameOutcome||!fineAToFineB.sameEventOrder||!fineAToFineB.sameContactOrder)classification='fine-reference-topology-not-stable';
    else if(!productionToFineA.sameOutcome||!productionToFineA.sameEventOrder||!productionToFineA.sameContactOrder)classification='production/reference-topology-difference';
    report.comparisons.push({...parameters,classification,production:production.summary,fineA:fineA.summary,fineB:fineB.summary,productionToFineA,fineAToFineB});
  }
  const counts=key=>report.production.reduce((result,row)=>(result[row[key]??'none']=(result[row[key]??'none']||0)+1,result),{});
  report.summary={cases:report.production.length,outcomes:counts('outcome'),reasons:counts('reason'),selectedComparisons:report.comparisons.length,classifications:report.comparisons.reduce((r,row)=>(r[row.classification]=(r[row.classification]||0)+1,r),{}),releaseWindows:report.production.reduce((sum,row)=>sum+row.releases.length,0),releaseMaxHorizontalDrift:Math.max(0,...report.production.flatMap(row=>row.releases.map(release=>release.maxHorizontalDrift))),initialComponentLimitCases:report.production.filter(row=>row.initialComponentLimitExceeded).length,causalViolations:report.production.reduce((sum,row)=>sum+row.causalViolations,0),traceOmissions:report.production.reduce((sum,row)=>sum+Object.values(row.omitted).reduce((a,b)=>a+b,0),0)};
  assert.equal(report.production.length,512);assert.equal(report.comparisons.length,24);assert.equal(report.summary.causalViolations,0,'Source contacts cannot follow a terminal crossing');
  const destination=new URL('../docs/evidence/',import.meta.url);await mkdir(destination,{recursive:true});await writeFile(new URL('kinematic-matrix-v4.json',destination),JSON.stringify(report,null,2)+'\n');
  const columns=['physicsVersion','specimen','hz','phase','requestedSpeed','requestedWindowSeconds','observedTicks','observedSeconds','initialComponentLimitExceeded','outcome','reason','contacts','firstContactTime','firstContactNormalSpeed','firstContactTangentSpeed','peakCandidates','peakContactPlanes','peakMotionSlices','stateSHA256','traceSHA256'];
  const csv=[columns.join(','),...report.production.map(row=>{const values={...row,physicsVersion:PHYSICS_VERSION,firstContactTime:row.firstContact?.time,firstContactNormalSpeed:row.firstContact?.relativeNormalSpeed,firstContactTangentSpeed:row.firstContact?.relativeTangentSpeed,peakCandidates:row.peak.candidates,peakContactPlanes:row.peak.contactPlanes,peakMotionSlices:row.peak.motionSlices};return columns.map(key=>JSON.stringify(values[key]??'')).join(',');})].join('\n')+'\n';
  await writeFile(new URL('kinematic-matrix-v4.csv',destination),csv);console.log('Kinematic matrix observed '+JSON.stringify(report.summary));
} finally {await rm(directory,{recursive:true,force:true});}
