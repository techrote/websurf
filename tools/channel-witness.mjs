// Input-only investigation of the authored ridge-to-channel transfer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {spillwayCourse} from '../spillway-courses.mjs';
import {compileCourse} from '../courses.mjs';
import {stageFrame,stageFaceGeometry} from '../scene-compiler.mjs';
import {rampPoint} from '../scene-objects.mjs';
import {createSimulation,PHYSICS_VERSION,PLAYER_CLEARANCE} from '../simulation.mjs';
import {createRoutePursuit} from '../route-guidance.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const authoritative=state=>{const {trace,...rest}=state;return rest;};
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const stats=values=>{const a=[...values].sort((a,b)=>a-b);return {samples:a.length,min:a[0]??null,p10:a[Math.floor(a.length*.1)]??null,median:a[Math.floor(a.length*.5)]??null,max:a.at(-1)??null};};
export function qualifyChannel(document,hz) {
  const route=[0,1,2,3,4],parameters={side:1,faceFraction:.4,lookahead:600},compiled=compileCourse(document),sim=createSimulation(compiled,{hz,trace:true}),controller=createRoutePursuit(document,route,parameters);
  const physical=new Set(),entries=[],splitEvents=[],objectContacts=new Set(),inputs=[],samples=[],groundEpisodes=[];let entryClearance=null,omitted=0,groundEpisode=null,maxCandidates=0,maxPlanes=0;
  const entry=stageFrame(document.stages[1],document.theme,document.stageProperties[1],0),angle=entry.crossYaw*Math.PI/180,forward=[-Math.sin(angle),0,-Math.cos(angle)],right=[Math.cos(angle),0,-Math.sin(angle)];
  const entryDistance=p=>dot(p.map((v,i)=>v-entry.center[i]),forward);
  for(let tick=0;tick<hz*40&&!sim.state.done&&!sim.state.falls&&!sim.state.invalid;tick++) {
    const input=controller.input(sim.state);inputs.push(input);sim.step(input);const s=sim.state,speed=Math.hypot(s.velocity[0],s.velocity[2]);
    omitted+=Object.values(s.trace.omitted).reduce((sum,n)=>sum+n,0);maxCandidates=Math.max(maxCandidates,s.metrics.candidates);maxPlanes=Math.max(maxPlanes,s.metrics.contactPlanes);samples.push({tick:s.tick,time:s.time,speed,contact:s.contact});
    for(const c of s.trace.contacts) {const m=/^stage:(\d+):/.exec(c.id);if(m){const stage=Number(m[1]);if(!physical.has(stage))entries.push({stage,tick:s.tick,time:c.time,position:c.position,normal:c.normal,incomingSpeed:Math.hypot(c.incoming[0],c.incoming[2]),outgoingSpeed:Math.hypot(c.outgoing[0],c.outgoing[2])});physical.add(stage);}else objectContacts.add(c.id);}
    for(const e of s.events)if(e.type==='split')splitEvents.push({...e,position:[...s.position],contact:s.contact});
    if(s.contact==='GROUND'){if(!groundEpisode){groundEpisode={startTick:s.tick,startSpeed:speed,endTick:s.tick,endSpeed:speed};groundEpisodes.push(groundEpisode);}groundEpisode.endTick=s.tick;groundEpisode.endSpeed=speed;}else groundEpisode=null;
    if(!entryClearance)for(const segment of s.trace.segments) {
      const a=entryDistance(segment.a),b=entryDistance(segment.b);if(a>=0||b<0||b<=a)continue;
      const fraction=-a/(b-a),position=segment.a.map((v,i)=>v+(segment.b[i]-v)*fraction),lateral=dot(position.map((v,i)=>v-entry.center[i]),right),surface=rampPoint(stageFaceGeometry(document.stages[1],document.theme,document.stageProperties[1],lateral<=0?1:-1),Math.abs(lateral)/entry.width,0);
      entryClearance={tick:s.tick,time:segment.t0+(segment.t1-segment.t0)*fraction,position,lateral,withinWidth:Math.abs(lateral)<=entry.width,footHeight:position[1]-PLAYER_CLEARANCE,surfaceHeight:surface[1],margin:position[1]-PLAYER_CLEARANCE-surface[1]};break;
    }
  }
  const s=sim.state,label=document.id+' '+hz+'Hz';assert.equal(s.done,true,label+' finishes');assert.equal(s.falls,0);assert.equal(s.invalid,false);assert.equal(s.assisted,false);assert.equal(s.teleports,0);assert.equal(omitted,0);assert.deepEqual([...physical],route,label+' all physical stages');assert.deepEqual(splitEvents.map(e=>e.id),route.map(n=>'stage:'+n+':split'));assert.equal(objectContacts.size,0,label+' no recovery object contact');assert.ok(entryClearance?.withinWidth&&entryClearance.margin>0,label+' receiver entry approached from above');
  const replay=createSimulation(compiled,{hz});for(const input of inputs)replay.step(input);assert.deepEqual(authoritative(replay.state),authoritative(s),label+' exact ordinary-input replay');
  const lastSplit=splitEvents.at(-1),after=samples.filter(v=>v.tick>lastSplit.tick),before=samples.filter(v=>v.tick<=lastSplit.tick),counts=values=>Object.fromEntries(['SURF','GROUND','AIR'].map(c=>[c,values.filter(v=>v.contact===c).length]));
  return {course:document.id,hz,parameters:controller.settings,route,ticks:s.tick,seconds:s.time,clean:true,falls:0,invalid:false,teleports:0,physicalStages:[...physical],stageEntries:entries,splits:splitEvents,recoveryObjectContacts:[...objectContacts],entryClearance,contactSamples:counts(samples),horizontalSpeed:stats(samples.map(v=>v.speed)),beforeLastSplit:{ticks:before.length,contactSamples:counts(before),horizontalSpeed:stats(before.map(v=>v.speed))},lastSplitToFinish:{ticks:s.tick-lastSplit.tick,seconds:(s.tick-lastSplit.tick)/hz,splitSpeed:lastSplit.speed,finishSpeed:Math.hypot(s.velocity[0],s.velocity[2]),contactSamples:counts(after),horizontalSpeed:stats(after.map(v=>v.speed))},groundEpisodes:groundEpisodes.map(e=>({...e,sampledSeconds:(e.endTick-e.startTick+1)/hz})),samples,traceOmitted:omitted,maxCandidates,maxContactPlanes:maxPlanes,courseSHA256:hash(document),compiledSHA256:hash(compiled),inputSHA256:hash(inputs),finalStateSHA256:hash(authoritative(s)),replayStateExact:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,scope:'Two ordinary-input physical-route witnesses. Tick-end contact samples are not exact continuous contact durations, a human-completion claim or movement-feel acceptance.',sourceSHA256:{},results:[66,100].map(hz=>qualifyChannel(spillwayCourse,hz)),status:'PASS'};
  for(const path of ['physics.mjs','collision.mjs','simulation.mjs','spillway-courses.mjs'])report.sourceSHA256[path]=hash(await readFile(path,'utf8'));
  await mkdir('docs/evidence',{recursive:true});await writeFile('docs/evidence/spillway-witness.json',JSON.stringify(report,null,2)+'\n');for(const r of report.results)console.log('Spillway PASS',r.hz+'Hz',r.ticks+'ticks','entry clearance',r.entryClearance.margin.toFixed(2),'last split→finish',r.lastSplitToFinish.seconds.toFixed(3)+'s','ground samples',r.lastSplitToFinish.contactSamples.GROUND);
}
