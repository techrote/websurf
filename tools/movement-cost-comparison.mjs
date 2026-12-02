// Observational cost comparison. Reference source must exist in local Git history.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir,cpus,platform,arch,loadavg} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {compileCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const referenceVersion=process.env.COST_REFERENCE_VERSION??'2';assert.ok(['2','3'].includes(referenceVersion),'COST_REFERENCE_VERSION must be 2 or 3');
const referenceLabel='v'+referenceVersion,currentLabel='v'+PHYSICS_VERSION.split('-').at(-1),referenceCommit=execFileSync('git',['rev-parse',referenceVersion==='3'?'710e57c8526d36a9030072df69c6d401f3067981':'c077a6c'],{encoding:'utf8'}).trim(),baseline=JSON.parse(await readFile('tests/fixtures/movement-'+referenceLabel+'-reference.json','utf8')),directory=await mkdtemp(join(tmpdir(),'websurf-cost-reference-'));
const currentSource={},referenceSource={};
for(const path of ['physics.mjs','collision.mjs','simulation.mjs']) {
  const contents=execFileSync('git',['show',referenceCommit+':'+path]);referenceSource[path]=hash(contents);assert.equal(referenceSource[path],baseline.sourceSHA256[path],'Exact preserved '+referenceLabel+' '+path);await writeFile(join(directory,path),contents);currentSource[path]=hash(await readFile(path));
}
currentSource['movement-profile.mjs']=hash(await readFile('movement-profile.mjs'));
const reference=await import(pathToFileURL(join(directory,'simulation.mjs')).href),ticks=4000,warmupTicks=200,passes=3;
assert.equal(reference.PHYSICS_VERSION,baseline.physicsVersion);
const percentile=(values,p)=>values[Math.min(values.length-1,Math.floor(values.length*p))];
function summary(values){const sorted=[...values].sort((a,b)=>a-b);return {mean:sorted.reduce((sum,n)=>sum+n,0)/sorted.length,p50:percentile(sorted,.5),p95:percentile(sorted,.95),p99:percentile(sorted,.99),max:sorted.at(-1)};}
function denseRibbon() {
  const triangles=[];
  for(let band=0;band<8;band++)for(let segment=0;segment<750;segment++) {
    const x=-80+20*band,xx=x+20,z=-segment*2,zz=z-2,a=[x,x*1.5,z],b=[xx,xx*1.5,z],c=[xx,xx*1.5,zz],d=[x,x*1.5,zz];triangles.push([a,b,c],[a,c,d]);
  }
  return {objects:[{kind:'ramp',id:'tessellated-ribbon',triangles}],spawn:[-20,-10,-20],yaw:0,launch:650,killY:-2000,mode:'lab'};
}
const document=generateStressCourse('surf-renaissance-001'),specimens=[
  {id:'sparse-stress',compiled:compileCourse(document),authored:{stages:document.stages.length,objects:document.objects.length,seed:document.generator.seed},resetEverySeconds:null,description:'Existing 64-stage/128-object stress map. Same reference-recorded ordinary normal-feedback inputs for both versions.'},
  ...(referenceVersion==='3'?[
    {id:'canyon-static',compiled:compileCourse('canyon'),authored:{course:'canyon'},resetEverySeconds:null,description:'Unmodified original Canyon: static geometry and one finish volume. Full ordinary-input runs repeat after finish.'},
    {id:'switchyard-portals',compiled:compileCourse('switchyard'),authored:{course:'switchyard'},resetEverySeconds:null,description:'Unmodified authored Switchyard: static branching surf geometry with eight portals and twenty-one trigger volumes. Full ordinary-input runs repeat after finish.'}
  ]:[{id:'contact-dense-ribbon',compiled:denseRibbon(),authored:null,resetEverySeconds:2,description:'12000 finite triangles in an eight-band, two-unit-long tessellation of a narrow surf ribbon. Repeated two-second passages produce sustained contact and dense local candidate sampling. No triggers, machinery or renderer.'}])
];
const evidence={generated:new Date().toISOString(),referenceCommit,referencePhysicsVersion:reference.PHYSICS_VERSION,physicsVersion:PHYSICS_VERSION,referenceSourceSHA256:referenceSource,sourceSHA256:currentSource,host:{runtime:process.version,platform:platform(),architecture:arch(),cpu:cpus()[0]?.model,logicalCPUs:cpus().length,loadAtStart:loadavg()},scope:'Observational cloud-host Node simulation comparison. Same compiled geometry, stored ordinary input sequence and explicit reset schedule are used for each version. Trace capture and rendering are disabled. There is no timing acceptance threshold or owner-device/frame-rate claim.',method:{passes,order:referenceLabel+'/'+currentLabel+', '+currentLabel+'/'+referenceLabel+', '+referenceLabel+'/'+currentLabel+' within each specimen/rate',ticksPerPass:ticks,warmupTicksPerPass:warmupTicks,timed:'Only sim.step(input); scene/world creation, state assertions, input lookup and reset are outside the timed window.',limits:'Wall-clock samples include host scheduling, JIT and garbage collection. Small sub-millisecond ratios are sensitive to these effects. Geometry is shared but intended contact-semantic changes may alter candidate/contact counts.'},specimens:[]};
try {
  for(const specimen of specimens) {
    const compiled=specimen.compiled,worldSummary={objects:compiled.objects.length,triangles:compiled.objects.reduce((sum,o)=>sum+(o.triangles?.length||0),0),movingObjects:compiled.objects.filter(o=>o.motion).length,triggers:compiled.objects.filter(o=>['booster','teleport','checkpoint','split','finish','void','gravity'].includes(o.kind)).length,terminalVolumes:compiled.objects.filter(o=>['teleport','finish','void'].includes(o.kind)).length},entry={id:specimen.id,description:specimen.description,authored:specimen.authored,world:worldSummary,compiledSHA256:hash(compiled),rates:[]};
    for(const hz of [66,100]) {
      const recording=reference.createSimulation(compiled,{hz}),inputs=[],resetBefore=[];
      for(let tick=0;tick<ticks;tick++) {
        const reset=tick>0&&(recording.state.done||(specimen.resetEverySeconds&&tick%(hz*specimen.resetEverySeconds)===0));resetBefore.push(!!reset);if(reset)recording.reset();
        const input={strafe:1,yaw:recording.state.contact==='SURF'?Math.atan2(recording.state.normal[2],-recording.state.normal[0]):recording.state.yaw};inputs.push(input);recording.step(input);assert.equal(recording.state.invalid,false,specimen.id+' reference valid');
      }
      const rate={hz,inputSHA256:hash(inputs),resetScheduleSHA256:hash(resetBefore),versions:[]},results=new Map([referenceLabel,currentLabel].map(label=>[label,{label,physicsVersion:label===referenceLabel?reference.PHYSICS_VERSION:PHYSICS_VERSION,passes:[],samples:[]} ]));
      for(let pass=0;pass<passes;pass++)for(const label of pass%2?[currentLabel,referenceLabel]:[referenceLabel,currentLabel]) {
        const factory=label===referenceLabel?reference.createSimulation:createSimulation,initializeStart=performance.now(),sim=factory(compiled,{hz}),initializeMs=performance.now()-initializeStart,values=[];let candidates=0,contacts=0,maxCandidates=0,maxContacts=0,maxPlanes=0,falls=0,resets=0;
        for(let tick=0;tick<ticks;tick++) {
          if(resetBefore[tick]){sim.reset();resets++;}const priorTick=sim.state.tick,priorFalls=sim.state.falls,start=performance.now();sim.step(inputs[tick]);const elapsed=performance.now()-start;
          assert.equal(sim.state.tick,priorTick+1,'Each measured call advances one authoritative tick');assert.equal(sim.state.invalid,false,specimen.id+' '+label+' valid');assert.ok(sim.state.position.every(Number.isFinite)&&sim.state.velocity.every(Number.isFinite),'Finite authoritative state');falls+=sim.state.falls-priorFalls;
          if(tick>=warmupTicks){values.push(elapsed);candidates+=sim.state.metrics.candidates;contacts+=sim.state.metrics.contacts;maxCandidates=Math.max(maxCandidates,sim.state.metrics.candidates);maxContacts=Math.max(maxContacts,sim.state.metrics.contacts);maxPlanes=Math.max(maxPlanes,sim.state.metrics.contactPlanes??0);}
        }
        const result=results.get(label);result.samples.push(...values);result.passes.push({pass:pass+1,initializeMs,measuredTicks:values.length,simulationMs:summary(values),collisions:{meanCandidates:candidates/values.length,maxCandidates,meanContacts:contacts/values.length,maxContacts,maxContactPlanes:label==='v2'?null:maxPlanes,records:sim.world.records.length},explicitResets:resets,falls,finite:true,invalid:false,finalStateSHA256:hash(sim.state)});
      }
      for(const result of results.values()){assert.equal(new Set(result.passes.map(pass=>pass.finalStateSHA256)).size,1,'Each version reproduces its own state across timing passes');const {samples,...rest}=result;rate.versions.push({...rest,aggregateSimulationMs:summary(samples)});}
      const a=rate.versions[0].aggregateSimulationMs,b=rate.versions[1].aggregateSimulationMs;rate[currentLabel+'Over'+referenceLabel.toUpperCase()]={p50:b.p50/a.p50,p95:b.p95/a.p95,mean:b.mean/a.mean};entry.rates.push(rate);console.log(specimen.id,hz+' Hz',referenceLabel+'/'+currentLabel+' p95',a.p95.toFixed(4),b.p95.toFixed(4),'ms; finite and valid');
    }
    evidence.specimens.push(entry);
  }
  evidence.host.loadAtEnd=loadavg();evidence.status='MEASURED';await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/movement-cost-'+referenceLabel+'-'+currentLabel+'.json',JSON.stringify(evidence,null,2)+'\n');
} finally {await rm(directory,{recursive:true,force:true});}
