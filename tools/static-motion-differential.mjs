import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {getCourse,compileCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
import {createWitnessController} from './witness-controller.mjs';
import {KINEMATIC_SPECIMENS,kinematicSpecimen} from './kinematic-specimens.mjs';
import {createStaticMotionPrototype} from './static-motion-prototype.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const prototype=await createStaticMotionPrototype({observe:true}),report={generated:new Date().toISOString(),physicsVersion:prototype.reference.PHYSICS_VERSION,sourceSHA256:prototype.sourceSHA256,candidateSHA256:prototype.candidateSHA256,executedSHA256:prototype.executedSHA256,scope:'One-line isolated removal of unused static triangle-entry pose evaluations. Exact state/event/metric/trace comparison and actual function-call counts; no timing instrumentation.',catalog:[],frozenInputs:[],stress:[],kinematics:[],comparedTicks:0,status:'INCOMPLETE'};
function pair(scene,options={},initial) {prototype.reference.resetMotionCalls();prototype.candidate.resetMotionCalls();const a=prototype.reference.createSimulation(scene,{...options,trace:true}),b=prototype.candidate.createSimulation(scene,{...options,trace:true});if(initial){a.setState(initial);b.setState(initial);}assert.deepEqual(a.state,b.state);return {a,b,step(input,label){a.step(input);b.step(input);assert.deepEqual(b.state,a.state,label+' tick'+a.state.tick);report.comparedTicks++;}};}
function result(label,pair){const referenceCalls=prototype.reference.readMotionCalls(),candidateCalls=prototype.candidate.readMotionCalls();assert.ok(candidateCalls<=referenceCalls);return {label,ticks:pair.a.state.tick,done:pair.a.state.done,falls:pair.a.state.falls,invalid:pair.a.state.invalid,exact:true,referenceCalls,candidateCalls,eliminatedCalls:referenceCalls-candidateCalls,finalStateAndTraceSHA256:hash(pair.a.state)};}
try {
  const catalog=JSON.parse(await readFile('docs/evidence/course-movement-witnesses.json','utf8'));
  for(const witness of catalog.results) {
    const document=getCourse(witness.course),p=pair(compileCourse(document),{hz:witness.hz}),controller=createWitnessController(document,witness.requestedRoute?{route:witness.requestedRoute}:{}),inputHash=createHash('sha256'),label=witness.course+':'+witness.hz+':'+witness.route.join('>');assert.equal(hash(document),witness.courseSHA256);
    for(let tick=0;tick<witness.ticks;tick++){const input=controller.input(p.a.state);inputHash.update(JSON.stringify(input)+'\n');p.step(input,label);controller.observe(p.a.state);}assert.equal(inputHash.digest('hex'),witness.inputSHA256);assert.equal(p.a.state.done,true);report.catalog.push(result(label,p));
  }
  console.log('Static-motion exact catalog',report.catalog.length);
  const frozen=JSON.parse(await readFile('tests/fixtures/movement-v3-reference.json','utf8'));
  for(const witness of frozen.specimens){const document=getCourse(witness.course),p=pair(compileCourse(document),{hz:witness.hz}),label='frozen:'+witness.course+':'+witness.hz+':'+witness.route.join('>');assert.equal(hash(document),witness.documentSHA256);for(const [forward,strafe,jump,yaw,pitch,count] of witness.inputRuns)for(let i=0;i<count;i++)p.step({forward,strafe,jump,yaw,pitch},label);report.frozenInputs.push(result(label,p));}
  const stress=compileCourse(generateStressCourse('surf-renaissance-001'));
  for(const hz of [66,100]){const p=pair(stress,{hz}),label='stress:'+hz;for(let tick=0;tick<4000;tick++){const state=p.a.state;p.step({strafe:1,yaw:state.contact==='SURF'?Math.atan2(state.normal[2],-state.normal[0]):state.yaw},label);}report.stress.push(result(label,p));}
  for(const id of KINEMATIC_SPECIMENS)for(const hz of [66,100])for(const phase of [0,.125,.25,.375,.5,.625,.75,.875])for(const speed of [0,650,1800,3500]){const specimen=kinematicSpecimen(id,{hz,phase,speed}),p=pair(specimen.scene,specimen.options,specimen.initial),label=[id,hz,phase,speed].join(':');for(let tick=1;tick<=hz&&!p.a.state.done;tick++)p.step(specimen.input(tick),label);report.kinematics.push(result(label,p));}
  report.eliminatedCalls=[...report.catalog,...report.frozenInputs,...report.stress,...report.kinematics].reduce((sum,row)=>sum+row.eliminatedCalls,0);report.status='PASS';await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/static-motion-differential.json',JSON.stringify(report,null,2)+'\n');console.log('Static-motion exact PASS '+report.comparedTicks+' ticks; '+report.eliminatedCalls+' unused calls eliminated');
} finally {await prototype.dispose();}
