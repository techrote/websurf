// Reproducible causal-order specimens. Historical v3 output deliberately records
// the defect; current v4 qualification asserts the corrected contract separately.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createSimulation,PHYSICS_VERSION,sampleMotion} from '../simulation.mjs';
import {rotateY} from '../collision.mjs';
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const report={physicsVersion:PHYSICS_VERSION,generated:new Date().toISOString(),scope:'One-tick causal-order specimens with explicit initial velocity; no course-completion or human-feel claim.',sourceSHA256:{},results:[]};
for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs'])report.sourceSHA256[path]=createHash('sha256').update(await readFile(path)).digest('hex');
for(const hz of [66,100])for(const id of ['portal-before-wall','portal-before-bounce','portal-before-void-surface','portal-before-crusher','finish-before-wall','moving-portal-orientation']) {
  const portal=box('teleport','portal',[0,100,-8],[100,100,2],{dest:[1000,100,0],arrival:0,velocityPolicy:'preserve',checkpoint:false}),wall=box('wall','later-wall',[0,100,-40],[100,100,2]);let objects=[portal,wall];
  if(id==='portal-before-bounce')wall.surface='bounce';
  if(id==='portal-before-void-surface')wall.surface='void';
  if(id==='portal-before-crusher')objects=[portal,...[-1,1].map(side=>box('wall','crusher-'+side,[side*25,100,-40],[2,200,160],{motion:{type:'oscillate',axis:[-side,0,0],amplitude:100,period:.5,phase:0,rotation:0}}))];
  if(id==='finish-before-wall')objects=[box('finish','finish',[0,100,-8],[100,100,2]),wall];
  if(id==='moving-portal-orientation'){portal.pos=[0,100,-30];portal.size=[400,200,2];portal.velocityPolicy='rotate';portal.arrival=90;portal.motion={type:'rotate',axis:[0,0,0],amplitude:0,period:2,phase:.125,rotation:360};objects=[portal];}
  const scene={objects,spawn:[0,100,0],yaw:0,killY:-10000},sim=createSimulation(scene,{hz,gravity:0,launch:3500,trace:true});sim.step();const crossing=sim.state.trace.triggers.find(t=>t.id==='portal'||t.id==='finish'),expectedVelocity=id==='moving-portal-orientation'&&crossing?rotateY(crossing.velocity,Math.PI/2-sampleMotion(portal,crossing.time).yaw):[0,0,-3500];
  const laterContacts=crossing?sim.state.trace.contacts.filter(hit=>hit.time>crossing.time+1e-10):[],velocityError=Math.hypot(...sim.state.velocity.map((v,i)=>v-expectedVelocity[i]));
  report.results.push({id,hz,scene,initialVelocity:[0,0,-3500],expected:{velocity:expectedVelocity,terminal:id==='finish-before-wall'?'finish':'teleport',noLaterSourceContacts:true},observed:{position:sim.state.position,velocity:sim.state.velocity,done:sim.state.done,teleports:sim.state.teleports,falls:sim.state.falls,invalid:sim.state.invalid,events:sim.state.events,trace:sim.state.trace},velocityError,laterSourceContacts:laterContacts.length});
  console.log(id,hz+'Hz','teleports',sim.state.teleports,'falls',sim.state.falls,'velocity error',velocityError.toFixed(6),'later contacts',laterContacts.length);
}
await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/trigger-order-v'+PHYSICS_VERSION.split('-').at(-1)+'.json',JSON.stringify(report,null,2)+'\n');
