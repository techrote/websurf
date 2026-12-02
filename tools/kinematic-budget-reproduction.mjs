// Bounded initialized reproductions of declared v4 motion limits. No core changes.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createSimulation,sampleMotion,PHYSICS_VERSION,PLAYER_CLEARANCE} from '../simulation.mjs';
import {rotateY,sub,add,dot,sweepBox} from '../collision.mjs';
import {kinematicSpecimen} from './kinematic-specimens.mjs';
function localPoint(point,object,time) {const pose=sampleMotion(object,time);return rotateY(sub(add(pose.pivot,rotateY(sub(sub(point,pose.offset),pose.pivot),-pose.yaw)),object.pos),-(object.yaw||0)*Math.PI/180);}
function inspect(point,object,time) {const local=localPoint(point,object,time),half=object.size.map(value=>value/2+PLAYER_CLEARANCE),gaps=half.map((value,i)=>value-Math.abs(local[i]));return {time,local,half,gaps,minimumGap:Math.min(...gaps),strictlyInside:gaps.every(value=>value>0)};}
function inspectSegment(segment,object) {
  const a=localPoint(segment.a,object,segment.t0),b=localPoint(segment.b,object,segment.t1),half=object.size.map(value=>value/2+PLAYER_CLEARANCE),hit=sweepBox(a,b,half),direction=sub(b,a),point=hit?a.map((value,i)=>value+direction[i]*hit.enter):null;
  let candidateResponse=null;
  if(hit&&hit.axis>=0&&segment.t1>segment.t0) {
    const time=segment.t0+(segment.t1-segment.t0)*hit.enter,worldPoint=segment.a.map((value,i)=>value+(segment.b[i]-value)*hit.enter),pose=sampleMotion(object,time),radius=sub(worldPoint,add(pose.pivot,pose.offset)),body=add(pose.velocity,[pose.angularVelocity*radius[2],0,-pose.angularVelocity*radius[0]]),normal=[0,0,0];normal[hit.axis]=hit.sign;
    const worldNormal=rotateY(normal,(object.yaw||0)*Math.PI/180+pose.yaw),velocity=sub(segment.b,segment.a).map(value=>value/(segment.t1-segment.t0)),relativeNormalSpeed=dot(sub(velocity,body),worldNormal);
    candidateResponse={time,worldPoint,velocity,bodyVelocity:body,normal:worldNormal,relativeNormalSpeed,separatingFilterRejects:relativeNormalSpeed>=-1e-7,actualBox:inspect(worldPoint,object,time)};
  }
  return {segment,a,b,half,hit,localChordHit:point,candidateResponse,grazingAxes:point?point.flatMap((value,i)=>Math.abs(Math.abs(value)-half[i])<=1e-8&&Math.sign(value)*direction[i]>=-1e-9?[i]:[]):[],actualEnd:inspect(segment.b,object,segment.t1)};
}
const cases=[];
for(const hz of [66,100])for(const spec of [{id:'rotating-thin-bar',phase:.125,speed:1800},{id:'bar-before-portal',phase:.375,speed:650}]) {
  const specimen=kinematicSpecimen(spec.id,{...spec,hz}),sim=createSimulation(specimen.scene,specimen.options),object=specimen.scene.objects.find(item=>item.id==='thin-bar'),history=[];sim.setState(specimen.initial);
  while(!sim.state.invalid&&!sim.state.falls&&!sim.state.done&&sim.state.tick<hz) {const before=structuredClone(sim.state);sim.step(specimen.input(sim.state.tick+1));history.push({before,after:structuredClone(sim.state)});if(history.length>3)history.shift();}
  assert.ok(sim.state.invalid,'Named reproduction must reach its observed bounded rejection');
  const inspected=history.map(({before,after})=>({tick:after.tick,start:inspect(before.position,object,before.time),end:inspect(after.position,object,after.time),contacts:after.trace.contacts.map(contact=>({...contact,actualBox:inspect(contact.position,object,contact.time)})),segments:after.trace.segments.map(segment=>inspectSegment(segment,object))}));
  cases.push({id:spec.id,hz,phase:spec.phase,requestedSpeed:spec.speed,scene:specimen.scene,initial:specimen.initial,options:specimen.options,invalid:sim.state.invalid,tick:sim.state.tick,history,inspected});
}
const sourceSHA256={};for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs'])sourceSHA256[path]=createHash('sha256').update(await readFile(new URL('../'+path,import.meta.url),'utf8')).digest('hex');
const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,sourceSHA256,status:'REPRODUCED',scope:'Initialized diagnostic states, not ordinary-input course witnesses. The final three ticks and exact local-frame box sweeps are retained to distinguish budget exhaustion from later start-of-tick penetration.',cases};
await mkdir(new URL('../docs/evidence/',import.meta.url),{recursive:true});await writeFile(new URL('../docs/evidence/kinematic-budget-reproduction-v4.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(cases.map(row=>({id:row.id,hz:row.hz,tick:row.tick,invalid:row.invalid,previousEndMinimumGap:row.inspected.at(-2)?.end.minimumGap,contacts:row.inspected.at(-1).contacts.length}))));
