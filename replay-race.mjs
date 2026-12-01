import {compileCourse} from './courses.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {gameSimulationOptions} from './movement-profile.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {GhostTrack,hashData,verifyReplayAsync} from './replay.mjs';
import {parseReplayBundle,THEATRE_BUNDLE_LIMIT} from './replay-session.mjs';

export const RACE_SESSION_KEY='websurf-race-target-v1';
export const RACE_HANDOFF_FORMAT='websurf-race-target';
export const RACE_HANDOFF_LIMIT=THEATRE_BUNDLE_LIMIT+1024;
const bounded=(value,limit,fallback='')=>typeof value==='string'?value.slice(0,limit):fallback;
const validAttempt=id=>typeof id==='string'&&/^attempt1-[a-f0-9]{16}$/.test(id);
const defaultSession=()=>{try{return globalThis.sessionStorage||null;}catch{return null;}};

/** This envelope carries a source note, never a verification or PB credential. */
export function makeRaceHandoff({bundle,source='Selected recording'}={}){
  const recording=parseReplayBundle(bundle);
  if(!recording.course)throw Error('A target line needs its exact original course document. Export a replay + course bundle.');
  if(!recording.replay.complete)throw Error(recording.replay.reason||'An incomplete recording cannot be used as a target line.');
  const handoff={format:RACE_HANDOFF_FORMAT,version:1,bundle:recording,source:bounded(source,100,'Selected recording')};
  if(JSON.stringify(handoff).length>RACE_HANDOFF_LIMIT)throw Error('The target line exceeds the portable size limit.');
  return handoff;
}

export function parseRaceHandoff(value){
  if(typeof value==='string'){
    if(value.length>RACE_HANDOFF_LIMIT)throw Error('The target line exceeds the portable size limit.');
    value=JSON.parse(value);
  }
  if(!value||value.format!==RACE_HANDOFF_FORMAT||value.version!==1)throw Error('Unsupported target-line handoff.');
  return makeRaceHandoff(value);
}

/** One same-tab handoff, with an existing durable attempt as a strict fallback.
 * This function never writes attempts, PBs, preferences or a Workshop draft. */
export function stageRaceReplay(data,{storage=defaultSession(),fallbackAttempt=null}={}){
  let handoff;
  try{handoff=makeRaceHandoff(data);}catch(error){return {ok:false,href:null,transport:null,reason:error.message};}
  try{
    if(!storage)throw Error('Session storage is unavailable');
    storage.setItem(RACE_SESSION_KEY,JSON.stringify(handoff));
    return {ok:true,href:'index.html?race=1',transport:'session',reason:''};
  }catch{
    // Matching the complete portable bundle also preserves conservative source
    // status. Identical input rows alone do not prove the same pause history.
    try{
      if(!fallbackAttempt?.durable||!fallbackAttempt.playbackAvailable||!validAttempt(fallbackAttempt.id))throw Error('No durable matching attempt');
      const saved=parseReplayBundle(fallbackAttempt.bundle);
      if(hashData(saved)!==hashData(handoff.bundle))throw Error('The saved attempt differs from this target');
      return {ok:true,href:'index.html?race-attempt='+encodeURIComponent(fallbackAttempt.id),transport:'attempt',reason:'Session storage is unavailable; the existing saved attempt will be reverified.'};
    }catch{return {ok:false,href:null,transport:null,reason:'This browser could not transfer the target line, and no identical durable attempt is available. Your verified recording remains open. Export Replay + course JSON to retain it, then import it in a theatre tab where session storage is available.'};}
  }
}

/** Root startup integration. loadAttempt(id) returns the ordinary exposed
 * attempt entry. The caller still needs verifyRaceReplay before displaying it. */
export async function readRaceReplay({search=globalThis.location?.search||'',storage=defaultSession(),loadAttempt}={}){
  const query=new URLSearchParams(search),requested=query.has('race')||query.has('race-attempt');
  if(!requested)return {requested:false,ok:false,handoff:null,reason:''};
  try{
    if(query.has('race')&&query.has('race-attempt'))throw Error('This target link contains conflicting handoffs.');
    if(query.has('race')){
      if(query.get('race')!=='1')throw Error('Unsupported target-line link.');
      const value=storage?.getItem(RACE_SESSION_KEY);
      if(!value)throw Error('The target handoff is unavailable in this tab. Return to the theatre and choose Race this line again.');
      return {requested:true,ok:true,handoff:parseRaceHandoff(value),reason:''};
    }
    const id=query.get('race-attempt');
    if(!validAttempt(id)||typeof loadAttempt!=='function')throw Error('The saved target link is unavailable.');
    const entry=await loadAttempt(id);
    if(entry?.id!==id||!entry.bundle||!entry.playbackAvailable)throw Error('This saved target recording is unavailable or incomplete. Open another recording in the theatre.');
    return {requested:true,ok:true,handoff:makeRaceHandoff({bundle:entry.bundle,source:'Local attempt'}),reason:''};
  }catch(error){return {requested:true,ok:false,handoff:null,reason:error.message};}
}

/** Human-readable source context is separate from the player's own eligibility. */
export function raceTargetSummary(handoff){
  const {bundle,source}=handoff,replay=bundle.replay,context=bundle.context;
  const demonstration=context.source==='Controller demonstration'||source==='Controller demonstration';
  const assisted=Boolean(demonstration||context.status==='assisted'||replay.final.assisted||replay.final.falls||bundle.course.mode==='lab'||bundle.course.runPolicy==='practice');
  const invalid=Boolean(context.status==='invalid'||replay.final.invalid);
  const sourceName=demonstration?'Controller demonstration':source||context.source||'Selected recording';
  const status=invalid?'source marked invalid':assisted?'assisted reference':replay.final.done?'recorded finish':'unfinished reference';
  const duration=replay.ticks/replay.identity.hz;
  return {label:bounded(context.label,160,bundle.course.name||'Selected line'),source:sourceName,context:structuredClone(context),status,
    duration,ticks:replay.ticks,hz:replay.identity.hz,finished:Boolean(replay.final.done),assisted,invalid,
    description:sourceName+' · '+status+(!replay.final.done&&status!=='unfinished reference'?' · unfinished':'')+' · '+duration.toFixed(3)+' s',competitiveEligibility:'not-established-by-playback'};
}

/** Rebuild and verify on the game side. No caller-supplied verified flag is
 * trusted, and presentation-only target state never enters the simulation. */
export async function verifyRaceReplay(value,{numericRuntime=globalThis.navigator?.userAgent||'unknown-runtime',signal,onProgress,schedule,chunkTicks,sliceMs}={}){
  const failure=(reason,verification=null)=>({ok:false,target:null,verification,reason,cancelled:Boolean(verification?.cancelled)});
  if(signal?.aborted)return failure('Target-line verification cancelled.',{ok:false,cancelled:true,tick:0,reason:'Target-line verification cancelled.'});
  try{
    const handoff=parseRaceHandoff(value),{course,replay}=handoff.bundle;
    if(replay.identity.physicsVersion!==PHYSICS_VERSION)throw Error('This target uses '+replay.identity.physicsVersion+'; current physics is '+PHYSICS_VERSION+'.');
    const compiled=compileCourse(course),options=gameSimulationOptions(compiled,replay.identity.hz,replay.identity.movementProfile);
    const identity=makeRunIdentity({course,courseId:course.id||'workshop',physicsVersion:PHYSICS_VERSION,hz:options.hz,settings:{...options,numericRuntime}});
    if(identity.key!==replay.identity.key)throw Error('Target course, tick rate or browser/runtime settings differ. A compatible exact recording is required.');
    const verification=await verifyReplayAsync(replay,()=>createSimulation(compiled,options),identity,{signal,onProgress,schedule,chunkTicks,sliceMs});
    if(!verification.ok)return failure(verification.reason,verification);
    const summary=raceTargetSummary(handoff);
    return {ok:true,verification,reason:'',cancelled:false,target:{course,compiled,identity,options,replay,ghost:new GhostTrack(replay,identity),...summary}};
  }catch(error){return failure(error.message);}
}
