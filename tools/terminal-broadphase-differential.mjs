// Exact state/trace differential, including reconstructed-source requalification.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {getCourse,compileCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
import {rotateY} from '../collision.mjs';
import {createWitnessController} from './witness-controller.mjs';
import {createTerminalPrototype} from './terminal-broadphase-prototype.mjs';
import {KINEMATIC_SPECIMENS,kinematicSpecimen} from './kinematic-specimens.mjs';
const hash=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const farTerminals=()=>Array.from({length:32},(_,i)=>box('finish','remote-'+i,[8000+i*80,8000,8000],[20,20,20]));
const minStatic=Number(process.env.TERMINAL_MIN_STATIC??8);assert.ok([8,16].includes(minStatic),'TERMINAL_MIN_STATIC must be8 or16');
const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,scope:'Frozen original v4 versus isolated candidate and current production. Every state/event/metric/trace must match exactly. No replay tolerance changes.',method:{minStatic,broadphaseOnlyPad:1e-6,coordinateFastPath:1e6,kinematicDurationSeconds:1},catalog:[],frozenInputs:[],stress:[],boundaries:[],kinematics:[],directQueries:{queries:0,hits:0,omissions:0},productionCompared:true};
const prototype=await createTerminalPrototype({observe:true,minStatic});report.sourceSHA256=prototype.sourceSHA256;report.currentSourceSHA256=prototype.currentSourceSHA256;report.prototypeSHA256=prototype.prototypeSHA256;report.prototypePhysicsVersion=prototype.PHYSICS_VERSION;let comparedTicks=0;
function pair(scene,options={},initial=null) {
  const baseline=prototype.referenceCreateSimulation(scene,{...options,trace:true}),candidate=prototype.createSimulation(scene,{...options,trace:true}),production=createSimulation(scene,{...options,trace:true});
  if(initial)for(const sim of [baseline,candidate,production])sim.setState(initial);assert.deepEqual(candidate.state,baseline.state);assert.deepEqual(production.state,baseline.state);
  const shape=w=>({keys:Object.keys(w),records:w.records.length,staticRecords:w.staticRecords.length,dynamicRecords:w.dynamicRecords.length,triggers:w.triggers.map(o=>o.id),triangles:w.triangles});assert.deepEqual(shape(candidate.world),shape(baseline.world));assert.deepEqual(shape(production.world),shape(baseline.world));
  return {baseline,candidate,production,step(input,label){baseline.step(input);candidate.step(input);production.step(input);assert.deepEqual(candidate.state,baseline.state,label+' prototype tick '+baseline.state.tick);assert.deepEqual(production.state,baseline.state,label+' production tick '+baseline.state.tick);comparedTicks++;}};
}
function result(label,p){return {label,ticks:p.baseline.state.tick,done:p.baseline.state.done,falls:p.baseline.state.falls,invalid:p.baseline.state.invalid,finalStateAndTraceSHA256:hash(p.baseline.state),terminalWork:p.candidate.researchTerminalStats()};}
try {
  const catalog=JSON.parse(await readFile('docs/evidence/course-movement-witnesses.json','utf8'));assert.equal(catalog.physicsVersion,PHYSICS_VERSION);
  for(const witness of catalog.results) {
    const document=getCourse(witness.course),compiled=compileCourse(document),controller=createWitnessController(document,witness.requestedRoute?{route:witness.requestedRoute}:{}),p=pair(compiled,{hz:witness.hz}),inputHash=createHash('sha256'),label=witness.course+' '+witness.hz+'Hz '+witness.route.join('→');assert.equal(hash(document),witness.courseSHA256);
    for(let tick=0;tick<witness.ticks;tick++){const input=controller.input(p.baseline.state);inputHash.update(JSON.stringify(input)+'\n');p.step(input,label);controller.observe(p.baseline.state);}
    assert.equal(inputHash.digest('hex'),witness.inputSHA256);assert.equal(p.baseline.state.done,true);report.catalog.push({...result(label,p),course:witness.course,hz:witness.hz,route:witness.route});
  }
  console.log('Exact catalog differential:',report.catalog.length,'runs');
  const frozen=JSON.parse(await readFile('tests/fixtures/movement-v3-reference.json','utf8'));
  for(const witness of frozen.specimens) {
    const document=getCourse(witness.course),p=pair(compileCourse(document),{hz:witness.hz}),label='frozen '+witness.course+' '+witness.hz+'Hz '+witness.route.join('→');assert.equal(hash(document),witness.documentSHA256);
    for(const [forward,strafe,jump,yaw,pitch,count] of witness.inputRuns)for(let i=0;i<count;i++)p.step({forward,strafe,jump,yaw,pitch},label);report.frozenInputs.push(result(label,p));
  }
  console.log('Exact frozen-input differential:',report.frozenInputs.length,'runs');
  const stress=compileCourse(generateStressCourse('surf-renaissance-001'));
  for(const hz of [66,100]) {
    const p=pair(stress,{hz}),label='64-terminal-stress:'+hz;for(let tick=0;tick<4000;tick++){const s=p.baseline.state;p.step({strafe:1,yaw:s.contact==='SURF'?Math.atan2(s.normal[2],-s.normal[0]):s.yaw},label);}assert.equal(p.baseline.state.invalid,false);assert.equal(p.baseline.state.falls,0);report.stress.push(result(label,p));
  }
  console.log('Exact stress differential:',report.stress.length,'4000-tick runs');
  for(const hz of [66,100])for(const yaw of [0,.000001,45,89.999999,90,137,180,270,360])for(const offset of [-1e-10,0,1e-10])for(const mode of ['grazing','inside','parallel']) {
    const center=[12000,100,-12000],angle=yaw*Math.PI/180,local=mode==='inside'?[0,0,0]:mode==='parallel'?[50+offset,0,2]:[50+offset,0,20],direction=mode==='parallel'?[0,0,-1e-10*hz]:[0,0,-3500],spawn=rotateY(local,angle).map((v,i)=>v+center[i]);
    const terminal=box('finish','target',center,[100,100,2],{yaw}),p=pair({objects:[terminal,...farTerminals()],spawn,yaw:0,killY:-20000},{hz,gravity:0,launch:0},{velocity:rotateY(direction,angle)}),label=[mode,hz,yaw,offset].join(':');p.step({},label);report.boundaries.push(result(label,p));
  }
  for(const hz of [66,100])for(const mixed of [false,true]) {
    const terminals=Array.from({length:64},(_,i)=>box('teleport',i%3?'same-id':'a-first',[0,100,-8],[100,100,2],{dest:[1000+i*20,100,0],arrival:i,velocityPolicy:'rotate',checkpoint:false,...(mixed&&i%2?{motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:2,phase:0,rotation:0}}:{})}));
    const p=pair({objects:terminals,spawn:[0,100,0],yaw:0,killY:-10000},{hz,gravity:0,launch:3500}),label='coincident-IDs:'+hz+':'+mixed;p.step({},label);report.boundaries.push(result(label,p));
  }
  for(const hz of [66,100])for(const id of KINEMATIC_SPECIMENS)for(const phase of [0,.125,.25,.375,.5,.625,.75,.875])for(const speed of [0,650,1800,3500]) {
    const s=kinematicSpecimen(id,{hz,phase,speed}),p=pair({...s.scene,objects:[...s.scene.objects,...farTerminals()]},s.options,s.initial),label=[id,hz,phase,speed].join(':');for(let tick=1;tick<=hz&&!p.baseline.state.done;tick++)p.step(s.input(tick),label);report.kinematics.push({...result(label,p),id,hz,phase,speed});
  }
  console.log('Exact initialized differential:',report.boundaries.length,'boundary cases +',report.kinematics.length,'phase/speed cases');
  let seed=0x5eaf004;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const terminals=Array.from({length:64},(_,i)=>box('finish','random-'+i,[(random()-.5)*24000,(random()-.5)*24000,(random()-.5)*24000],[i%7===0?1e-8:20+random()*2000,10+random()*1200,1+random()*1500],{yaw:(random()-.5)*720}));
  terminals.push(box('finish','far-pivot',[0,0,0],[100,100,100],{pivot:[1e15,0,0]}));
  const direct=prototype.createSimulation({objects:terminals,spawn:[0,0,0],yaw:0,killY:-20000},{hz:66,gravity:0,launch:0});
  function directQuery(a,b){const candidates=new Set(direct.researchTerminalCandidates(a,b)),hits=direct.researchTerminalSweeps(a,b);report.directQueries.queries++;report.directQueries.hits+=hits.length;for(const object of hits)assert.ok(candidates.has(object),'Broadphase retains exact sweep hit '+object.id);}
  for(let i=0;i<12000;i++) {
    if(i<6000)directQuery([0,1,2].map(()=>(random()-.5)*50000),[0,1,2].map(()=>(random()-.5)*50000));
    else{const o=terminals[i%64],angle=o.yaw*Math.PI/180,sign=i%2?1:-1,p=[o.size[0]/2+((i%3)-1)*1e-10,o.size[1]*(random()-.5),sign*o.size[2]/2],a=rotateY(p,angle).map((v,j)=>v+o.pos[j]),b=rotateY([p[0],p[1],p[2]+(i%5===0?1e-10:-sign*10000)],angle).map((v,j)=>v+o.pos[j]);directQuery(a,b);}
  }
  directQuery([2e6,0,0],[-2e6,0,0]);report.directQueries.work=direct.researchTerminalStats();report.comparedTicks=comparedTicks;report.exact=true;report.status='PASS';
  await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/terminal-broadphase-differential.json',JSON.stringify(report,null,2)+'\n');console.log('PASS',comparedTicks,'exact state/trace ticks;',report.directQueries.queries,'direct queries,',report.directQueries.hits,'sweep hits retained');
}finally{await prototype.dispose();}
