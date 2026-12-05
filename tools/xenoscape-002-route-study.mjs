/** Source-bound, ordinary-input qualification. Never edits courses or guide policies. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {getCourse,compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {createWitnessController} from './witness-controller.mjs';
import {courseGuidanceCandidates} from '../route-guidance.mjs';

const ids=['abyssal-river','cellular-scar','prism-watershed','terminal-cathedral','cloudfall-expanse'];
const output=path.resolve(process.env.WEBSURF_XENO_ROUTE_EVIDENCE||'artifacts/xenoscape-002-route-study');
await mkdir(output,{recursive:true});
const report={commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),physicsVersion:PHYSICS_VERSION,scope:'Actual fixed-tick physics, ordinary steering only; no state injection, no fallback movement. A guide is eligible only if the same policy reaches every authored stage and split with no falls at both rates. Human and visual acceptance remain separate.',courses:[]};
const sha=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
function witness(document,compiled,guide,hz){
  const sim=createSimulation(compiled,{hz,trace:true}),controller=createWitnessController(document,{pursuit:guide});
  const route=document.design.routes[0].stages,expectedSplits=route.filter(i=>document.stageProperties[i].split).map(i=>'stage:'+i+':split');
  const contacts=new Set(),splits=[],inputs=createHash('sha256');let omitted=0,peakSpeed=0;
  for(let i=0;i<hz*80&&!sim.state.done&&!sim.state.invalid&&!sim.state.falls&&!sim.state.assisted;i++){
    const input=controller.input(sim.state);inputs.update(JSON.stringify(input)+'\n');sim.step(input);controller.observe(sim.state);
    for(const hit of sim.state.trace.contacts){const m=/^stage:(\d+):/.exec(hit.id);if(m)contacts.add(Number(m[1]));}
    for(const event of sim.state.events)if(event.type==='split')splits.push(event.id);
    omitted+=Object.values(sim.state.trace.omitted).reduce((a,b)=>a+b,0);peakSpeed=Math.max(peakSpeed,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));
  }
  const state=sim.state,passed=state.done&&!state.falls&&!state.invalid&&!state.assisted&&!state.teleports&&!omitted&&JSON.stringify([...contacts])===JSON.stringify(route)&&JSON.stringify(splits)===JSON.stringify(expectedSplits);
  return {hz,passed:Boolean(passed),done:state.done,ticks:state.tick,seconds:state.time,falls:state.falls,invalid:state.invalid,assisted:state.assisted,teleports:state.teleports,contactedStages:[...contacts],route:controller.route,expectedStages:route,splits,expectedSplits,omitted,peakSpeed,finalPosition:state.position,inputSHA256:inputs.digest('hex'),finalStateSHA256:sha(state)};
}
const save=()=>writeFile(path.join(output,'qualification.json'),JSON.stringify(report,null,2)+'\n');
for(const id of ids){
  const document=getCourse(id),compiled=compileCourse(document),route=document.design.routes[0].stages,curated=courseGuidanceCandidates(document,route);
  const options=[...curated];
  // Bounded alternatives are exploratory; they never silently replace the
  // committed primary policy. Retain adverse outcomes for every attempted guide.
  for(const lookahead of [1500,1300,1100,900,700])for(const faceFraction of [.06,.08,.1,.15,.2])options.push({lookahead,faceFraction,side:1});
  const seen=new Set(),guides=options.filter(guide=>{const key=JSON.stringify(guide);if(seen.has(key))return false;seen.add(key);return true;});
  const row={id,courseSHA256:sha(document),candidates:[]};report.courses.push(row);
  for(const [index,guide] of guides.entries()){
    const witnesses=[66,100].map(hz=>witness(document,compiled,guide,hz));
    const passed=witnesses.every(w=>w.passed),entry={index,guide,passed,witnesses};row.candidates.push(entry);
    console.log(JSON.stringify({id,index,guide,passed,witnesses:witnesses.map(w=>({hz:w.hz,ticks:w.ticks,done:w.done,falls:w.falls,invalid:w.invalid,lastStage:w.contactedStages.at(-1),splits:w.splits.length}))}));
    if(passed)break;
  }
  row.status=row.candidates[0]?.passed?'PRIMARY_PASS':row.candidates.some(x=>x.passed)?'ALTERNATE_FOUND':'FAIL';await save();
}
report.status=report.courses.every(row=>row.status==='PRIMARY_PASS')?'PASS':'HOLD';await save();
assert.equal(report.status,'PASS','Every new route must qualify its committed primary guide; alternate results remain evidence, not a waiver.');
