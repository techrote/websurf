import {hashData,validateRunIdentity,REPLAY_LIMITS} from './replay.mjs';
import {makeReplayBundle,parseReplayBundle,THEATRE_BUNDLE_LIMIT} from './replay-session.mjs';

export const ATTEMPT_LIMITS=Object.freeze({entries:12,bytes:8_000_000});
export const ATTEMPT_STATUSES=Object.freeze(['finished','assisted','invalid','incomplete']);
const bounded=(value,limit,fallback='')=>typeof value==='string'?value.slice(0,limit):fallback;
const bytes=value=>new TextEncoder().encode(value).byteLength;
const severity={finished:0,incomplete:1,assisted:2,invalid:3};
const attemptID=replay=>'attempt1-'+hashData(replay);

function statusFor(replay,course,run={}){
  if(run.status==='invalid'||run.invalidReason||replay.final.invalid||!replay.complete)return 'invalid';
  if(run.status==='assisted'||run.assists>0||replay.final.assisted||replay.final.falls||course?.mode==='lab'||course?.runPolicy==='practice')return 'assisted';
  return replay.final.done?'finished':'incomplete';
}

/** Copy at a paused/end boundary, before replacing the source simulation. */
export function captureAttempt({course,replay,run={},label,savedAt=Date.now()}={}){
  const bundle=makeReplayBundle({course,replay});
  if(!bundle.course)throw Error('An attempt recording needs its exact course document.');
  if(!Number.isSafeInteger(savedAt)||savedAt<0||savedAt>8_640_000_000_000_000)throw Error('Invalid attempt save time.');
  const r=bundle.replay,status=statusFor(r,bundle.course,run||{}),source=run?.result||run||{};
  const reason=bounded(run?.invalidReason||source.reason||(Array.isArray(run?.assistReasons)?run.assistReasons:[]).join(' · ')||r.reason,400);
  let sampledPeak=Math.hypot(r.initial.velocity[0],r.initial.velocity[2]);for(const sample of r.samples)sampledPeak=Math.max(sampledPeak,sample[6]);
  const supplied=Number.isFinite(run?.maxSpeed)&&run.maxSpeed>=sampledPeak;
  const courseName=bounded(course.name,100,r.identity.courseId),name=bounded(label,160,courseName+' / attempt');
  bundle.context={label:name,status,reason,source:'Local attempt',competitiveEligibility:'not-established-by-playback'};
  const bundleJSON=JSON.stringify(bundle);
  return {version:1,id:attemptID(r),savedAt,identity:structuredClone(r.identity),courseName,label:name,status,reason,
    ticks:r.ticks,time:r.ticks/r.identity.hz,finished:Boolean(r.final.done),falls:r.final.falls,
    maxSpeed:supplied?run.maxSpeed:sampledPeak,peakSource:supplied?'run-observation':'replay-samples',
    recordingComplete:r.complete===true,bundleJSON,recordingBytes:bytes(bundleJSON)};
}

/** Check summaries separately so one damaged recording need not erase them. */
export function normalizeAttempt(value,{salvage=true}={}){
  if(!value||value.version!==1||!/^attempt1-[a-f0-9]{16}$/.test(value.id||''))throw Error('Invalid attempt entry.');
  validateRunIdentity(value.identity);
  if(!Number.isSafeInteger(value.savedAt)||value.savedAt<0||value.savedAt>8_640_000_000_000_000)throw Error('Invalid attempt date.');
  if(!ATTEMPT_STATUSES.includes(value.status)||!Number.isInteger(value.ticks)||value.ticks<1||value.ticks>value.identity.hz*REPLAY_LIMITS.seconds)throw Error('Invalid attempt status or duration.');
  if(!Number.isInteger(value.falls)||value.falls<0||!Number.isFinite(value.maxSpeed)||value.maxSpeed<0)throw Error('Invalid attempt measurements.');
  const record={version:1,id:value.id,savedAt:value.savedAt,identity:structuredClone(value.identity),courseName:bounded(value.courseName,100,value.identity.courseId),
    label:bounded(value.label,160,value.identity.courseId),status:value.status,reason:bounded(value.reason,400),ticks:value.ticks,time:value.ticks/value.identity.hz,
    finished:Boolean(value.finished),falls:value.falls,maxSpeed:value.maxSpeed,peakSource:value.peakSource==='run-observation'?'run-observation':'replay-samples',recordingComplete:Boolean(value.recordingComplete),bundleJSON:null,recordingBytes:0};
  let warning='';
  if(value.bundleJSON!==null&&value.bundleJSON!==undefined){
    try{
      if(typeof value.bundleJSON!=='string'||value.bundleJSON.length>THEATRE_BUNDLE_LIMIT)throw Error('Attempt recording exceeds the portable limit.');
      const bundle=parseReplayBundle(value.bundleJSON),replay=bundle.replay;
      if(!bundle.course||attemptID(replay)!==record.id||replay.identity.key!==record.identity.key||replay.ticks!==record.ticks)throw Error('Attempt recording does not match its summary.');
      const physicalStatus=statusFor(replay,bundle.course);
      if(severity[physicalStatus]>severity[record.status])record.status=physicalStatus;
      record.finished=Boolean(replay.final.done);record.falls=replay.final.falls;record.recordingComplete=replay.complete===true;
      record.bundleJSON=JSON.stringify({...bundle,context:{...bundle.context,label:record.label,status:record.status,reason:record.reason,source:'Local attempt',competitiveEligibility:'not-established-by-playback'}});record.recordingBytes=bytes(record.bundleJSON);
    }catch(error){if(!salvage)throw error;warning='A damaged attempt recording was ignored; its summary remains available.';}
  }
  return {record,warning};
}

export function summarizeAttempt(record){
  const {bundleJSON,...summary}=record;
  return {...structuredClone(summary),recordingAvailable:typeof bundleJSON==='string',playbackAvailable:typeof bundleJSON==='string'&&record.recordingComplete};
}
export function exposeAttempt(record){
  if(!record)return null;const bundle=record.bundleJSON?parseReplayBundle(record.bundleJSON):null;
  if(bundle)bundle.context={...bundle.context,label:record.label,status:record.status,reason:record.reason,competitiveEligibility:'not-established-by-playback'};
  return {...summarizeAttempt(record),bundle};
}

export function boundAttempts(records,{entries=ATTEMPT_LIMITS.entries,byteBudget=ATTEMPT_LIMITS.bytes}={}){
  entries=Math.max(1,Math.min(ATTEMPT_LIMITS.entries,Number.isInteger(entries)?entries:ATTEMPT_LIMITS.entries));
  byteBudget=Math.max(0,Math.min(ATTEMPT_LIMITS.bytes,Number.isFinite(byteBudget)?byteBudget:ATTEMPT_LIMITS.bytes));
  const sorted=[...records].sort((a,b)=>b.savedAt-a.savedAt||a.id.localeCompare(b.id)),unique=new Map();
  for(const source of sorted){const current=unique.get(source.id);if(!current)unique.set(source.id,{...source,identity:structuredClone(source.identity)});
    else if(severity[source.status]>severity[current.status]){current.status=source.status;current.reason=source.reason;}}
  const kept=[...unique.values()].slice(0,entries);let recordingBytes=kept.reduce((sum,record)=>sum+record.recordingBytes,0),droppedRecordings=0;
  for(let i=kept.length-1;i>=0&&recordingBytes>byteBudget;i--){const record=kept[i];if(record.bundleJSON){recordingBytes-=record.recordingBytes;record.bundleJSON=null;record.recordingBytes=0;droppedRecordings++;}}
  return {records:kept,recordingBytes,droppedRecordings,droppedSummaries:Math.max(0,unique.size-kept.length)};
}

export function readAttemptRecords(values){
  const records=[];let warning='';
  if(!Array.isArray(values))return {...boundAttempts([]),warning:'Saved attempts could not be read.'};
  for(const value of values.slice(0,ATTEMPT_LIMITS.entries+1)){
    try{const result=normalizeAttempt(value);records.push(result.record);warning ||= result.warning;}catch{warning='An invalid saved attempt was ignored.';}
  }
  if(values.length>ATTEMPT_LIMITS.entries)warning ||= 'Extra saved attempts exceeded the library limit.';
  const bounded=boundAttempts(records);if(bounded.droppedRecordings)warning ||= 'Older attempt recordings exceeded the library budget; summaries remain.';
  return {...bounded,warning};
}
