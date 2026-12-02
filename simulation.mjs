import {accelerate, clip, groundFriction, projectContactVelocity} from './physics.mjs';
import {CLASSIC_MOVEMENT,validateMovementProfile} from './movement-profile.mjs';
import {dot, sub, add, scale, normalize, rotateY, sweepBox, triangleRecord, pointInTriangle, triangleEdgeExit, sweepTriangle, createBroadphase, segmentBounds} from './collision.mjs';

// Movement, collision, trigger ordering and motion sampling share this identity.
// Personal bests and replays must also include the selected tick rate.
export const PHYSICS_VERSION = 'websurf-surf-renaissance-4';
export const PLAYER_CLEARANCE = 16;
export const SIMULATION_LIMITS = Object.freeze({maxSpeed:3500,maxContacts:12,maxContactPlanes:12,maxMotionSlices:8,rotationSliceDegrees:2,maxMotionChordError:.25,maxReplayTicks:100*60*30});
export const CONTACT_TRACE_LIMITS = Object.freeze({contacts:256,segments:128,triggers:256});
const freshTrace=()=>({contacts:[],segments:[],triggers:[],discontinuities:[],omitted:{contacts:0,segments:0,triggers:0}});
const RAD=Math.PI/180,TAU=Math.PI*2,EPS=.001;
const SOLIDS=new Set(['wall','floor','ceiling','platform','gate']);
const TRIGGERS=new Set(['booster','teleport','split','checkpoint','finish','void','gravity']);
const finite3=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const axisVector=a=>Array.isArray(a)?normalize(a):a==='x'?[1,0,0]:a==='z'?[0,0,1]:[0,1,0];

/** Analytic motion shared by rendering and collision. Time is seconds.
 * phase is cycles; rotation is degrees per period for rotate, amplitude for oscillate.
 * Translate by offset and rotate around pivot by yaw (radians). Render world vertices
 * with a pivot parent, or subtract pivot before assigning parent position/rotation.
 */
export function sampleMotion(object,time=0) {
  const pivot=object.pivot||object.origin||object.pos||[0,0,0],m=object.motion;
  if(!m)return {offset:[0,0,0],yaw:0,velocity:[0,0,0],angularVelocity:0,pivot};
  const period=Math.max(.5,Number(m.period)||4),phase=Number(m.phase)||0,rotation=Number(m.rotation)||0;
  const u=time/period+phase,s=Math.sin(TAU*u),c=Math.cos(TAU*u),axis=axisVector(m.axis),amplitude=Number(m.amplitude)||0;
  return {offset:scale(axis,amplitude*s),yaw:(m.type==='rotate'?rotation*u:rotation*s)*RAD,velocity:scale(axis,amplitude*TAU/period*c),angularVelocity:(m.type==='rotate'?rotation/period:rotation*TAU/period*c)*RAD,pivot};
}
export function transformPoint(point,pose) {return add(add(pose.pivot,pose.offset),rotateY(sub(point,pose.pivot),pose.yaw));}
function inversePoint(point,pose) {return add(pose.pivot,rotateY(sub(sub(point,pose.offset),pose.pivot),-pose.yaw));}
function pointVelocity(point,pose) {const r=sub(point,add(pose.pivot,pose.offset));return add(pose.velocity,[pose.angularVelocity*r[2],0,-pose.angularVelocity*r[0]]);}
function boxLocal(point,object,time) {return rotateY(sub(inversePoint(point,sampleMotion(object,time)),object.pos),-(object.yaw||0)*RAD);}
function volumeSweep(object,a,b,t0,t1,pad=0) {return sweepBox(boxLocal(a,object,t0),boxLocal(b,object,t1),object.size.map(v=>v/2+pad));}
function boundsForBox(o) {
  const a=(o.yaw||0)*RAD,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),half=[(o.size[0]*c+o.size[2]*s)/2,o.size[1]/2,(o.size[0]*s+o.size[2]*c)/2];
  return {min:o.pos.map((v,i)=>v-half[i]),max:o.pos.map((v,i)=>v+half[i])};
}
export function compileCollisionWorld(compiled) {
  const staticRecords=[],dynamicRecords=[],triggers=[],records=[];let order=0;
  for(const [index,source] of compiled.objects.entries()) {
    const object={...source,id:String(source.id??(source.object!==undefined?'object-'+source.object:'stage-'+source.stage+'-'+index))};
    if(object.triangles&&!object.pivot&&!object.origin&&!object.pos) {const points=object.triangles.flat();object.pivot=[0,1,2].map(i=>points.reduce((s,p)=>s+p[i],0)/Math.max(1,points.length));}
    if(object.kind==='ramp') {
      for(const vertices of object.triangles||[]) {
        const triangle=triangleRecord(vertices);if(dot(triangle.n,triangle.n)<.99)continue;
        const record={...triangle,triangle,object,type:'triangle',order:order++};records.push(record);(object.motion?dynamicRecords:staticRecords).push(record);
      }
    } else if(SOLIDS.has(object.kind)) {
      const record={...boundsForBox(object),object,type:'box',order:order++};records.push(record);(object.motion?dynamicRecords:staticRecords).push(record);
    } else if(TRIGGERS.has(object.kind))triggers.push(object);
  }
  return {records,staticRecords,dynamicRecords,triggers,broadphase:createBroadphase(staticRecords),triangles:records.filter(r=>r.type==='triangle').length};
}

/** Pure fixed-tick simulation: no wall clock, renderer, storage or DOM. Position is
 * the camera/eye reference. Ramp foot point is position-[0,16,0], boxes pad by 16.
 */
export function createSimulation(compiled,options={}) {
  if(!compiled||!Array.isArray(compiled.objects)||!finite3(compiled.spawn))throw Error('Invalid compiled scene');
  const hz=options.hz??66;if(![66,100].includes(hz))throw Error('Gameplay tick rate must be 66 or 100 Hz');
  const movement=options.movementProfile===undefined?CLASSIC_MOVEMENT:validateMovementProfile(options.movementProfile);
  if(options.movementProfile!==undefined&&options.gravity!==undefined&&options.gravity!==movement.gravity)throw Error('Movement profile gravity mismatch');
  const dt=1/hz,gravity=options.movementProfile===undefined?(Number.isFinite(options.gravity)?options.gravity:800):movement.gravity,launch=Number.isFinite(options.launch)?options.launch:(Number.isFinite(compiled.launch)?compiled.launch:650),world=compileCollisionWorld(compiled);
  const minGeometryY=Math.min(compiled.spawn[1],...world.records.map(r=>r.min[1])),killY=Number.isFinite(options.killY)?options.killY:(Number.isFinite(compiled.killY)?compiled.killY:minGeometryY-1800);
  // Precompute descriptor-derived work bounds once, including moving trigger volumes.
  const movingObjects=[...new Set([...world.dynamicRecords.map(r=>r.object),...world.triggers.filter(o=>o.motion)])];
  let requestedMotionSlices=1;
  for(const object of movingObjects) {
    const m=object.motion,period=Math.max(.5,m.period||4),angularPeak=Math.abs(m.rotation||0)/period*(m.type==='rotate'?1:TAU)*RAD,linearAcceleration=(m.amplitude||0)*(TAU/period)**2;
    requestedMotionSlices=Math.max(requestedMotionSlices,Math.ceil(angularPeak*dt/(SIMULATION_LIMITS.rotationSliceDegrees*RAD)),Math.ceil(Math.sqrt(linearAcceleration*dt*dt/(8*SIMULATION_LIMITS.maxMotionChordError))));
  }
  const terminalVolumes=world.triggers.filter(o=>o.kind==='teleport'||o.kind==='finish'||o.kind==='void');
  // Cull only static terminal boxes. Moving local-frame chords keep the original
  // unconditional sweep; an exact world envelope is not equivalent. The pad
  // affects candidate selection only, never the authoritative trigger volume.
  const terminalPad=1e-6,terminalCoordinateLimit=1e6;
  const terminalRecords=terminalVolumes.map((object,order)=>({object,order,...boundsForBox(object)}));
  const boundedVector=value=>finite3(value)&&value.every(n=>Math.abs(n)<=terminalCoordinateLimit);
  const cullable=record=>!record.object.motion&&boundedVector(record.object.pos)&&boundedVector(record.object.size)&&record.object.size.every(n=>n>=0)&&boundedVector(record.object.pivot||record.object.origin||record.object.pos)&&Number.isFinite(record.object.yaw||0)&&Math.abs(record.object.yaw||0)<=360&&boundedVector(record.min)&&boundedVector(record.max);
  const terminalStatic=terminalRecords.filter(cullable),terminalAlways=terminalRecords.filter(record=>!cullable(record));
  const terminalTree=terminalStatic.length>=8?createBroadphase(terminalStatic):null;
  function terminalCandidates(start,end) {
    if(!terminalTree||!boundedVector(start)||!boundedVector(end))return terminalVolumes;
    const records=[...terminalTree.query(segmentBounds(start,end,terminalPad)),...terminalAlways];records.sort((a,b)=>a.order-b.order);
    return records.map(record=>record.object);
  }
  const tracing=options.trace===true,state={};let checkpoint=null,cooldown=0,touched=new Set(),activeVolumes=new Set(),groundBody=null,lastSurface='surf',movementRecovered=false,sourceTerminal=null,pendingRecovery=null,portalReady=false;
  const event=(type,object={},extra={})=>state.events.push({type,tick:state.tick,id:object.id??type,label:object.label??object.id??type,...extra});
  const spawnYaw=(compiled.yaw||0)*RAD;
  function freshPosition() {state.position=[...compiled.spawn];state.velocity=rotateY([0,0,-launch],spawnYaw);state.yaw=spawnYaw;state.pitch=0;state.contact='AIR';state.normal=[0,0,0];state.surface='surf';groundBody=null;}
  function reset() {
    checkpoint=null;cooldown=0;touched=new Set();activeVolumes=new Set();groundBody=null;lastSurface='surf';sourceTerminal=null;pendingRecovery=null;portalReady=false;
    Object.assign(state,{tick:0,time:0,hz,dt,falls:0,teleports:0,assisted:false,done:false,invalid:false,events:[],normal:[0,0,0],surface:'surf',checkpoint:null,metrics:{triangles:world.triangles,solids:world.records.length,candidates:0,contacts:0,contactPlanes:0,motionSlices:1,budgetHits:0},gravityScale:1});if(tracing)state.trace=freshTrace();freshPosition();return state;
  }
  function recover(reason='fall') {
    movementRecovered=true;state.falls++;state.assisted=true;event('fall',{id:reason},{reason});
    if(checkpoint) {state.position=[...checkpoint.position];state.velocity=[...checkpoint.velocity];state.yaw=checkpoint.yaw;state.pitch=checkpoint.pitch;state.contact='AIR';state.normal=[0,0,0];groundBody=null;}
    else freshPosition();
    cooldown=.35;activeVolumes.clear();event('recover',{id:checkpoint?.id??'spawn'},{checkpoint:!!checkpoint});
  }
  function saveCheckpoint(object,position=state.position,velocity=state.velocity) {checkpoint={position:[...position],velocity:[...velocity],yaw:state.yaw,pitch:state.pitch,id:object.id};state.checkpoint={id:object.id,position:[...position]};event('checkpoint',object,{speed:Math.hypot(velocity[0],velocity[2])});}
  const eligibleTerminal=o=>o.kind==='finish'||o.kind==='void'||(o.kind==='teleport'&&portalReady&&finite3(o.dest));
  function nearestTerminal(start,end,t0,t1) {
    let first=null;
    for(const object of terminalTree?terminalCandidates(start,end):terminalVolumes) {
      if(!eligibleTerminal(object))continue;const hit=volumeSweep(object,start,end,t0,t1);if(!hit)continue;
      const time=t0+(t1-t0)*hit.enter;
      if(!first||time<first.time||(time===first.time&&object.id.localeCompare(first.object.id)<0))first={object,enter:hit.enter,time,position:lerp(start,end,hit.enter),velocity:[...state.velocity]};
    }
    return first;
  }
  function stopSource(hit,start,t0,segments) {sourceTerminal=hit;state.position=[...hit.position];segments.push({a:[...start],b:[...hit.position],t0,t1:hit.time});}
  function deferRecovery(reason,time,events=[],invalid=null) {pendingRecovery={reason,time,events,invalid};}
  function impact(record,start,end,t0,t1) {
    const o=record.object;
    if(record.type==='triangle') {
      const p0=sampleMotion(o,t0),p1=sampleMotion(o,t1),a=o.motion?inversePoint(start,p0):start,b=o.motion?inversePoint(end,p1):end;
      const hit=sweepTriangle(a,b,record.triangle,PLAYER_CLEARANCE);if(!hit)return null;
      const pose=sampleMotion(o,t0+(t1-t0)*hit.enter),n=rotateY(hit.n,pose.yaw),point=lerp(start,end,hit.enter);
      return {...hit,n,object:o,velocity:pointVelocity(point,pose),record,time:t0+(t1-t0)*hit.enter,position:point};
    }
    const localStart=boxLocal(start,o,t0),localEnd=boxLocal(end,o,t1),half=o.size.map(v=>v/2+PLAYER_CLEARANCE),hit=sweepBox(localStart,localEnd,half);if(!hit||hit.axis<0)return null;
    const localPoint=lerp(localStart,localEnd,hit.enter),direction=sub(localEnd,localStart);
    // At a convex box edge, entering one face while leaving or following another
    // only grazes the solid. Keep trigger-volume sweep semantics independent.
    if(localPoint.some((value,i)=>Math.abs(Math.abs(value)-half[i])<=1e-8&&Math.sign(value)*direction[i]>=-1e-9))return null;
    const pose=sampleMotion(o,t0+(t1-t0)*hit.enter),localNormal=[0,0,0];localNormal[hit.axis]=hit.sign;
    const n=rotateY(localNormal,(o.yaw||0)*RAD+pose.yaw),point=lerp(start,end,hit.enter);
    return {...hit,n,object:o,velocity:pointVelocity(point,pose),record,time:t0+(t1-t0)*hit.enter,position:point};
  }
  // Opt-in Laboratory observation. This does not feed collision or movement and
  // allocates no contact history in ordinary gameplay or replay verification.
  function traceContact(hit,incoming,response) {
    if(!tracing)return;
    if(state.trace.contacts.length>=CONTACT_TRACE_LIMITS.contacts){state.trace.omitted.contacts++;return;}
    state.trace.contacts.push({tick:state.tick,time:hit.time,id:hit.object.id,kind:hit.object.kind,surface:hit.object.surface||'surf',position:[...hit.position],normal:[...hit.n],incoming,outgoing:[...state.velocity],bodyVelocity:[...hit.velocity],response,separating:dot(sub(state.velocity,hit.velocity),hit.n)>1e-7});
  }
  function candidates(a,b) {return [...world.broadphase.query(segmentBounds(a,b,PLAYER_CLEARANCE+.1)),...world.dynamicRecords];}
  // Include finite faces that are touching at this impact even if the incoming
  // velocity was leaving them. Clipping against another face can turn it inward.
  // Rebuild at each impact so a departed edge never becomes an infinite wall.
  function contactManifold(pool,hits,time) {
    const planes=[],alternatives=[],tolerance=2*EPS;let preview=[...state.velocity];
    for(const hit of hits)preview=add(clip(sub(preview,hit.velocity),hit.n),hit.velocity);
    const unique=()=>{const result=[];for(const p of [...planes,...alternatives.flat()])if(!result.some(c=>Math.hypot(...sub(c.normal,p.normal))<=1e-10&&Math.abs(c.minimum-p.minimum)<=1e-10))result.push(p);return result;};
    const result=()=>({planes,alternatives,unique:unique()});
    function include(normal,velocity) {
      const minimum=dot(normal,velocity),prior=planes.find(p=>Math.hypot(...sub(p.normal,normal))<=1e-10);
      if(prior)prior.minimum=Math.max(prior.minimum,minimum);else planes.push({normal,minimum});
      return unique().length<=SIMULATION_LIMITS.maxContactPlanes;
    }
    for(const hit of hits)if(!include(hit.n,hit.velocity))return result();
    for(const record of pool) {
      const object=record.object,pose=sampleMotion(object,time),velocity=pointVelocity(state.position,pose);
      if(record.type==='triangle') {
        const local=object.motion?inversePoint(state.position,pose):state.position,foot=[local[0],local[1]-PLAYER_CLEARANCE,local[2]],triangle=record.triangle;
        const direction=rotateY(sub(preview,velocity),-pose.yaw);
        if(Math.abs(dot(sub(foot,triangle.a),triangle.n))<=tolerance&&pointInTriangle(foot,triangle)&&!triangleEdgeExit(foot,direction,triangle)&&!include(rotateY(triangle.n,pose.yaw),velocity))return result();
      } else {
        const local=boxLocal(state.position,object,time),half=object.size.map(v=>v/2+PLAYER_CLEARANCE);
        if(!local.every((v,i)=>Math.abs(v)<=half[i]+tolerance))continue;
        const faces=[];
        for(let axis=0;axis<3;axis++)if(Math.abs(Math.abs(local[axis])-half[axis])<=tolerance) {
          const normal=[0,0,0];normal[axis]=local[axis]<0?-1:1;
          const worldNormal=rotateY(normal,(object.yaw||0)*RAD+pose.yaw);faces.push({normal:worldNormal,minimum:dot(worldNormal,velocity)});
        }
        if(faces.length===1) {if(!include(faces[0].normal,velocity))return result();}
        else if(faces.length>1) {alternatives.push(faces);if(unique().length>SIMULATION_LIMITS.maxContactPlanes)return result();}
      }
    }
    return result();
  }
  function resolveOverlaps(time) {
    for(let pass=0;pass<4;pass++) {
      let deepest=null;
      for(const record of candidates(state.position,state.position)) {
        if(record.type!=='box')continue;
        const o=record.object,local=boxLocal(state.position,o,time),half=o.size.map(v=>v/2+PLAYER_CLEARANCE);
        if(!local.every((v,i)=>Math.abs(v)<half[i]-.002))continue;
        const depths=local.map((v,i)=>half[i]-Math.abs(v)),axis=depths.indexOf(Math.min(...depths)),depth=depths[axis];
        if(!deepest||depth<deepest.depth) {const n=[0,0,0];n[axis]=local[axis]<0?-1:1;const pose=sampleMotion(o,time);deepest={depth,n:rotateY(n,(o.yaw||0)*RAD+pose.yaw),o,pose};}
      }
      if(!deepest)return;
      const {depth,n,o,pose}=deepest;
      state.position=add(state.position,scale(n,depth+EPS));
      const body=pointVelocity(state.position,pose);state.velocity=add(clip(sub(state.velocity,body),n),body);
      // Imported overlapping spawns and blocked teleport arrivals cannot earn a clean PB.
      if(depth>.1) {state.invalid=state.invalid||'solid-penetration';event('invalid',o,{reason:'solid-penetration',depth});}
    }
  }
  function slice(startTime,sliceDt,segments) {
    let remaining=sliceDt,elapsed=0;
    for(let iteration=0;iteration<SIMULATION_LIMITS.maxContacts&&remaining>1e-8;iteration++) {
      const start=[...state.position],target=add(start,scale(state.velocity,remaining));let first=1,hits=[];
      const pool=candidates(start,target);state.metrics.candidates+=pool.length;
      for(const record of pool) {
        const hit=impact(record,start,target,startTime+elapsed,startTime+elapsed+remaining);
        if(!hit||dot(sub(state.velocity,hit.velocity),hit.n)>=-1e-7)continue;
        if(hit.enter<first-1e-6) {first=hit.enter;hits=[hit];}else if(Math.abs(hit.enter-first)<=1e-6)hits.push(hit);
      }
      const terminal=nearestTerminal(start,target,startTime+elapsed,startTime+elapsed+remaining);
      // A terminal ends this source-world path before any later impact. Exact
      // solid/terminal ties resolve the solid first; a 1e-10 second tolerance
      // absorbs arithmetic differences between the two sweep representations.
      if(terminal&&(!hits.length||terminal.time<startTime+elapsed+remaining*first-1e-10)) {stopSource(terminal,start,startTime+elapsed,segments);return;}
      if(!hits.length) {state.position=target;segments.push({a:start,b:[...target],t0:startTime+elapsed,t1:startTime+elapsed+remaining});return;}
      const travelled=remaining*first;state.position=lerp(start,target,first);segments.push({a:start,b:[...state.position],t0:startTime+elapsed,t1:startTime+elapsed+travelled});elapsed+=travelled;remaining-=travelled;
      const manifold=contactManifold(pool,hits,startTime+elapsed);state.metrics.contactPlanes=Math.max(state.metrics.contactPlanes,manifold.unique.length);
      if(manifold.unique.length>SIMULATION_LIMITS.maxContactPlanes) {state.metrics.budgetHits++;deferRecovery('contact-manifold-budget',startTime+elapsed,[{type:'collision-budget',extra:{reason:'contact-manifold-budget',planes:manifold.unique.length,remaining}}],'contact-manifold-budget');return;}
      for(const hit of hits) {
        state.metrics.contacts++;const surface=hit.object.surface||'surf',incoming=tracing&&state.trace.contacts.length<CONTACT_TRACE_LIMITS.contacts?[...state.velocity]:null;let response='clip';
        if(surface==='void') {traceContact(hit,incoming,'void');deferRecovery('void-surface',startTime+elapsed);return;}
        const relative=sub(state.velocity,hit.velocity),inward=dot(relative,hit.n);
        if(surface==='bounce'&&inward<-10) {const impulse=Math.min(1400,Math.max(220,-inward*.85));state.velocity=add(add(clip(relative,hit.n),scale(hit.n,impulse)),hit.velocity);response='bounce';event('bounce',hit.object,{speed:impulse});}
        else state.velocity=add(clip(relative,hit.n),hit.velocity);
        const constrained=projectContactVelocity(state.velocity,manifold.planes,manifold.alternatives);if(constrained.crushed){traceContact(hit,incoming,'crush');deferRecovery('crushed',startTime+elapsed,[{type:'crush',object:hit.object}]);return;}state.velocity=constrained.velocity;
        if(hit.object.motion&&state.velocity.some(v=>Math.abs(v)>SIMULATION_LIMITS.maxSpeed+1e-6)){traceContact(hit,incoming,'kinematic-overrun');deferRecovery('kinematic-overrun',startTime+elapsed,[{type:'invalid',object:hit.object,extra:{reason:'kinematic-speed-limit'}}],'kinematic-speed-limit');return;}
        traceContact(hit,incoming,response);
        // Contact reports support, rather than a plane we are already leaving.
        // In particular a bounce must not enable grounded friction or another jump.
        if(dot(sub(state.velocity,hit.velocity),hit.n)<=1e-7) {
          const contact=hit.n[1]>.7?'GROUND':hit.n[1]>.02?'SURF':'WALL';
          if(state.contact!=='GROUND'||contact==='GROUND') {state.contact=contact;state.normal=[...hit.n];state.surface=surface;lastSurface=surface;}
          if(contact==='GROUND')groundBody=hit.object.motion?hit.object:null;
        }
      }
      // One feasible correction per manifold. Duplicate triangles cannot launch
      // the player, and a correction away from one wall cannot enter another.
      // Keep the projected magnitude: normalizing again could amplify a nearly
      // opposed corner into a large or infeasible separation displacement.
      const zero=p=>({normal:p.normal,minimum:0}),separation=projectContactVelocity(normalize(manifold.unique.reduce((sum,p)=>add(sum,p.normal),[0,0,0])),manifold.planes.map(zero),manifold.alternatives.map(group=>group.map(zero)));
      state.position=add(state.position,scale(separation.velocity,EPS));
      state.velocity=state.velocity.map(v=>clamp(v,-SIMULATION_LIMITS.maxSpeed,SIMULATION_LIMITS.maxSpeed));
      const atContact=nearestTerminal(state.position,state.position,startTime+elapsed,startTime+elapsed);
      if(atContact){stopSource(atContact,state.position,startTime+elapsed,segments);return;}
      if(iteration===SIMULATION_LIMITS.maxContacts-1&&remaining>1e-8) {state.metrics.budgetHits++;state.invalid=state.invalid||'collision-budget';event('collision-budget',{}, {remaining});}
    }
  }
  function triggerPath(segments) {
    const hits=[];
    for(const o of world.triggers) {
      if(o.kind==='gravity')continue;let at=Infinity,position=null,velocity=null;const intervals=[];
      // Use the crossing selected during collision advancement. Re-sweeping a
      // shortened moving-volume segment would change its linearization and can
      // lose the already observed boundary. Other terminal paths were abandoned.
      if(eligibleTerminal(o)) {
        if(sourceTerminal?.object===o)hits.push({object:o,at:sourceTerminal.time,intervals:[[sourceTerminal.time,sourceTerminal.time]],position:sourceTerminal.position,velocity:sourceTerminal.velocity});
        continue;
      }
      for(const segment of segments) {
        const h=volumeSweep(o,segment.a,segment.b,segment.t0,segment.t1);if(!h)continue;
        const duration=segment.t1-segment.t0,enter=segment.t0+duration*h.enter,exit=segment.t0+duration*h.exit;intervals.push([enter,exit]);
        if(enter<at) {at=enter;position=lerp(segment.a,segment.b,h.enter);velocity=duration>1e-10?scale(sub(segment.b,segment.a),1/duration):[...state.velocity];}
      }
      // Fatal solid contacts win simultaneous trigger ties. The earlier prefix
      // still gets its checkpoints and splits before recovery changes position.
      if(Number.isFinite(at)&&(!pendingRecovery||at<pendingRecovery.time-1e-10))hits.push({object:o,at,intervals,position,velocity});
    }
    hits.sort((a,b)=>a.at-b.at||a.object.id.localeCompare(b.object.id));const newActive=new Set();
    // Triggers are evaluated on the swept path after collision. A portal, finish or
    // void terminates that path: later source-world occupancy must not add a boost.
    const cutoff=sourceTerminal?.time??pendingRecovery?.time??state.time;
    for(const {object:o,at,intervals,position,velocity} of hits) {
      newActive.add(o.id);
      const inside=intervals.reduce((sum,[enter,exit])=>sum+Math.max(0,Math.min(exit,cutoff)-enter),0);
      if(tracing){if(state.trace.triggers.length<CONTACT_TRACE_LIMITS.triggers)state.trace.triggers.push({tick:state.tick,time:at,id:o.id,kind:o.kind,position:[...position],velocity:[...velocity],occupancy:inside});else state.trace.omitted.triggers++;}
      if(o.kind==='booster') {const direction=finite3(o.direction)?normalize(o.direction):rotateY(normalize([0,.12,-1]),(o.yaw||0)*RAD+sampleMotion(o,state.time).yaw);state.velocity=add(state.velocity,scale(direction,(o.strength??900)*Math.min(dt,inside)));if(!activeVolumes.has(o.id))event('boost',o);}
      else if(o.kind==='split'&&!touched.has(o.id)) {touched.add(o.id);event('split',o,{speed:Math.hypot(velocity[0],velocity[2]),stage:o.stage});}
      else if(o.kind==='checkpoint'&&!activeVolumes.has(o.id))saveCheckpoint(o,position,velocity);
      else if(o.kind==='void') {recover(o.id);break;}
      else if(o.kind==='teleport'&&portalReady) {
        if(!finite3(o.dest)) {state.invalid='invalid-teleport';event('invalid',o,{reason:state.invalid});continue;}
        const policy=o.velocityPolicy||'align',arrival=(o.arrival||0)*RAD,entryYaw=(o.yaw||0)*RAD+sampleMotion(o,at).yaw;state.position=[...o.dest];
        if(policy==='rotate') {const angle=arrival-entryYaw;state.velocity=rotateY(state.velocity,angle);state.yaw+=angle;}
        else if(policy==='reset') {state.velocity=rotateY([0,0,-launch],arrival);state.yaw=arrival;}
        else if(policy==='align') {state.velocity=rotateY([0,0,-Math.hypot(state.velocity[0],state.velocity[2])],arrival);state.yaw=arrival;}
        state.teleports++;state.contact='AIR';state.normal=[0,0,0];groundBody=null;cooldown=.35;event('teleport',o,{policy,stage:o.stage,targetStage:o.targetStage,position:[...state.position]});if(o.checkpoint!==false)saveCheckpoint(o);
        break; // The remaining source path cannot activate arrival-world volumes.
      } else if(o.kind==='finish') {state.done=true;event('finish',o,{speed:Math.hypot(state.velocity[0],state.velocity[2])});break;}
    }
    activeVolumes=movementRecovered?new Set():newActive;
  }
  function step(input={}) {
    if(state.done)return state;
    movementRecovered=false;sourceTerminal=null;pendingRecovery=null;portalReady=Math.max(0,cooldown-dt)<=0;state.events=[];if(tracing)state.trace=freshTrace();state.tick++;state.time=state.tick*dt;state.metrics={...state.metrics,candidates:0,contacts:0,contactPlanes:0,motionSlices:1};
    if(Number.isFinite(input.yaw))state.yaw=input.yaw;if(Number.isFinite(input.pitch))state.pitch=clamp(input.pitch,-1.5,1.5);
    const forward=clamp(Number(input.forward)||0,-1,1),strafe=clamp(Number(input.strafe)||0,-1,1),wish=normalize(add(scale([-Math.sin(state.yaw),0,-Math.cos(state.yaw)],forward),scale([Math.cos(state.yaw),0,-Math.sin(state.yaw)],strafe)));
    const grounded=state.contact==='GROUND',startTime=(state.tick-1)*dt;resolveOverlaps(startTime);let carrierVelocity=null;
    if(grounded) {const pose=groundBody?sampleMotion(groundBody,startTime):null,bodyVelocity=pose?pointVelocity(state.position,pose):[0,0,0],relative=sub(state.velocity,bodyVelocity),friction=lastSurface==='ice'?.25:lastSurface==='grip'?8:4;carrierVelocity=pose?bodyVelocity:null;state.velocity=add(groundFriction(relative,dt,friction*movement.groundFrictionScale),bodyVelocity);if(input.jump) {state.velocity[1]=movement.jumpImpulse+bodyVelocity[1];state.contact='AIR';groundBody=null;event('jump');}}
    if(dot(wish,wish)>0) {
      // Ground friction and control share the carrier frame. World-space projection
      // otherwise prevents walking along any platform already moving above 250 u/s.
      const velocity=carrierVelocity?sub(state.velocity,carrierVelocity):state.velocity,result=accelerate(velocity,wish,grounded?250:movement.airSpeedCap,(grounded?(lastSurface==='grip'?movement.groundAcceleration*1.6:movement.groundAcceleration):movement.airAcceleration)*250*dt);
      state.velocity=carrierVelocity?add(result,carrierVelocity):result;
    }
    let gravityScale=1;for(const o of world.triggers)if(compiled.mode==='lab'&&o.kind==='gravity'&&volumeSweep(o,state.position,state.position,startTime,startTime))gravityScale=clamp(o.gravityScale??o.gravity??1,-2,3);state.gravityScale=gravityScale;
    state.velocity[1]-=gravity*gravityScale*dt/2;state.velocity=state.velocity.map(v=>clamp(v,-SIMULATION_LIMITS.maxSpeed,SIMULATION_LIMITS.maxSpeed));state.contact='AIR';state.normal=[0,0,0];groundBody=null;
    let slices=requestedMotionSlices;
    if(slices>SIMULATION_LIMITS.maxMotionSlices) {state.invalid=state.invalid||'motion-budget';event('collision-budget',{}, {reason:'motion-budget',requestedSlices:slices});state.metrics.budgetHits++;}slices=Math.min(slices,SIMULATION_LIMITS.maxMotionSlices);state.metrics.motionSlices=slices;
    const segments=[];for(let i=0;i<slices&&!movementRecovered&&!sourceTerminal&&!pendingRecovery;i++)slice(startTime+i*dt/slices,dt/slices,segments);if(tracing){state.trace.segments=segments.slice(0,CONTACT_TRACE_LIMITS.segments).map(s=>({a:[...s.a],b:[...s.b],t0:s.t0,t1:s.t1}));state.trace.omitted.segments=Math.max(0,segments.length-CONTACT_TRACE_LIMITS.segments);}
    state.velocity[1]-=gravity*gravityScale*dt/2;cooldown=Math.max(0,cooldown-dt);if(!movementRecovered)triggerPath(segments);
    if(pendingRecovery) {
      for(const failure of pendingRecovery.events)event(failure.type,failure.object,failure.extra);
      if(pendingRecovery.invalid)state.invalid=state.invalid||pendingRecovery.invalid;
      // Both gravity halves and the deferred boost belong to the failed source
      // tick. Restore the saved crossing/spawn afterward; no residual motion or
      // gravity is applied to the recovery state, matching volume-void recovery.
      recover(pendingRecovery.reason);
    }
    state.velocity=state.velocity.map(v=>clamp(v,-SIMULATION_LIMITS.maxSpeed,SIMULATION_LIMITS.maxSpeed));
    if(!finite3(state.position)||!finite3(state.velocity)) {state.invalid='non-finite-state';event('invalid',{}, {reason:state.invalid});recover('non-finite-state');}
    else if(state.position[1]<killY||state.position.some(v=>Math.abs(v)>50000))recover('out-of-bounds');
    if(tracing)state.trace.discontinuities=state.events.filter(e=>e.type==='teleport'||e.type==='recover').map(e=>({type:e.type,id:e.id,tick:e.tick,position:[...(e.position||state.position)]}));return state;
  }
  function setState(patch) {if((patch.position&&!finite3(patch.position))||(patch.velocity&&!finite3(patch.velocity)))throw Error('State vectors must be finite');for(const k of ['position','velocity','yaw','pitch','contact','normal','surface'])if(patch[k]!==undefined)state[k]=Array.isArray(patch[k])?[...patch[k]]:patch[k];return state;}
  reset();return {state,step,reset,setState,world,settings:Object.freeze({hz,dt,launch,gravity,killY,physicsVersion:PHYSICS_VERSION,...(options.movementProfile===undefined?{}:{movementProfile:movement})})};
}
