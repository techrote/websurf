import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {experimentalCourses} from '../experimental-courses.mjs';
import {compileCourse} from '../courses.mjs';
import {stageFrame,stageFaceGeometry} from '../scene-compiler.mjs';
import {rampPoint} from '../scene-objects.mjs';
import {createSimulation,PHYSICS_VERSION,PLAYER_CLEARANCE} from '../simulation.mjs';
import {createRoutePursuit} from './route-pursuit.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const authoritative=state=>{const {trace,...rest}=state;return rest;};

/** Qualification-only controller and counterfactual. No position, velocity,
 * trigger or completion state is injected into either simulation. */
export function qualifySpringwell(document,hz) {
  const compiled=compileCourse(document),simulation=createSimulation(compiled,{hz,trace:true});
  const route=[0,1,2,3],settings={lookahead:600,faceFraction:.25,side:1};
  const controller=createRoutePursuit(document,route,settings),inputs=[],splits=[],bounces=[],contacts=[],contacted=new Set();
  const entry=stageFrame(document.stages[1],document.theme,document.stageProperties[1],0),a=entry.crossYaw*Math.PI/180;
  const forward=[-Math.sin(a),0,-Math.cos(a)],right=[Math.cos(a),0,-Math.sin(a)],dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
  const entryDistance=position=>dot(position.map((value,i)=>value-entry.center[i]),forward);
  let entryClearance=null,traceOmitted=0,peakSpeed=0,peakAfterBounce=-Infinity;
  for(let tick=0;tick<hz*40&&!simulation.state.done&&!simulation.state.falls&&!simulation.state.invalid;tick++) {
    const before=simulation.state.position.slice(),input=controller.input(simulation.state);inputs.push(input);simulation.step(input);
    const state=simulation.state;peakSpeed=Math.max(peakSpeed,Math.hypot(...state.velocity));traceOmitted+=Object.values(state.trace.omitted).reduce((sum,value)=>sum+value,0);
    for(const event of state.events)if(event.type==='split')splits.push({id:event.id,tick:event.tick});
    for(const contact of state.trace.contacts) {
      if(contact.response==='bounce')bounces.push({tick:contact.tick,id:contact.id,position:contact.position,normal:contact.normal,incoming:contact.incoming,outgoing:contact.outgoing});
      const match=/^stage:(\d+):/.exec(contact.id);if(match&&!contacted.has(Number(match[1]))){contacted.add(Number(match[1]));contacts.push({stage:Number(match[1]),tick:contact.tick,position:contact.position,incoming:contact.incoming});}
    }
    if(bounces.length)peakAfterBounce=Math.max(peakAfterBounce,state.position[1]);
    if(entryClearance===null&&entryDistance(before)<0&&entryDistance(state.position)>=0) {
      const fraction=-entryDistance(before)/(entryDistance(state.position)-entryDistance(before));
      const position=before.map((value,i)=>value+(state.position[i]-value)*fraction),lateral=dot(position.map((value,i)=>value-entry.center[i]),right);
      const surface=rampPoint(stageFaceGeometry(document.stages[1],document.theme,document.stageProperties[1],lateral<=0?1:-1),Math.abs(lateral)/entry.width,0);
      entryClearance={tick:state.tick,lateral,withinWidth:Math.abs(lateral)<entry.width,footHeight:position[1]-PLAYER_CLEARANCE,surfaceHeight:surface[1],margin:position[1]-PLAYER_CLEARANCE-surface[1]};
    }
  }
  const state=simulation.state,label=document.id+' '+hz+' Hz';
  assert.equal(state.done,true,label+' finishes');assert.equal(state.falls,0);assert.equal(state.assisted,false);assert.equal(state.invalid,false);assert.equal(state.teleports,0);assert.equal(traceOmitted,0);
  assert.deepEqual([...contacted],route,label+' physically contacts every authored stage');
  assert.deepEqual(splits.map(event=>event.id),route.map(stage=>'stage:'+stage+':split'));
  assert.equal(bounces.length,1,label+' one consequential bounce');assert.equal(bounces[0].id,'object:springwell-bounce');assert.ok(bounces[0].outgoing[1]>1000);
  assert.ok(entryClearance?.withinWidth&&entryClearance.margin>40,label+' reaches raised entry from above');

  const replay=createSimulation(compiled,{hz});for(const input of inputs)replay.step(input);
  assert.deepEqual(authoritative(replay.state),authoritative(state),label+' input replay reproduces authoritative state');
  const controlDocument=structuredClone(document);controlDocument.objects.find(object=>object.id==='springwell-bounce').surface='grip';
  const controlCompiled=compileCourse(controlDocument),surfaceOnly=structuredClone(compiled);
  surfaceOnly.objects.find(object=>object.id==='object:springwell-bounce').surface='grip';
  assert.deepEqual(controlCompiled,surfaceOnly,'counterfactual changes only one physical surface; geometry, spawn, triggers and settings are identical');
  const control=createSimulation(controlCompiled,{hz}),controlSplits=[];let controlPeak=-Infinity;
  for(const input of inputs) {
    control.step(input);
    for(const event of control.state.events)if(event.type==='split')controlSplits.push(event.id);
    if(control.state.tick>=bounces[0].tick)controlPeak=Math.max(controlPeak,control.state.position[1]);
  }
  assert.equal(control.state.done,false,label+' exact input sequence does not finish without the bounce');assert.equal(control.state.invalid,false);assert.ok(controlPeak<100,'control remains below the elevated return');assert.deepEqual(controlSplits,['stage:0:split']);
  return {course:document.id,hz,physicsVersion:PHYSICS_VERSION,controller:settings,route,ticks:state.tick,seconds:state.time,simulationUnassisted:true,rankedEligible:false,falls:0,invalid:false,teleports:0,splits,contacts,bounces,entryClearance,peakSpeed,peakAfterBounce,traceOmitted,courseSHA256:hash(document),inputSHA256:hash(inputs),finalStateSHA256:hash(authoritative(state)),replayStateExact:true,control:{change:'springwell-bounce surface: bounce → grip',inputSequenceExact:true,geometryAndSettingsExact:true,ticks:control.state.tick,finished:false,falls:control.state.falls,invalid:control.state.invalid,splits:controlSplits,peakHeightAfterImpact:controlPeak,finalPosition:control.state.position,finalStateSHA256:hash(authoritative(control.state))}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const document=experimentalCourses.find(course=>course.id==='springwell'),results=[66,100].map(hz=>qualifySpringwell(document,hz));
  const report={version:1,at:new Date().toISOString(),status:'PASS',physicsVersion:PHYSICS_VERSION,scope:'An ordinary-input witness and exact-input control for the authored LAB relay. This establishes the bounce mechanism in these two bounded specimens. It does not prove global impossibility without the mechanism, human completion, subjective feel or owner-device performance.',results};
  await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/springwell-relay.json',JSON.stringify(report,null,2)+'\n');
  for(const result of results)console.log('Springwell PASS',result.hz+' Hz',result.ticks+' ticks','entry margin '+result.entryClearance.margin.toFixed(1),'same-input grip control stays in well');
}
