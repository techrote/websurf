import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {generateCourse} from '../course-generator.mjs';
import {compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {createRoutePursuit} from './route-pursuit.mjs';

const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const specimens=[
  {seed:'river-1',technical:false,parameters:{side:1,faceFraction:.1,lookahead:150}},
  {seed:'glass-flow',technical:false,parameters:{side:1,faceFraction:.1,lookahead:150}},
  {seed:'relay-42',technical:true,parameters:{side:-1,faceFraction:.1,lookahead:150}}
];
const probeProfiles=[1,-1].flatMap(side=>[.1,.25,.4,.6].flatMap(faceFraction=>[150,300,500,800,1200,1500].map(lookahead=>({side,faceFraction,lookahead}))));
const expectedSplits=(document,route)=>route.filter(stage=>document.stageProperties[stage]?.split).map(stage=>'stage:'+stage+':split');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function witness(document,compiled,route,hz,parameters) {
  const sim=createSimulation(compiled,{hz,trace:true}),controller=createRoutePursuit(document,route,parameters),inputHash=createHash('sha256'),physicalStages=new Set(),splits=[],stage2Contacts=[],stage2Splits=[];let omitted=0,peakCandidates=0,peakPlanes=0;
  for(let tick=0;tick<hz*40&&!sim.state.done&&!sim.state.falls&&!sim.state.invalid;tick++) {
    const input=controller.input(sim.state);inputHash.update(JSON.stringify(input)+'\n');sim.step(input);
    peakCandidates=Math.max(peakCandidates,sim.state.metrics.candidates);peakPlanes=Math.max(peakPlanes,sim.state.metrics.contactPlanes);omitted+=Object.values(sim.state.trace.omitted).reduce((sum,n)=>sum+n,0);
    for(const contact of sim.state.trace.contacts) {const match=/^stage:(\d+):/.exec(contact.id);if(match){physicalStages.add(Number(match[1]));if(Number(match[1])===2&&stage2Contacts.length<4)stage2Contacts.push({tick:sim.state.tick,time:contact.time,id:contact.id,position:contact.position});}}
    for(const event of sim.state.events)if(event.type==='split'){splits.push({id:event.id,tick:event.tick});if(event.stage===2)stage2Splits.push({id:event.id,tick:event.tick,position:[...sim.state.position]});}
  }
  const {trace,...state}=sim.state,physical=[...physicalStages],actualSplits=splits.map(s=>s.id),qualified=state.done&&!state.falls&&!state.assisted&&!state.invalid&&!state.teleports&&!omitted&&equal(physical,route)&&equal(actualSplits,expectedSplits(document,route));
  return {hz,parameters:controller.settings,requestedRoute:route,qualified,termination:state.invalid?'invalid':state.falls?'fall':state.done?'finish':'observation-window',ticks:state.tick,seconds:state.time,finish:state.done,falls:state.falls,assisted:state.assisted,invalid:state.invalid,teleports:state.teleports,physicalStages:physical,splits,exactPhysicalRoute:equal(physical,route),exactSplits:equal(actualSplits,expectedSplits(document,route)),stage2ContactObserved:physicalStages.has(2),stage2SplitObserved:stage2Splits.length>0,stage2Contacts,stage2Splits,traceOmitted:omitted,peakCandidates,peakContactPlanes:peakPlanes,inputSHA256:inputHash.digest('hex'),finalStateSHA256:hash(state)};
}

const report={physicsVersion:PHYSICS_VERSION,generatorVersion:3,generated:new Date().toISOString(),generatorSourceSHA256:hash(await readFile(new URL('../course-generator.mjs',import.meta.url),'utf8')),scope:'Three seeded normal-schema physical descents, ordinary-input witnesses at both rates, plus a bounded alternate-route research probe. No position/velocity injection, hidden portal, human-completability claim, optimality claim or owner acceptance.',limits:{secondsPerAttempt:40,profilesPerRoute:48,rates:[66,100]},method:'All 48 LAB profiles run independently at both rates until finish, first fall/invalid state, or 40 seconds. An unintended split does not stop the observation: physical contact and trigger-envelope crossing are recorded separately. Qualified means exact requested physical stage order AND exact split order, clean finite finish, zero portals and complete trace.',specimens:[]};
await mkdir('docs/examples',{recursive:true});await mkdir('docs/evidence',{recursive:true});
for(const specimen of specimens) {
  const options={count:6,technical:specimen.technical},main=generateCourse(specimen.seed,{...options,branch:false}),lab=generateCourse(specimen.seed,{...options,branch:true}),compiled=compileCourse(main),labCompiled=compileCourse(lab),route=main.design.routes[0].stages,skip=lab.design.routes[1].stages;
  assert.equal(main.generator.version,3);assert.equal(main.mode,'standard');assert.equal(lab.mode,'lab');assert.equal(lab.generator.branchDisposition,'lab-unqualified');assert.deepEqual({objects:compiled.objects,spawn:compiled.spawn,yaw:compiled.yaw},{objects:labCompiled.objects,spawn:labCompiled.spawn,yaw:labCompiled.yaw},'Research topology must not change the qualified physical descent');
  const example='docs/examples/generated-'+specimen.seed+'.json';await writeFile(example,JSON.stringify(main,null,2)+'\n');
  const mainResults=[66,100].map(hz=>witness(main,compiled,route,hz,specimen.parameters));for(const result of mainResults)assert.equal(result.qualified,true,specimen.seed+' '+result.hz+' Hz main descent');
  const probes=probeProfiles.flatMap(parameters=>[66,100].map(hz=>witness(lab,labCompiled,skip,hz,parameters))),summary={attempts:probes.length,qualified:probes.filter(r=>r.qualified).length,stage2ContactObserved:probes.filter(r=>r.stage2ContactObserved).length,stage2SplitOnlyObserved:probes.filter(r=>!r.stage2ContactObserved&&r.stage2SplitObserved).length,stage2NeitherObserved:probes.filter(r=>!r.stage2ContactObserved&&!r.stage2SplitObserved).length,finishes:probes.filter(r=>r.finish).length,falls:probes.filter(r=>r.falls).length,invalid:probes.filter(r=>r.invalid).length,traceIncomplete:probes.filter(r=>r.traceOmitted).length};
  report.specimens.push({seed:specimen.seed,technical:specimen.technical,example,mainCourseSHA256:hash(main),labCourseSHA256:hash(lab),compiledGeometrySHA256:hash({objects:compiled.objects,spawn:compiled.spawn,yaw:compiled.yaw}),main:{route,parameters:specimen.parameters,results:mainResults,status:'PASS'},lab:{route:skip,summary,results:probes,disposition:summary.qualified?'CANDIDATE: inspect qualified bounded witness before promotion':'LAB: no exact alternate-route witness in this bounded parameter sample'}});
  console.log(specimen.seed,'main',mainResults.map(r=>r.hz+'Hz:'+r.ticks).join(' / '),'LAB',JSON.stringify(summary));
}
report.mainWitnessCount=report.specimens.reduce((sum,s)=>sum+s.main.results.length,0);report.labAttemptCount=report.specimens.reduce((sum,s)=>sum+s.lab.results.length,0);report.status='PASS: six main-line witnesses; LAB outcomes reported without requiring completion';await writeFile('docs/evidence/generated-course-witnesses.json',JSON.stringify(report,null,2)+'\n');
