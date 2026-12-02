import {accelerate,optimalAngle} from './physics.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';
import {createLabExperiment,experimentDefinitions} from './lab-experiments.mjs';

export const LAB_SCENARIO_SCHEMA='websurf-laboratory/1';
export const LAB_LIMITS=Object.freeze({seconds:30,scenarioBytes:16384});
export const DEFAULT_LAB_PARAMETERS=Object.freeze({hz:66,initial:650,entryYaw:0,angle:90,accel:150,wish:250,cap:30,slope:55,bend:280,bank:130,teleportPolicy:'rotate',surface:'surf'});
const ranges={initial:[0,3500],entryYaw:[-75,75],angle:[-180,180],accel:[0,200],wish:[0,500],cap:[0,100],slope:[10,75],bend:[-1000,1000],bank:[-400,400]};
const policies=['course','coast','fixed','relative','optimal'],modes=new Set(['air',...experimentDefinitions.map(d=>d.id)]),rad=Math.PI/180;
const finite=(value,name)=>{if(typeof value!=='number'||!Number.isFinite(value))throw Error(name+' must be a finite number');return value;};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);

/** A small data-only scenario, safe to exchange as JSON or a URL fragment. */
export function normalizeLabScenario(value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('A Laboratory scenario must be an object');
  for(const key of Object.keys(value))if(!['schema','physicsVersion','experiment','policy','seconds','parameters'].includes(key))throw Error('Unknown scenario field: '+key);
  if(value.schema!==undefined&&value.schema!==LAB_SCENARIO_SCHEMA)throw Error('Unsupported Laboratory scenario schema');
  if(value.physicsVersion!==undefined&&value.physicsVersion!==PHYSICS_VERSION)throw Error('Scenario requires '+value.physicsVersion+'; this build uses '+PHYSICS_VERSION);
  const experiment=value.experiment??'air',policy=value.policy??'course',seconds=value.seconds??5;
  if(!modes.has(experiment))throw Error('Unknown Laboratory experiment');
  if(!policies.includes(policy))throw Error('Unknown Laboratory input policy');
  finite(seconds,'Duration');if(seconds<.5||seconds>LAB_LIMITS.seconds)throw Error('Duration must be between 0.5 and 30 seconds');
  const supplied=value.parameters??{};if(!supplied||typeof supplied!=='object'||Array.isArray(supplied))throw Error('Scenario parameters must be an object');
  for(const key of Object.keys(supplied))if(!Object.hasOwn(DEFAULT_LAB_PARAMETERS,key))throw Error('Unknown Laboratory parameter: '+key);
  const parameters={...DEFAULT_LAB_PARAMETERS,...supplied};
  if(![66,100].includes(parameters.hz))throw Error('Laboratory tick rate must be 66 or 100 Hz');
  for(const [key,[min,max]] of Object.entries(ranges)) {finite(parameters[key],key);if(parameters[key]<min||parameters[key]>max)throw Error(key+' is outside its Laboratory bounds');}
  if(!['align','rotate','preserve','reset'].includes(parameters.teleportPolicy))throw Error('Unknown teleport policy');
  if(!['surf','ice','grip','bounce'].includes(parameters.surface))throw Error('Unknown Laboratory surface');
  return Object.freeze({schema:LAB_SCENARIO_SCHEMA,physicsVersion:PHYSICS_VERSION,experiment,policy,seconds,parameters:Object.freeze(parameters)});
}
export function parseLabScenario(text) {
  if(typeof text!=='string'||text.length>LAB_LIMITS.scenarioBytes)throw Error('Laboratory scenario exceeds the 16 KiB limit');
  let value;try{value=JSON.parse(text);}catch{throw Error('Laboratory scenario is not valid JSON');}
  return normalizeLabScenario(value);
}
export function encodeLabScenario(scenario) {return '#lab='+encodeURIComponent(JSON.stringify(normalizeLabScenario(scenario)));}
export function decodeLabScenario(fragment) {
  if(typeof fragment!=='string'||!fragment.startsWith('#lab='))throw Error('This is not a Laboratory scenario link');
  if(fragment.length>LAB_LIMITS.scenarioBytes*3)throw Error('Laboratory link is too large');
  let text;try{text=decodeURIComponent(fragment.slice(5));}catch{throw Error('Laboratory link has invalid encoding');}
  return parseLabScenario(text);
}

export const labPresets=Object.freeze([
  {id:'entry-reference',name:'Reference ramp entry',scenario:{experiment:'entry',seconds:3}},
  {id:'fast-seam',name:'3,500 u/s seam crossing',scenario:{experiment:'seam',seconds:1,parameters:{initial:3500}}},
  {id:'bank-transfer',name:'Matched taper & bank',scenario:{experiment:'transition',seconds:5,parameters:{initial:850}}},
  {id:'carrier-release',name:'Walk, then leave a carrier',scenario:{experiment:'carrier',seconds:2}},
  {id:'turntable-release',name:'Release from a turntable',scenario:{experiment:'turntable',seconds:2}},
  {id:'bounce-release',name:'Bounce with jump held',scenario:{experiment:'bounce',seconds:2,parameters:{initial:900}}},
  {id:'checkpoint-crossing',name:'Checkpoint before a void',scenario:{experiment:'checkpoint',seconds:1,parameters:{initial:3500}}},
  {id:'portal-occupancy',name:'Portal / booster overlap',scenario:{experiment:'portal-boost',seconds:1,parameters:{initial:3500,teleportPolicy:'preserve'}}},
  {id:'finite-edge',name:'Support ends at the edge',scenario:{experiment:'edge',seconds:2,parameters:{initial:1000}}}
]);

export function wishFromInput(input) {
  const yaw=input.yaw||0,x=-Math.sin(yaw)*(input.forward||0)+Math.cos(yaw)*(input.strafe||0),z=-Math.cos(yaw)*(input.forward||0)-Math.sin(yaw)*(input.strafe||0),length=Math.hypot(x,z);
  return length?[x/length,0,z/length]:[0,0,0];
}
function angleWish(state,scenario) {
  const p=scenario.parameters,base=Math.atan2(state.velocity[2],state.velocity[0]);let angle=p.angle*rad;
  if(scenario.policy==='relative')angle+=base;
  if(scenario.policy==='optimal')angle=base+optimalAngle(Math.hypot(state.velocity[0],state.velocity[2]),scenario.experiment==='air'?p.cap:30,(scenario.experiment==='air'?p.accel*p.wish:150*250)/p.hz);
  return [Math.cos(angle),0,Math.sin(angle)];
}
function inputFor(fixture,state,scenario) {
  let input;
  if(scenario.policy==='coast')input={yaw:state.yaw,pitch:state.pitch};
  else if(fixture&&scenario.policy==='course')input=fixture.script(state.tick+1,state);
  else {const wish=angleWish(state,scenario);input={forward:1,yaw:Math.atan2(-wish[0],-wish[2])};}
  return {forward:clamp(Number(input.forward)||0,-1,1),strafe:clamp(Number(input.strafe)||0,-1,1),jump:!!input.jump,yaw:Number.isFinite(input.yaw)?input.yaw:state.yaw,pitch:Number.isFinite(input.pitch)?input.pitch:state.pitch};
}
function snapshot(state,input,wish,previous) {
  const velocity=[...state.velocity],normal=[...state.normal],speed=Math.hypot(velocity[0],velocity[2]),normalLength=Math.hypot(...normal),trace=state.trace;
  return {
    tick:state.tick,time:state.time,position:[...state.position],velocity,normal,contact:state.contact,surface:state.surface||'surf',input:{...input},wish:[...wish],
    horizontalSpeed:speed,totalSpeed:Math.hypot(...velocity),wishProjection:dot(previous,wish),speedGain:speed-Math.hypot(previous[0],previous[2]),
    surfaceSpeed:normalLength>.5?Math.sqrt(Math.max(0,dot(velocity,velocity)-dot(velocity,normal)**2)):null,
    falls:state.falls||0,assisted:!!state.assisted,invalid:state.invalid||false,done:!!state.done,events:structuredClone(state.events||[]),metrics:{...state.metrics},
    contacts:trace?structuredClone(trace.contacts):[],segments:trace?structuredClone(trace.segments):[],triggers:trace?structuredClone(trace.triggers):[],discontinuities:trace?structuredClone(trace.discontinuities||[]):[],traceOmitted:trace?{...trace.omitted}:{contacts:0,segments:0,triggers:0}
  };
}

/** A bounded, deterministic inspection recording. Scrubbing these independent
 * snapshots never rewinds or changes the authoritative simulation instance. */
export function createLabSession(value={}) {
  const scenario=normalizeLabScenario(value),parameters=scenario.parameters,hz=parameters.hz,limit=Math.round(scenario.seconds*hz);
  const fixture=scenario.experiment==='air'?null:createLabExperiment(scenario.experiment,{...parameters,trace:true});
  const air={tick:0,time:0,position:[0,0,0],velocity:[parameters.initial,0,0],yaw:0,pitch:0,contact:'AIR',normal:[0,0,0],surface:'surf',events:[],metrics:{candidates:0,contacts:0,motionSlices:1}};
  const state=()=>fixture?fixture.sim.state:air,initial=state(),history=[snapshot(initial,{forward:0,strafe:0,jump:false,yaw:initial.yaw,pitch:initial.pitch},[0,0,0],initial.velocity)];
  function step() {
    const before=state();if(before.tick>=limit||before.done)return history.at(-1);
    const previous=[...before.velocity],input=inputFor(fixture,before,scenario),wish=wishFromInput(input);
    if(fixture)fixture.sim.step(input);
    else {air.velocity=accelerate(air.velocity,wish,parameters.cap,parameters.accel*parameters.wish/hz).map(v=>clamp(v,-3500,3500));air.position=air.position.map((v,i)=>v+air.velocity[i]/hz);air.tick++;air.time=air.tick/hz;air.yaw=input.yaw;}
    const record=snapshot(state(),input,wish,previous);history.push(record);return record;
  }
  function run() {while(state().tick<limit&&!state().done)step();return history;}
  return {scenario,fixture,history,step,run,get complete(){return state().tick>=limit||!!state().done;},get state(){return state();}};
}

export function summarizeLabHistory(history) {
  const last=history.at(-1),contactTicks={AIR:0,GROUND:0,SURF:0,WALL:0};let peak=0,contacts=0,candidates=0,maxCandidates=0,distance=0,largestLoss=null;
  for(let i=1;i<history.length;i++) {const r=history[i];peak=Math.max(peak,r.horizontalSpeed);contacts+=r.metrics.contacts||0;candidates+=r.metrics.candidates||0;maxCandidates=Math.max(maxCandidates,r.metrics.candidates||0);contactTicks[r.contact]=(contactTicks[r.contact]||0)+1;
    if(!r.events.some(e=>e.type==='teleport'||e.type==='recover'))distance+=Math.hypot(...r.position.map((x,j)=>x-history[i-1].position[j]));
    if(r.speedGain<0&&(!largestLoss||r.speedGain<largestLoss.gain))largestLoss={tick:r.tick,time:r.time,gain:r.speedGain,contact:r.contact,id:r.contacts.at(-1)?.id??null};
  }
  return {ticks:last.tick,seconds:last.time,position:[...last.position],velocity:[...last.velocity],horizontalSpeed:last.horizontalSpeed,peak,contacts,candidates,maxCandidates,distance,contactTicks,largestLoss,falls:last.falls,assisted:last.assisted,invalid:last.invalid,done:last.done};
}
export function contactTimeline(history) {
  const spans=[];
  for(let i=1;i<history.length;i++) {const r=history[i],previous=spans.at(-1),start=history[i-1].time;if(previous&&previous.contact===r.contact&&previous.surface===r.surface){previous.end=r.time;previous.endTick=r.tick;}else spans.push({start,end:r.time,startTick:r.tick,endTick:r.tick,contact:r.contact,surface:r.surface});}
  return spans;
}

/** 66 and 100 Hz share exact tick boundaries every half second. Comparisons
 * use those authoritative samples; no resampled trajectory is called physics. */
export function compareLabSessions(value={}) {
  const scenario=normalizeLabScenario(value),runs=[66,100].map(hz=>{const session=createLabSession({...scenario,parameters:{...scenario.parameters,hz}});session.run();return {hz,history:session.history,summary:summarizeLabHistory(session.history),scenario:session.scenario};});
  const shared=[];
  for(let time=0;time<=Math.min(...runs.map(r=>r.summary.seconds))+1e-8;time+=.5) {
    const a=runs[0].history[Math.round(time*66)],b=runs[1].history[Math.round(time*100)];if(!a||!b)continue;
    shared.push({time,tick66:a.tick,tick100:b.tick,positionDistance:Math.hypot(...a.position.map((v,i)=>v-b.position[i])),speedDelta:b.horizontalSpeed-a.horizontalSpeed,contact66:a.contact,contact100:b.contact});
  }
  const events=runs.map(run=>{const counts=new Map(),map=new Map();for(const record of run.history)for(const event of record.events){const base=event.type+':'+event.id,n=counts.get(base)||0;counts.set(base,n+1);map.set(base+':'+n,{type:event.type,id:event.id,time:record.time,tick:record.tick});}return map;});
  const eventDeltas=[];for(const [key,a] of events[0]) {const b=events[1].get(key);if(b)eventDeltas.push({type:a.type,id:a.id,tick66:a.tick,tick100:b.tick,time66:a.time,time100:b.time,deltaSeconds:b.time-a.time});}
  return {runs,shared,eventDeltas,unmatchedEvents:{hz66:[...events[0].keys()].filter(k=>!events[1].has(k)).length,hz100:[...events[1].keys()].filter(k=>!events[0].has(k)).length},maxSharedPositionDistance:Math.max(0,...shared.map(r=>r.positionDistance))};
}

const csvCell=value=>{const text=String(value??'');return /[",\n\r]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;};
export function laboratoryCSV(session,kind='trajectory') {
  const s=session.scenario,p=s.parameters,prefix=[s.physicsVersion,p.hz,s.experiment];let header,rows;
  if(kind==='contacts') {
    header=['physics_version','hz','experiment','tick','time','object_id','kind','surface','response','x','y','z','nx','ny','nz','incoming_vx','incoming_vy','incoming_vz','outgoing_vx','outgoing_vy','outgoing_vz','body_vx','body_vy','body_vz','separating','trace_contacts_omitted'];
    rows=session.history.flatMap(r=>r.contacts.map(c=>[...prefix,c.tick,c.time,c.id,c.kind,c.surface,c.response,...c.position,...c.normal,...c.incoming,...c.outgoing,...c.bodyVelocity,c.separating,r.traceOmitted.contacts||0]));
  } else if(kind==='trajectory') {
    header=['physics_version','hz','experiment','tick','time','x','y','z','vx','vy','vz','nx','ny','nz','horizontal_speed','wish_projection','speed_gain','contact','events','candidates','contacts','input_forward','input_strafe','input_jump','yaw','pitch','wx','wy','wz','surface','surface_speed','motion_slices','falls','assisted','invalid','policy','initial_speed','wish_angle','air_acceleration','wish_speed','air_cap','ramp_angle','bend','bank','teleport_policy','entry_heading'];
    rows=session.history.map(r=>[...prefix,r.tick,r.time,...r.position,...r.velocity,...r.normal,r.horizontalSpeed,r.wishProjection,r.speedGain,r.contact,r.events.map(e=>e.type).join('|'),r.metrics.candidates||0,r.metrics.contacts||0,r.input.forward,r.input.strafe,r.input.jump,r.input.yaw,r.input.pitch,...r.wish,r.surface,r.surfaceSpeed,r.metrics.motionSlices||1,r.falls,r.assisted,r.invalid,s.policy,p.initial,p.angle,p.accel,p.wish,p.cap,p.slope,p.bend,p.bank,p.teleportPolicy,p.entryYaw]);
  } else throw Error('Unknown Laboratory CSV format');
  return [header,...rows].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
}
