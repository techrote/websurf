import {validateObjects,validateGeometryOptions,surfaces,rampKinds,rampSegments,hasTransition,rampPoint} from './scene-objects.mjs';
import {compileScene,stagePosition,stageGeometry,stageConnection,stageFaceGeometry,resolveObjectAnchor} from './scene-compiler.mjs';
import {auditCourseFlow,courseFlowWarnings} from './course-flow.mjs';

export const MAP_VERSION=2;
export const LIMITS=Object.freeze({stages:64,objects:128,triangles:12000,bytes:750000,coordinate:12000});
const PROP_KEYS=new Set(['shape','bend','bank','curve','drop','waveHeight','frequency','segments','surface','scenery','boosters','ceiling','split','checkpoint','linkMode','velocityPolicy','finishDepth','endWidth','endSlope','bankStart','bankEnd','entryGrade','exitGrade','transitionEase']);

export function validate(stages,{topology=true}={}) {
  if(!Array.isArray(stages)||stages.length<1||stages.length>LIMITS.stages) throw Error('Expected 1–64 stages');
  for(const [i,s] of stages.entries()) {
    if(!Array.isArray(s)||s.length!==8||!s.slice(0,7).every(Number.isFinite)) throw Error('Invalid stage '+(i+1));
    if(s.slice(0,3).some(v=>Math.abs(v)>12000)||Math.abs(s[3])>360||s[4]<200||s[4]>5000||s[5]<80||s[5]>1500||s[6]<.2||s[6]>4) throw Error('Stage dimensions out of range: '+(i+1));
    if(!Array.isArray(s[7])||s[7].length>2||new Set(s[7]).size!==s[7].length||s[7].some(j=>!Number.isInteger(j)||j<0||j>=stages.length||j===i)) throw Error('Invalid links at stage '+(i+1));
  }
  if(!topology) return stages;
  const seen=new Set(),visit=i=>{if(seen.has(i))return;seen.add(i);stages[i][7].forEach(visit);};visit(0);
  if(seen.size!==stages.length) throw Error('Unreachable stage(s): '+stages.map((_,i)=>i).filter(i=>!seen.has(i)).map(i=>i+1).join(', '));
  if(stages.filter(s=>!s[7].length).length!==1) throw Error('Course needs exactly one finish stage');
  const end=stages.findIndex(s=>!s[7].length),canFinish=new Set([end]);
  for(let k=0;k<stages.length;k++) stages.forEach((s,i)=>{if(s[7].some(j=>canFinish.has(j)))canFinish.add(i);});
  if(canFinish.size!==stages.length) throw Error('Every stage must have a route to the finish');
  return stages;
}

function geometryCount(o) {
  const shape=o.shape||o.kind||'ramp';
  return rampSegments(o)*(shape==='bowl'?16:2);
}

export function validateDocument(d,{topology=true}={}) {
  if(!d||typeof d!=='object'||![1,2].includes(d.version)) throw Error('Unsupported map format (expected version 1 or 2)');
  if(!Number.isInteger(d.theme)||d.theme<0||d.theme>5) throw Error('Invalid theme');
  validate(d.stages,{topology});validateObjects(d.objects||[]);
  if(d.id!==undefined&&(typeof d.id!=='string'||d.id.length>80||!/^[a-zA-Z0-9_-]+$/.test(d.id))) throw Error('Invalid course identity');
  if(d.name!==undefined&&(typeof d.name!=='string'||d.name.length>80)) throw Error('Course name must contain at most 80 characters');
  if(d.description!==undefined&&(typeof d.description!=='string'||d.description.length>500)) throw Error('Description must contain at most 500 characters');
  if(d.mode!==undefined&&!['standard','lab'].includes(d.mode)) throw Error('Course mode must be standard or lab');
  if(d.runPolicy!==undefined&&!['standard','practice'].includes(d.runPolicy)) throw Error('Run policy must be standard or practice');
  if((d.objects||[]).some(o=>o.kind==='gravity')&&d.mode!=='lab') throw Error('Gravity fields require LAB mode');
  if(d.spawn!==undefined&&(!Array.isArray(d.spawn)||d.spawn.length!==3||!d.spawn.every(Number.isFinite)||d.spawn.some(v=>Math.abs(v)>12000))) throw Error('Invalid custom spawn');
  if(d.yaw!==undefined&&(!Number.isFinite(d.yaw)||Math.abs(d.yaw)>360)) throw Error('Invalid spawn yaw');
  if(d.launch!==undefined&&(!Number.isFinite(d.launch)||d.launch<0||d.launch>2000)) throw Error('Launch speed must be 0–2000');
  if(d.killY!==undefined&&(!Number.isFinite(d.killY)||d.killY < -20000||d.killY>12000)) throw Error('Invalid fall boundary');
  const props=d.stageProperties||[];
  if(!Array.isArray(props)||props.length>d.stages.length) throw Error('Stage properties must align with stages');
  let triangles=0;
  d.stages.forEach((s,i)=>{
    const p=props[i]||{};
    if(typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!PROP_KEYS.has(k))) throw Error('Unsupported property at stage '+(i+1));
    validateGeometryOptions(p);
    if(p.endWidth!==undefined&&(p.endWidth<80||p.endWidth>1500)) throw Error('Stage end width must be 80–1500');
    if(p.bend!==undefined&&(!Number.isFinite(p.bend)||Math.abs(p.bend)>1000)) throw Error('Stage bend must be within 1000');
    if(p.bank!==undefined&&(!Number.isFinite(p.bank)||Math.abs(p.bank)>500)) throw Error('Stage bank must be within 500');
    if(p.surface!==undefined&&!surfaces.includes(p.surface)) throw Error('Invalid stage surface');
    for(const k of ['scenery','boosters','ceiling','checkpoint']) if(p[k]!==undefined&&typeof p[k]!=='boolean') throw Error('Stage '+k+' must be true or false');
    if(p.split!==undefined&&typeof p.split!=='boolean'&&(typeof p.split!=='string'||p.split.length>80)) throw Error('Invalid split label');
    if(p.linkMode!==undefined&&!['teleport','physical'].includes(p.linkMode)) throw Error('Invalid stage link mode');
    if(p.velocityPolicy!==undefined&&!['align','preserve','rotate','reset'].includes(p.velocityPolicy)) throw Error('Invalid arrival velocity policy');
    if(p.finishDepth!==undefined&&(!Number.isFinite(p.finishDepth)||p.finishDepth<16||p.finishDepth>3000)) throw Error('Invalid finish depth');
    if(p.shape==='helix'&&Math.abs(p.curve??90)>1e-6&&Math.max(s[5],p.endWidth||s[5])>=s[4]/Math.abs((p.curve??90)*Math.PI/180)*.95) throw Error('Helix inner radius is too tight at stage '+(i+1));
    triangles+=2*geometryCount(stageGeometry(s,d.theme,p));
  });
  for(const o of d.objects||[]) if(rampKinds.includes(o.kind)) {
    if(o.kind==='helix'&&Math.abs(o.curve??90)>1e-6&&Math.max(o.w,o.endWidth||o.w)>=o.d/Math.abs((o.curve??90)*Math.PI/180)*.95) throw Error('Helix inner radius is too tight');
    triangles+=geometryCount(o);
  }
  for(const object of d.objects||[])if(object.anchor!==undefined)resolveObjectAnchor(object,d.stages,d.theme,props);
  if(triangles>LIMITS.triangles) throw Error('Course exceeds '+LIMITS.triangles+' collision triangles');
  if(JSON.stringify(d).length>LIMITS.bytes) throw Error('Course JSON exceeds size limit');
  return d;
}

export function normalizeDocument(d,options={}) {
  validateDocument(d,options);
  return {...structuredClone(d),version:2,mode:d.mode||'standard',name:d.name||'Workshop course',objects:structuredClone(d.objects||[]),stageProperties:d.stages.map((_,i)=>structuredClone(d.stageProperties?.[i]||{})),launch:d.launch??650};
}

function insideBox(p,o,pad=0) {
  const a=-(o.yaw||0)*Math.PI/180,dx=p[0]-o.pos[0],dy=p[1]-o.pos[1],dz=p[2]-o.pos[2];
  const q=[dx*Math.cos(a)+dz*Math.sin(a),dy,-dx*Math.sin(a)+dz*Math.cos(a)];
  return q.every((v,i)=>Math.abs(v)<o.size[i]/2+pad);
}

/** An unsteered ballistic entry estimate is a design hint, never reachability proof. */
export function analyzePhysicalConnections(d,{gravity=800}={}) {
  if(!Number.isFinite(gravity)||gravity<=0) throw Error('Diagnostic gravity must be positive');
  const connections=[];
  d.stages.forEach((stage,from)=>{
    if(d.stageProperties?.[from]?.linkMode!=='physical') return;
    for(const to of stage[7]) {
      const connection=stageConnection(d,from,to),{horizontalGap,exit,entry}=connection;
      const horizontal=Math.hypot(exit.forward[0],exit.forward[2]),direction=[exit.forward[0]/horizontal,exit.forward[2]/horizontal];
      const yaw=entry.crossYaw*Math.PI/180,right=[Math.cos(yaw),-Math.sin(yaw)],normal=[-Math.sin(yaw),-Math.cos(yaw)];
      const delta=[entry.center[0]-exit.center[0],entry.center[2]-exit.center[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
      const toward=dot(direction,normal),distance=toward>1e-6?dot(delta,normal)/toward:-1;
      const lateral=distance>0?dot(direction.map((value,index)=>value*distance-delta[index]),right):0;
      const intersection=distance>0&&Math.abs(lateral)<=entry.width?rampPoint(stageFaceGeometry(d.stages[to],d.theme,d.stageProperties?.[to],lateral<=0?1:-1),Math.abs(lateral)/entry.width,0):null;
      const dropBelowTangent=intersection?-exit.grade*distance-(intersection[1]-exit.center[1]):-1;
      const ballistic=d.mode==='lab'?{available:false,reason:'LAB gravity or machinery can change the trajectory.'}:horizontalGap<1?{available:false,reason:'Joined cross-sections do not need a gap flight.'}:distance<=0?{
        available:false,reason:'The unsteered exit direction does not reach the forward-facing entry section; steering or a later landing may change the route.',
      }:!intersection?{
        available:false,lateralOffset:lateral,reason:'The unsteered exit line misses the entry width; steering or a later landing is required.',
      }:dropBelowTangent>0?{
        available:true,gravity,entrySpeed:distance/Math.sqrt(2*dropBelowTangent/gravity),speedKind:'horizontal',distance,lateralOffset:lateral,intersection,
        assumption:'Point flight from the centreline exit tangent to the actual entry cross-section, no input, boost or intervening collision; this is an entry estimate only.',
      }:{available:false,reason:'The next entry surface is at or above the unsteered exit tangent; steering, a jump, boost, or a later landing may change the result.'};
      connections.push({...connection,joined:connection.distance<.01&&connection.edgeMismatch<.01,ballistic});
    }
  });
  return connections;
}

/** Geometric diagnostics are design hints, never a human-completability proof. */
export function diagnoseCourse(d) {
  const errors=[],warnings=[];let compiled;
  try {validateDocument(d);compiled=compileScene(d.stages,d.theme,d.objects||[],d);} catch(e) {errors.push(e.message);return {valid:false,errors,warnings,stats:null};}
  const solids=compiled.objects.filter(o=>['wall','floor','ceiling'].includes(o.kind));
  for(const o of solids) if(insideBox(compiled.spawn,o,16)) warnings.push('Spawn overlaps '+o.id+'; move it or the obstacle.');
  const finish=compiled.objects.find(o=>o.kind==='finish');
  if(finish&&solids.some(o=>insideBox(finish.pos,o))) warnings.push('Finish centre lies inside solid geometry.');
  for(const o of compiled.objects.filter(o=>o.kind==='teleport')) if(solids.some(s=>insideBox(o.dest,s,16))) warnings.push(o.id+' arrives inside a solid.');
  const flow=auditCourseFlow(d,compiled);warnings.push(...courseFlowWarnings(flow));
  const connections=analyzePhysicalConnections(d);
  for(const connection of connections) {
    const {from,to,distance,horizontalGap,verticalGap,edgeMismatch,headingDelta,pitchDelta,ballistic}=connection,label='Stage '+(from+1)+' → '+(to+1);
    if(horizontalGap>Math.max(450,d.stages[from][5]*1.5)) warnings.push(label+' has a large physical gap; verify momentum and landing.');
    if(verticalGap>250) warnings.push('Stage '+(to+1)+' starts well above its physical predecessor.');
    if(distance<2&&edgeMismatch>5) warnings.push(label+' meets at the centre but its outer edges differ by '+Math.round(edgeMismatch)+' units. Use profile matching or plan a transfer.');
    if(distance<2&&(Math.abs(headingDelta)>8||Math.abs(pitchDelta)>8)) warnings.push(label+' has a sharp tangent change ('+Math.round(Math.abs(headingDelta))+'° heading, '+Math.round(Math.abs(pitchDelta))+'° pitch); inspect the seam.');
    if(ballistic.available&&ballistic.entrySpeed>3500) warnings.push(label+' needs more than 3500 u/s in the simple entry-flight estimate; check a later landing or a different route.');
  }
  d.stages.forEach((s,i)=>{
    const p=d.stageProperties?.[i]||{};
    if(Math.min(s[5],p.endWidth??s[5])<180) warnings.push('Stage '+(i+1)+' is a narrow precision line.');
    if(hasTransition(p)) {
      if(Math.max(Math.abs(p.bankStart||0),Math.abs(p.bankEnd||0))>Math.min(s[5]*s[6],(p.endWidth??s[5])*(p.endSlope??s[6]))*.9) warnings.push('Stage '+(i+1)+' endpoint bank flattens or reverses a face; inspect its physical surface.');
      if((p.endWidth??s[5])/s[5]<.35) warnings.push('Stage '+(i+1)+' narrows sharply; the exit requires precise steering.');
    }
  });
  let triangles=0,degenerate=0;
  for(const o of compiled.objects) for(const t of o.triangles||[]) {
    triangles++;const a=t[1].map((v,i)=>v-t[0][i]),b=t[2].map((v,i)=>v-t[0][i]);
    if(Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])<1e-6) degenerate++;
  }
  if(degenerate) errors.push(degenerate+' degenerate collision triangle(s).');
  if(triangles>6000) warnings.push('Dense collision mesh: profile this course in the game.');
  for(const o of compiled.objects.filter(o=>o.motion)){const m=o.motion,linear=m.amplitude*Math.PI*2/m.period,angular=Math.abs(m.rotation)*(m.type==='rotate'?1:Math.PI*2)/m.period;if(linear>2000)warnings.push(o.id+' moves faster than 2000 u/s; collision speed limits may invalidate contact.');if(angular>1056)warnings.push(o.id+' rotates beyond the 66 Hz motion-slice budget.');}
  const moving=compiled.objects.filter(o=>o.motion).length;
  if(moving>16) warnings.push('Many moving colliders: check simulation cost.');
  return {valid:errors.length===0,errors,warnings,connections,flow,stats:{portalLinks:flow.portalLinks,compiledPortals:flow.compiledPortalCount,stages:d.stages.length,objects:(d.objects||[]).length,compiledObjects:compiled.objects.length,triangles,moving,splits:compiled.objects.filter(o=>o.kind==='split').length,physicalLinks:connections.length,joinedSeams:connections.filter(c=>c.joined).length}};
}
