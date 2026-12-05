import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {GRAND_PORTFOLIO_IDS,GRAND_PORTFOLIO_GUIDES,makeGrandPortfolioCourse,inspectGrandPortfolio} from '../xenoscape-grand-portfolio.mjs';
import {createOpenValleyGuide} from '../open-valley-guide.mjs';
import {compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {makeRunIdentity} from '../run-system.mjs';
import {ReplayRecorder,verifyReplayAsync} from '../replay.mjs';
import {makeReplayBundle} from '../replay-session.mjs';
const root=process.env.WEBSURF_GRAND_PORTFOLIO_EVIDENCE||'artifacts/grand-portfolio-study';
await mkdir(root,{recursive:true});
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const report={source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),physicsVersion:PHYSICS_VERSION,status:'RUNNING',scope:'Actual Node ordinary-input witnesses; full ordered contact and split sequence, exact recorded replay verification at both rates. No human/visual/physical GPU acceptance.',courses:[]};
const save=()=>writeFile(root+'/qualification.json',JSON.stringify(report,null,2)+'\n');
function run(document,guide,hz,record=false){
 const compiled=compileCourse(document),options={hz,launch:compiled.launch,gravity:800,killY:compiled.killY},sim=createSimulation(compiled,{...options,trace:true}),controller=createOpenValleyGuide(document,guide);
 const identity=record?makeRunIdentity({course:document,courseId:document.id,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime:'Grand portfolio Node'}}):null;
 const recorder=record?new ReplayRecorder(identity,{initialState:sim.state}):null,route=document.design.routes[0].stages,contacts=new Set(),splits=[],inputHash=createHash('sha256');
 let omitted=0,peakSpeed=0,firstUnexpectedContact=null;
 while(sim.state.tick<hz*240&&!sim.state.done&&!sim.state.invalid&&!sim.state.falls&&!sim.state.assisted){
  const input=controller.input(sim.state);sim.step(input);recorder?.record(input,sim.state);inputHash.update(JSON.stringify(input)+'\n');
  for(const hit of sim.state.trace.contacts){const m=/^stage:(\d+):/.exec(hit.id);if(!m)continue;const stage=Number(m[1]);if(!contacts.has(stage)&&stage!==contacts.size&&!firstUnexpectedContact)firstUnexpectedContact={stage,expected:contacts.size,tick:sim.state.tick};contacts.add(stage);}
  for(const e of sim.state.events)if(e.type==='split')splits.push(e.id);
  omitted+=Object.values(sim.state.trace.omitted).reduce((a,b)=>a+b,0);peakSpeed=Math.max(peakSpeed,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));
 }
 const s=sim.state,pass=s.done&&!s.falls&&!s.invalid&&!s.assisted&&!s.teleports&&!omitted&&JSON.stringify([...contacts])===JSON.stringify(route)&&JSON.stringify(splits)===JSON.stringify(route.map(i=>'stage:'+i+':split'))&&s.time>=120;
 return {result:{hz,pass:Boolean(pass),seconds:s.time,ticks:s.tick,done:s.done,falls:s.falls,invalid:s.invalid,assisted:s.assisted,teleports:s.teleports,contacts:[...contacts],splits,omitted,peakSpeed,firstUnexpectedContact,guideStage:controller.stage,inputSHA256:inputHash.digest('hex')},identity,options,compiled,sim,recorder};
}
for(const id of GRAND_PORTFOLIO_IDS){
 const row={id,status:'RUNNING',attempts:[]};report.courses.push(row);
 let doc;try{doc=makeGrandPortfolioCourse(id);row.geometry=inspectGrandPortfolio(doc);row.courseSHA256=sha(doc);row.stages=doc.stages.length;}catch(error){row.status='GEOMETRY_FAIL';row.error=String(error);console.log(JSON.stringify(row));await save();continue;}
 if(!row.geometry.valid||row.geometry.warnings.length||row.geometry.portals){row.status='GEOMETRY_FAIL';console.log(JSON.stringify(row));await save();continue;}
 const primary=GRAND_PORTFOLIO_GUIDES[id],guides=[primary,{...primary,turnSpeed:1000,lookahead:300},{...primary,straightSpeed:1600,turnSpeed:1000,faceFraction:.15},{...primary,side:-1},{...primary,straightSpeed:1850,turnSpeed:1200,lookahead:420,faceFraction:.08}];
 for(const [index,guide] of guides.entries()){
  const results=[66,100].map(hz=>run(doc,guide,hz).result),pass=results.every(x=>x.pass);
  row.attempts.push({index,guide,pass,results});
  console.log(JSON.stringify({id,index,guide,pass,results:results.map(x=>({hz:x.hz,ticks:x.ticks,seconds:x.seconds,falls:x.falls,invalid:x.invalid,stages:x.contacts.length,splits:x.splits.length,firstUnexpectedContact:x.firstUnexpectedContact}))}));
  await save();if(!pass)continue;
  row.selected={index,guide,replays:[]};await writeFile(root+'/'+id+'.course.json',JSON.stringify(doc,null,2)+'\n');
  for(const hz of [66,100]){
   const r=run(doc,guide,hz,true);assert.equal(r.result.pass,true);
   const replay=r.recorder.finish(r.sim.state),verification=await verifyReplayAsync(replay,()=>createSimulation(r.compiled,r.options),r.identity,{schedule:async()=>{}});
   row.selected.replays.push({...r.result,verified:verification.ok,reason:verification.reason,bytes:JSON.stringify(replay).length});
   if(verification.ok){const bundle=makeReplayBundle({course:doc,replay,context:{label:doc.name+' / research example',status:'assisted',source:'Controller demonstration'}});await writeFile(root+'/'+id+'-'+hz+'.replay.json',JSON.stringify(bundle)+'\n');}
   await save();
  }
  row.status=row.selected.replays.every(x=>x.verified)?(index===0?'PRIMARY_PASS':'ALTERNATE_PASS'):'REPLAY_FAIL';break;
 }
 if(!row.selected)row.status='NO_QUALIFIED_GUIDE';
 console.log('PORTFOLIO_RESULT',JSON.stringify({id,status:row.status,courseSHA256:row.courseSHA256,stages:row.stages,length:row.geometry.length,selected:row.selected&&{index:row.selected.index,guide:row.selected.guide,replays:row.selected.replays.map(x=>({hz:x.hz,ticks:x.ticks,seconds:x.seconds,verified:x.verified,bytes:x.bytes}))}}));await save();
}
report.status=report.courses.every(x=>x.status==='PRIMARY_PASS')?'PASS':'HOLD';await save();assert.equal(report.status,'PASS','Every course needs its committed primary guide at both rates; alternates are evidence only.');
