import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {makeGrandDescent} from '../xenoscape-grand-descent.mjs';
import {diagnoseCourse} from '../map-schema.mjs';
import {compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {createWitnessController} from './witness-controller.mjs';
import {makeRunIdentity} from '../run-system.mjs';
import {ReplayRecorder,verifyReplayAsync} from '../replay.mjs';
import {makeReplayBundle} from '../replay-session.mjs';
const root='artifacts/grand-descent-four-lane-001';
await mkdir(root,{recursive:true});
const report={status:'RUNNING',commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),physicsVersion:PHYSICS_VERSION,scope:'Research-only ordinary-input reachability and exact replay. No catalogue admission, human playability or visual acceptance. Goal >=120 seconds at both rates, all stage contacts and splits, zero portals, falls, invalid or assisted state.',rows:[]};
const save=()=>writeFile(root+'/qualification.json',JSON.stringify(report,null,2)+'\n');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const configurations=[{lanes:4,grade:.065,width:1000},{lanes:4,grade:.06,width:1000,profile:'shaped'},{lanes:4,grade:.07,width:980},{lanes:4,grade:.055,width:1050,profile:'shaped'},{lanes:4,grade:.06,width:1050,turnDirection:-1},{lanes:4,legs:12,grade:.065,width:1050,profile:'shaped'}];
const guides=[{lookahead:1500,faceFraction:.08,side:1},{lookahead:1500,faceFraction:.08,side:-1},{lookahead:1300,faceFraction:.1,side:1},{lookahead:1100,faceFraction:.1,side:-1},{lookahead:1500,faceFraction:.15,side:1},{lookahead:1300,faceFraction:.15,side:-1}];
function run(document,compiled,guide,hz,record=false){
 const opts={hz,launch:compiled.launch,gravity:800,killY:compiled.killY};
 const sim=createSimulation(compiled,{...opts,trace:true}),route=document.design.routes[0].stages,controller=createWitnessController(document,{route,pursuit:guide});
 const identity=record?makeRunIdentity({course:document,courseId:document.id,physicsVersion:PHYSICS_VERSION,hz,settings:{...opts,numericRuntime:'Grand Descent research Node'}}):null;
 const recorder=record?new ReplayRecorder(identity,{initialState:sim.state}):null,contacts=new Set(),splits=[],inputs=createHash('sha256');let omitted=0,peakSpeed=0;
 while(sim.state.tick<hz*240&&!sim.state.done&&!sim.state.invalid&&!sim.state.falls&&!sim.state.assisted){
  const input=controller.input(sim.state);inputs.update(JSON.stringify(input)+'\n');sim.step(input);controller.observe(sim.state);recorder?.record(input,sim.state);
  for(const hit of sim.state.trace.contacts){const m=/^stage:(\d+):/.exec(hit.id);if(m)contacts.add(Number(m[1]));}
  for(const event of sim.state.events)if(event.type==='split')splits.push(event.id);
  omitted+=Object.values(sim.state.trace.omitted).reduce((a,b)=>a+b,0);
  peakSpeed=Math.max(peakSpeed,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));
 }
 const s=sim.state,expected=route.map(i=>'stage:'+i+':split');
 const passed=s.done&&!s.invalid&&!s.falls&&!s.assisted&&!s.teleports&&!omitted&&JSON.stringify([...contacts])===JSON.stringify(route)&&JSON.stringify(splits)===JSON.stringify(expected);
 const {trace,...final}=s;
 return {result:{hz,passed:Boolean(passed),done:s.done,ticks:s.tick,seconds:s.time,falls:s.falls,invalid:s.invalid,assisted:s.assisted,teleports:s.teleports,omitted,contactedStages:[...contacts],splits,peakSpeed,position:s.position,inputSHA256:inputs.digest('hex'),stateSHA256:hash(final)},recorder,identity,opts,state:s};
}
let best=null,selected=null;
for(const [configurationIndex,config] of configurations.entries()){
 let document,diagnostic;
 try{document=makeGrandDescent(config);diagnostic=diagnoseCourse(document);}catch(error){report.rows.push({configurationIndex,config,error:String(error)});await save();continue;}
 const row={configurationIndex,config,courseSHA256:hash(document),stages:document.stages.length,authoredLength:document.stages.reduce((a,s)=>a+s[4],0),diagnostic:{valid:diagnostic.valid,warnings:diagnostic.warnings,errors:diagnostic.errors,stats:diagnostic.stats},guides:[]};
 report.rows.push(row);console.log(JSON.stringify({configurationIndex,config,stages:row.stages,authoredLength:row.authoredLength,diagnostic:row.diagnostic}));await save();
 if(!diagnostic.valid||diagnostic.warnings.length)continue;
 const compiled=compileCourse(document);
 for(const [guideIndex,guide] of guides.entries()){
  const results=[66,100].map(hz=>run(document,compiled,guide,hz).result);
  const passed=results.every(x=>x.passed),duration=passed?Math.min(...results.map(x=>x.seconds)):0;
  row.guides.push({guideIndex,guide,passed,duration,results});
  console.log(JSON.stringify({configurationIndex,guideIndex,guide,passed,duration,results:results.map(x=>({hz:x.hz,seconds:x.seconds,ticks:x.ticks,falls:x.falls,invalid:x.invalid,lastStage:x.contactedStages.at(-1),splits:x.splits.length}))}));await save();
  if(passed&&(!best||duration>best.duration))best={configurationIndex,guideIndex,config,guide,duration,document};
  if(passed&&duration>=120){selected=best;break;}
 }
 if(selected)break;
}
selected ||=best;
if(selected){
 const {document,guide,config,duration,configurationIndex,guideIndex}=selected,compiled=compileCourse(document);
 report.selected={configurationIndex,guideIndex,config,guide,duration,courseSHA256:hash(document),replays:[]};
 await writeFile(root+'/selected-course.json',JSON.stringify(document,null,2)+'\n');
 for(const hz of [66,100]){
  const recorded=run(document,compiled,guide,hz,true);assert.equal(recorded.result.passed,true);
  const replay=recorded.recorder.finish(recorded.state),verification=await verifyReplayAsync(replay,()=>createSimulation(compiled,recorded.opts),recorded.identity,{schedule:async()=>{}});
  report.selected.replays.push({hz,verified:verification.ok,reason:verification.reason,ticks:replay.ticks,bytes:JSON.stringify(replay).length,...recorded.result});
  if(verification.ok){const bundle=makeReplayBundle({course:document,replay,context:{label:'Research Grand Descent',status:'assisted',source:'Controller demonstration'}});await writeFile(root+'/verified-'+hz+'.json',JSON.stringify(bundle)+'\n');}
  await save();
 }
 report.status=report.selected.replays.every(x=>x.verified)?duration>=120?'PASS':'DURATION_SHORT':'REPLAY_FAIL';
}else report.status='NO_QUALIFIED_GUIDE';
await save();console.log('Grand Descent study',report.status,JSON.stringify(report.selected||null));assert.equal(report.status,'PASS');
