import {getCourse,compileCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {ReplayRecorder,verifyReplayAsync} from './replay.mjs';
import {makeReplayBundle} from './replay-session.mjs';
import {createRoutePursuit,courseGuidanceCandidates,isGrandRoute} from './route-guidance.mjs';
import {GRAND_PORTFOLIO_IDS} from './xenoscape-grand-portfolio.mjs';

export const DEMONSTRATION_IDS=Object.freeze(['loom','spiral-atrium','braid-junction','counterweight','springwell','meridian','spillway','river-terraces-flow','cathedral-flow','needle-flow','switchyard-flow','tenfold-junction-flow','foundry-ii-flow','redstone-gorge','verdant-watershed','long-rift','cellular-descent','planetfall','nebular-gorge','infinite-cathedral','spectral-watershed','abyssal-river','cellular-scar','prism-watershed','terminal-cathedral','cloudfall-expanse','open-valley-descent',...GRAND_PORTFOLIO_IDS]);
export const DEMONSTRATION_LIMITS=Object.freeze({seconds:60,longSeconds:240,chunkTicks:256,sliceMs:8});
export const demonstrationSeconds=courseId=>isGrandRoute(courseId)?DEMONSTRATION_LIMITS.longSeconds:DEMONSTRATION_LIMITS.seconds;

/** Curated authored routes. Arbitrary imported courses cannot silently become a
 * demonstrated line just by copying one of these course IDs. */
export function demonstrationCatalog() {
  return DEMONSTRATION_IDS.map(id=>{const course=getCourse(id);return {id,name:course.name,mode:course.mode,routes:course.design.routes.map(route=>({name:route.name,stages:[...route.stages]}))};});
}

/** Produce one local, bounded ordinary-input recording, then verify every input.
 * No RunTracker or storage is instantiated. The context always says assisted
 * controller demonstration, including on standard courses with no physical falls.
 * A caller may show/compare the resulting replay; it is never a PB submission. */
export async function buildCourseDemonstration(courseId,{hz=66,routeIndex=0,numericRuntime=globalThis.navigator?.userAgent||'Node demonstration',signal,onProgress=()=>{},schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}) {
  if(!DEMONSTRATION_IDS.includes(courseId))throw Error('This course has no curated example line.');
  if(![66,100].includes(hz))throw Error('Example lines support 66 or 100 Hz.');
  if(typeof numericRuntime!=='string'||numericRuntime.length>2048)throw Error('Invalid runtime identity.');
  const course=getCourse(courseId),route=course.design.routes[routeIndex];
  if(!Number.isInteger(routeIndex)||!route)throw Error('Choose an authored example route.');
  const cancelled=()=>({ok:false,cancelled:true,bundle:null,reason:'Example line creation cancelled.'});
  if(signal?.aborted)return cancelled();
  const candidates=courseGuidanceCandidates(course,route.stages);let result;
  for(const [index,guidance] of candidates.entries()){
    if(signal?.aborted)return cancelled();
    result=await buildGuidedDemonstration(course,route,{hz,numericRuntime,signal,onProgress:progress=>onProgress({...progress,guideAttempt:index+1,guideCount:candidates.length}),schedule,guidance,cancelled});
    if(result.ok)return {...result,provenance:{...result.provenance,guideAttempt:index+1,guideCount:candidates.length}};
    // Only retry generation failures with a fresh simulation, never failed
    // exact verification or cancellation.
    if(result.cancelled||result.verification||!result.retryable)return result;
  }
  return result;
}

async function buildGuidedDemonstration(course,route,{hz,numericRuntime,signal,onProgress,schedule,guidance,cancelled}) {
  const compiled=compileCourse(course),options={hz,launch:compiled.launch,gravity:800,killY:compiled.killY};
  const identity=makeRunIdentity({course,courseId:course.id,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime}});
  const sim=createSimulation(compiled,{...options,trace:true}),controller=createRoutePursuit(course,route.stages,guidance);
  const recorder=new ReplayRecorder(identity,{initialState:sim.state}),physicalStages=new Set(),splits=[];
  const clock=()=>globalThis.performance?.now?.()??Date.now(),seconds=demonstrationSeconds(course.id),maximum=hz*seconds;
  onProgress({phase:'recording',tick:0,total:maximum,seconds:0,fraction:0});
  while(!sim.state.done&&sim.state.tick<maximum) {
    if(signal?.aborted)return cancelled();
    const started=clock();
    for(let count=0;count<DEMONSTRATION_LIMITS.chunkTicks&&!sim.state.done&&sim.state.tick<maximum;count++) {
      const input=controller.input(sim.state);sim.step(input);recorder.record(input,sim.state);
      if(sim.state.invalid||sim.state.falls||sim.state.assisted)return {ok:false,bundle:null,retryable:true,reason:'The example controller did not keep a valid continuous line in this runtime. Try riding the course directly.',tick:sim.state.tick};
      for(const contact of sim.state.trace.contacts){const match=/^stage:(\d+):/.exec(contact.id);if(match)physicalStages.add(Number(match[1]));}
      for(const event of sim.state.events)if(event.type==='split')splits.push(event.id);
      if(Object.values(sim.state.trace.omitted).some(value=>value>0))return {ok:false,bundle:null,reason:'Example contact observations exceeded their bounded recording budget.'};
      if(count%16===15&&clock()-started>=DEMONSTRATION_LIMITS.sliceMs)break;
    }
    onProgress({phase:'recording',tick:sim.state.tick,total:maximum,seconds:sim.state.tick/hz,fraction:sim.state.tick/maximum});
    await schedule();
  }
  if(signal?.aborted)return cancelled();
  if(!sim.state.done)return {ok:false,bundle:null,retryable:true,reason:'The example did not finish within its '+seconds+'-second simulation budget.'};
  const expectedSplits=route.stages.filter(stage=>course.stageProperties[stage].split).map(stage=>'stage:'+stage+':split');
  if(sim.state.teleports||JSON.stringify([...physicalStages])!==JSON.stringify(route.stages)||JSON.stringify(splits)!==JSON.stringify(expectedSplits))return {ok:false,bundle:null,retryable:true,reason:'The example did not follow every physical section and split of its authored route.'};
  const replay=recorder.finish(sim.state);
  const verification=await verifyReplayAsync(replay,()=>createSimulation(compiled,options),identity,{signal,schedule,chunkTicks:DEMONSTRATION_LIMITS.chunkTicks,sliceMs:DEMONSTRATION_LIMITS.sliceMs,onProgress(progress){onProgress({...progress,phase:'verifying',seconds:progress.tick/hz});}});
  if(signal?.aborted)return cancelled();
  if(!verification.ok)return {ok:false,cancelled:Boolean(verification.cancelled),bundle:null,verification,reason:verification.reason};
  const context={label:course.name+' / '+route.name+' / example line',status:'assisted',source:'Controller demonstration',reason:'Locally generated ordinary-input example. It is a learning reference, not a human run or a competitive personal best.'};
  return {ok:true,bundle:makeReplayBundle({course,replay,context}),verification,route:{name:route.name,stages:[...route.stages]},
    provenance:{kind:'controller-demonstration',version:1,physicsVersion:PHYSICS_VERSION,hz,parameters:{...controller.settings},physicalStages:[...physicalStages],splits,competitiveEligibility:'never-submitted'}};
}
