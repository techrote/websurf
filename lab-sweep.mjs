import {normalizeLabScenario,createLabSession} from './lab-analysis.mjs';
import {PLAYER_CLEARANCE} from './simulation.mjs';

export const LAB_SWEEP_LIMITS=Object.freeze({axisValues:5,cells:50,seconds:5,ticksPerBatch:32,millisecondsPerBatch:8});
export const LAB_SWEEP_EXPERIMENTS=Object.freeze(['entry','edge','transition']);
const defaults={headings:[-30,-15,0,15,30],speeds:[350,650,950,1250,1550],rates:[66,100]},dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0),subtract=(a,b)=>a.map((v,i)=>v-b[i]);
function axis(values,name,low,high) {
  if(!Array.isArray(values)||!values.length||values.length>LAB_SWEEP_LIMITS.axisValues||values.some((value,i)=>typeof value!=='number'||!Number.isFinite(value)||value<low||value>high||(i&&value<=values[i-1])))throw Error(name+' must contain 1–5 increasing finite values within '+low+'…'+high);
  return Object.freeze([...values]);
}
export function normalizeSweepConfig(value={}) {
  const scenario=normalizeLabScenario(value.scenario??{experiment:'entry',policy:'coast',seconds:3});
  if(!LAB_SWEEP_EXPERIMENTS.includes(scenario.experiment))throw Error('Sweep supports ramp entry, finite edge and matched transfer fixtures');
  if(!['coast','course'].includes(scenario.policy))throw Error('Sweep input policy must be coast or fixture steering');
  if(scenario.seconds>LAB_SWEEP_LIMITS.seconds)throw Error('Sweep observation window is limited to five seconds');
  const headings=axis(value.headings??defaults.headings,'Entry headings',-75,75),speeds=axis(value.speeds??defaults.speeds,'Launch speeds',100,3500),rates=value.rates??defaults.rates;
  if(!Array.isArray(rates)||!rates.length||rates.length>2||rates.some((hz,i)=>![66,100].includes(hz)||rates.indexOf(hz)!==i))throw Error('Sweep rates must be 66 and/or 100 Hz without duplicates');
  const cells=headings.length*speeds.length*rates.length;if(cells>LAB_SWEEP_LIMITS.cells)throw Error('Sweep exceeds its fifty-cell work budget');
  return Object.freeze({scenario,headings,speeds,rates:Object.freeze([...rates]),cells});
}
function sectionCrossing(section,segment,tick) {
  const a=dot(subtract(segment.a,section.center),section.forward),b=dot(subtract(segment.b,section.center),section.forward),duration=segment.t1-segment.t0;
  if(!(a<0&&b>=0)||duration<=1e-12)return null;
  const fraction=-a/(b-a),position=segment.a.map((v,i)=>v+(segment.b[i]-v)*fraction),left=subtract(section.left,section.center),leftWidth=Math.hypot(left[0],left[2]),leftAxis=[left[0]/leftWidth,0,left[2]/leftWidth],lateral=dot(subtract(position,section.center),leftAxis),edge=lateral>=0?section.left:section.right;
  const width=edge?Math.hypot(edge[0]-section.center[0],edge[2]-section.center[2]):null,withinWidth=!!edge&&Math.abs(lateral)<=width+1e-8,surfaceHeight=withinWidth?section.center[1]+(edge[1]-section.center[1])*Math.abs(lateral)/width:null;
  return {tick,time:segment.t0+duration*fraction,position,lateral,withinWidth,surfaceHeight,footHeight:position[1]-PLAYER_CLEARANCE,footClearance:surfaceHeight===null?null:position[1]-PLAYER_CLEARANCE-surfaceHeight,horizontalSpeed:Math.hypot(segment.b[0]-segment.a[0],segment.b[2]-segment.a[2])/duration};
}
export function summarizeSweepSession(session) {
  const {scenario,history,fixture}=session,last=history.at(-1);let firstContact=null,exit=null,contacts=0,traceOmitted=0,lastContactTime=null;
  for(const record of history) {
    contacts+=record.metrics.contacts||0;traceOmitted+=Object.values(record.traceOmitted||{}).reduce((sum,n)=>sum+n,0);
    for(const hit of record.contacts) {
      lastContactTime=hit.time;
      if(!firstContact) {
        const relativeIn=subtract(hit.incoming,hit.bodyVelocity),relativeOut=subtract(hit.outgoing,hit.bodyVelocity),normalIn=dot(relativeIn,hit.normal),normalOut=dot(relativeOut,hit.normal),tangentIn=Math.sqrt(Math.max(0,dot(relativeIn,relativeIn)-normalIn**2)),tangentOut=Math.sqrt(Math.max(0,dot(relativeOut,relativeOut)-normalOut**2));
        firstContact={tick:hit.tick,time:hit.time,id:hit.id,normal:[...hit.normal],incomingNormal:normalIn,outgoingNormal:normalOut,incomingTangent:tangentIn,outgoingTangent:tangentOut,tangentRatio:tangentIn>1e-8?tangentOut/tangentIn:null};
      }
    }
    if(!exit&&fixture?.exit)for(const segment of record.segments){exit=sectionCrossing(fixture.exit,segment,record.tick);if(exit)break;}
  }
  const outcome=last.invalid?'invalid':last.falls?'recovered':traceOmitted?'trace-incomplete':exit?!exit.withinWidth?'exit-outside-width':exit.footClearance<0?'exit-below-profile':'exit-with-clearance':firstContact?'contact-in-window':'no-contact-in-window';
  const final={tick:last.tick,time:last.time,position:[...last.position],velocity:[...last.velocity],normal:[...last.normal],contact:last.contact,horizontalSpeed:last.horizontalSpeed,falls:last.falls,assisted:last.assisted,invalid:last.invalid};
  return {scenario,hz:scenario.parameters.hz,launchSpeed:scenario.parameters.initial,entryYaw:scenario.parameters.entryYaw,requestedSeconds:scenario.seconds,observedSeconds:last.time,outcome,firstContact,lastContactTime,contacts,traceOmitted,exit,speedRatio:(exit?.horizontalSpeed??last.horizontalSpeed)/scenario.parameters.initial,ratioReference:exit?'exit-plane':'window-end',final};
}

/** Small cooperative job. Only the current cell keeps trajectory history; the
 * returned grid contains observations and reproducible scenario data. */
export async function runLabSweep(value={},options={}) {
  const config=normalizeSweepConfig(value),records=[],signal=options.signal,yieldTask=options.yieldTask??(()=>new Promise(resolve=>setTimeout(resolve,0)));
  const report={config,records,completed:0,planned:config.cells,cancelled:false};
  options.onProgress?.({completed:0,planned:config.cells});
  outer:for(const hz of config.rates)for(const [row,initial] of config.speeds.entries())for(const [column,entryYaw] of config.headings.entries()) {
    if(signal?.aborted){report.cancelled=true;break outer;}
    const scenario=normalizeLabScenario({...config.scenario,parameters:{...config.scenario.parameters,hz,initial,entryYaw}}),session=createLabSession(scenario);let batch=0,start=performance.now();
    while(!session.complete) {
      if(signal?.aborted){report.cancelled=true;break outer;}
      session.step();batch++;
      if(batch>=LAB_SWEEP_LIMITS.ticksPerBatch||performance.now()-start>=LAB_SWEEP_LIMITS.millisecondsPerBatch){await yieldTask();batch=0;start=performance.now();}
    }
    if(signal?.aborted){report.cancelled=true;break outer;}
    const record={id:hz+'-'+row+'-'+column,row,column,...summarizeSweepSession(session)};records.push(record);report.completed=records.length;options.onCell?.(record,{completed:report.completed,planned:report.planned});options.onProgress?.({completed:report.completed,planned:report.planned});await yieldTask();
  }
  report.cancelled=report.cancelled||!!signal?.aborted;return report;
}

/** A selected cell is recomputed through the same actual fixture runner. */
export function inspectSweepCell(record) {
  const config=normalizeSweepConfig({scenario:record.scenario,headings:[record.entryYaw],speeds:[record.launchSpeed],rates:[record.hz]}),session=createLabSession(config.scenario);session.run();
  if(JSON.stringify(summarizeSweepSession(session).final)!==JSON.stringify(record.final))throw Error('Selected cell no longer reproduces its recorded state');
  return session;
}
const csvCell=value=>{const text=String(value??'');return /[",\n\r]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;};
export function sweepCSV(report) {
  if(!report?.config||!Array.isArray(report.records))throw Error('No sweep recording is available');
  const header=['physics_version','experiment','policy','requested_seconds','observed_seconds','hz','launch_speed','entry_heading','outcome','speed_ratio','ratio_reference','first_contact_tick','first_contact_time','first_contact_object','first_nx','first_ny','first_nz','first_incoming_tangent','first_outgoing_tangent','first_tangent_ratio','resolved_contacts','last_contact_time','final_contact','exit_time','exit_within_width','exit_foot_clearance','falls','invalid','trace_records_omitted','completed_cells','planned_cells','cancelled','scenario_json'];
  const rows=report.records.map(r=>[r.scenario.physicsVersion,r.scenario.experiment,r.scenario.policy,r.requestedSeconds,r.observedSeconds,r.hz,r.launchSpeed,r.entryYaw,r.outcome,r.speedRatio,r.ratioReference,r.firstContact?.tick,r.firstContact?.time,r.firstContact?.id,...(r.firstContact?.normal??['','','']),r.firstContact?.incomingTangent,r.firstContact?.outgoingTangent,r.firstContact?.tangentRatio,r.contacts,r.lastContactTime,r.final.contact,r.exit?.time,r.exit?.withinWidth,r.exit?.footClearance,r.final.falls,r.final.invalid,r.traceOmitted,report.completed,report.planned,report.cancelled,JSON.stringify(r.scenario)]);
  return [header,...rows].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
}
