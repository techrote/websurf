import {rampTriangles,rampPoint,rampProfile,rampTangent,hasTransition,rampKinds,materials,validateAnchor} from './scene-objects.mjs';

export const palettes = [
  [0xb6c8dc,0xa96b4f,0x48556b],[0x777d43,0x436c73,0x68665b],
  [0x79904e,0xb18a61,0x654535],[0xbcc4cc,0x77818a,0x535b64],
  [0xd3a536,0x8c4168,0x343e42],[0x6f9b54,0xb17a36,0x39443b]
];

export function stageGeometry(s,theme,props={}) {
  return {x:s[0],y:s[1],z:s[2],yaw:s[3],d:s[4],w:s[5],slope:s[6],
    bend:props.bend??(theme===1?220:theme===2?-120:theme===5?160:0),
    bank:props.bank??(theme===1?80:theme===5?50:0),...props};
}
export function stageFaceGeometry(s,theme,props={},side=1) {
  const shape=stageGeometry(s,theme,props);
  return {...shape,w:shape.w*side,slope:shape.slope*side,bank:(shape.bank||0)*side,
    ...(shape.endWidth===undefined?{}:{endWidth:shape.endWidth*side}),
    ...(shape.endSlope===undefined?{}:{endSlope:shape.endSlope*side}),
    ...(shape.bankStart===undefined?{}:{bankStart:shape.bankStart*side}),
    ...(shape.bankEnd===undefined?{}:{bankEnd:shape.bankEnd*side})};
}

/** A real cross-section and tangent, shared by authoring and diagnostics. */
export function stageFrame(s,theme,props={},t=0) {
  const geometry=stageGeometry(s,theme,props),profile=rampProfile(geometry,t);
  const center=rampPoint(geometry,0,t),forward=rampTangent(geometry,t);
  const left=rampPoint(stageFaceGeometry(s,theme,props,1),1,t),right=rampPoint(stageFaceGeometry(s,theme,props,-1),1,t);
  const crossYaw=s[3]-(props.shape==='helix'?(props.curve??90)*t:0);
  return {center,forward,left,right,crossYaw,heading:Math.atan2(-forward[0],-forward[2])*180/Math.PI,
    grade:-forward[1]/Math.hypot(forward[0],forward[2]),width:profile.width,slope:profile.slope,bank:profile.bank};
}

export function stageYaw(s,props={},t=0) {
  return s[3]-(props.shape==='helix'?(props.curve??90)*t:0);
}

const wrapYaw=value=>((value+180)%360+360)%360-180;

/** Resolve an attachment into an ordinary base pose. Unanchored objects take
 * the original arithmetic path; there is no runtime parent hierarchy. */
export function resolveObjectAnchor(object,stages,theme,properties=[]) {
  if(object.anchor===undefined)return object;
  validateAnchor(object.anchor);const anchor=object.anchor,stage=stages[anchor.stage];
  if(!stage)throw Error('Anchored object '+(object.id||object.label||object.kind)+' references a missing stage');
  const profile=properties[anchor.stage]||{},point=rampPoint(stageFaceGeometry(stage,theme,profile,anchor.side),anchor.across,anchor.t);
  point[1]+=anchor.height||0;
  if(point.some(value=>!Number.isFinite(value)||Math.abs(value)>12000))throw Error('Anchored object '+(object.id||object.label||object.kind)+' resolves outside the 12000-unit coordinate bound');
  const yaw=wrapYaw(stageFrame(stage,theme,profile,anchor.t).crossYaw+(anchor.yawOffset||0));
  return {...object,x:point[0],y:point[1],z:point[2],yaw};
}

/** Return a proposed target transform; this never mutates either input stage. */
export function alignStageToExit(source,sourceProps,target,targetProps,theme,{gap=0,lateral=0,height=0,matchProfile=true,matchGrade=true}={}) {
  for(const value of [gap,lateral,height]) if(!Number.isFinite(value)||Math.abs(value)>5000) throw Error('Connection offsets must be finite and within 5000 units');
  const stage=structuredClone(target),properties=structuredClone(targetProps||{}),exit=stageFrame(source,theme,sourceProps,1);
  const a=exit.crossYaw*Math.PI/180,horizontal=Math.hypot(exit.forward[0],exit.forward[2]);
  stage[0]=exit.center[0]+gap*exit.forward[0]/horizontal+lateral*Math.cos(a);
  stage[1]=exit.center[1]-gap*exit.grade+height;
  stage[2]=exit.center[2]+gap*exit.forward[2]/horizontal-lateral*Math.sin(a);
  stage[3]=wrapYaw(exit.crossYaw);
  if(matchProfile) {
    if((sourceProps?.shape==='bowl')!==(targetProps?.shape==='bowl')) throw Error('Matching edges requires the same bowl or ridge cross-section; disable profile matching for a transfer.');
    stage[5]=exit.width;stage[6]=exit.slope;properties.bankStart=exit.bank;
  }
  if(matchGrade) {
    const geometry=stageGeometry(stage,theme,properties),curved=geometry.shape==='helix'&&Math.abs(geometry.curve??90)>1e-6;
    const horizontalLength=curved?stage[4]:Math.hypot(stage[4],(geometry.bend||0)*Math.PI);
    const wave=geometry.shape==='wave'?(geometry.waveHeight??80)*2*Math.PI*(geometry.frequency??1):0;
    properties.entryGrade=(exit.grade*horizontalLength+wave)/stage[4];
  }
  return {stage,properties};
}

/** Numerical connection facts only; they do not prove a playable transfer. */
export function stageConnection(document,from,to) {
  const {stages,theme}=document,properties=document.stageProperties||[];
  if(!stages[from]||!stages[to]||from===to) throw Error('Choose two different stages');
  const exit=stageFrame(stages[from],theme,properties[from]||{},1),entry=stageFrame(stages[to],theme,properties[to]||{},0);
  const delta=entry.center.map((v,i)=>v-exit.center[i]),distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  return {from,to,exit,entry,distance:Math.hypot(...delta),horizontalGap:Math.hypot(delta[0],delta[2]),verticalGap:delta[1],
    headingDelta:wrapYaw(entry.heading-exit.heading),crossAngle:wrapYaw(entry.crossYaw-exit.crossYaw),
    pitchDelta:(Math.atan(entry.grade)-Math.atan(exit.grade))*180/Math.PI,
    edgeMismatch:Math.max(distance(exit.left,entry.left),distance(exit.right,entry.right)),
    widthRatio:entry.width/exit.width};
}
export function stagePosition(s,theme,props={},lateral=0,height=0,t=0) {
  const p=rampPoint(stageGeometry(s,theme,props),0,t),a=stageYaw(s,props,t)*Math.PI/180;
  return [p[0]+lateral*Math.cos(a),p[1]+height,p[2]-lateral*Math.sin(a)];
}
export function stageEntry(s,theme,props={}) {
  const p=rampPoint(stageGeometry(s,theme,props),.2,40/s[4]);p[1]+=40;return p;
}

/** Authored stage-practice pose. Yaw is in degrees, matching compileScene. */
export function stageEntryPose(s,theme,props={}, {side=1,across=.2,distance=40,clearance=40}={}) {
  if(![1,-1].includes(side)||!Number.isFinite(across)||across<0||across>1||!Number.isFinite(distance)||distance<0||distance>s[4]||!Number.isFinite(clearance)||clearance<16||clearance>200) throw Error('Invalid stage entry pose options');
  const t=distance/s[4],position=rampPoint(stageFaceGeometry(s,theme,props,side),across,t);position[1]+=clearance;
  return {position,yaw:hasTransition(props)?stageFrame(s,theme,props,t).heading:stageYaw(s,props,t),forward:stageFrame(s,theme,props,t).forward};
}

/** Trigger envelopes include both tapered faces and endpoint bank offsets. */
function stageEnvelope(s,theme,props,t) {
  const frame=stageFrame(s,theme,props,t),heights=[];
  for(const side of [-1,1]) for(let sample=0;sample<=8;sample++) {
    heights.push(rampPoint(stageFaceGeometry(s,theme,props,side),sample/8,t)[1]);
  }
  const low=Math.min(...heights),high=Math.max(...heights);
  return {width:frame.width,height:high-low+240,offset:(low+high)/2-frame.center[1]+40};
}

/** Compile pure data to triangles and kinematic boxes. All angles in degrees. */
export function compileScene(stages,theme,objects=[],options={}) {
  const out=[],[left,right,wall]=palettes[theme]||palettes[0],properties=options.stageProperties||[];
  stages.forEach((s,i)=>{
    const [x,y,z,yaw,d,w,k,links]=s,props=properties[i]||{};
    const crossSign=props.shape==='bowl'?1:-1;
    let serial=0;
    const add=(kind,pos,size,color,extra={})=>{
      const o={id:`stage:${i}:${kind}:${serial++}`,kind,pos,size,color,stage:i,surface:'surf',...extra};out.push(o);return o;
    };
    for(const side of [1,-1]) out.push({id:`stage:${i}:ramp:${side}`,kind:'ramp',shape:props.shape||'ramp',stage:i,color:side===1?left:right,surface:props.surface||'surf',pivot:[x,y,z],triangles:rampTriangles(stageFaceGeometry(s,theme,props,side))});
    const envelope=t=>hasTransition(props)?stageEnvelope(s,theme,props,t):{width:w,height:w*k+240,offset:crossSign*w*k*.45};
    if(props.scenery!==false) {
      if((theme===3||theme===5)&&props.boosters!==false) {const e=envelope(.45);add('booster',stagePosition(s,theme,props,0,hasTransition(props)?e.offset:crossSign*w*k*.4,.45),[e.width*1.8,hasTransition(props)?e.height-80:w*k+160,240],0xffa044,{yaw:stageYaw(s,props,.45),strength:900});}
      if(theme===1||theme===2) add('floor',stagePosition(s,theme,props,w+220,-w*k-50,.5),[300,40,300],wall,{surface:'grip'});
      for(const side of [-1,1]) for(let j=1;j<=3;j++) add('wall',stagePosition(s,theme,props,side*(w+100),-w*k+150,j/4),[90,500,90],wall);
      if(theme>=4&&props.ceiling!==false) add('ceiling',stagePosition(s,theme,props,0,400,.5),[w*2,30,d],wall,{yaw});
    }
    if(props.split) {const e=envelope(.5);add('split',stagePosition(s,theme,props,0,e.offset,.5),[e.width*2+80,e.height,90],0x6acbdd,{id:`stage:${i}:split`,label:typeof props.split==='string'?props.split:`Stage ${i+1}`,yaw:stageYaw(s,props,.5)});}
    if(props.checkpoint) {const e=envelope(.18);add('checkpoint',stagePosition(s,theme,props,0,e.offset,.18),[e.width*2+80,e.height,100],0x66ba9a,{id:`stage:${i}:checkpoint`,label:`Stage ${i+1} recovery`,yaw:stageYaw(s,props,.18)});}
    if(links.length&&props.linkMode!=='physical') links.forEach((idx,j)=>{
      if(!stages[idx]) return;
      const destProps=properties[idx]||{},t=Math.max(.5,1-100/d),e=envelope(t);
      add('teleport',stagePosition(s,theme,props,links.length===1?0:(j?1:-1)*e.width*.5,e.offset,t),[links.length===1?e.width*2:e.width,hasTransition(props)?e.height-40:w*k+200,links.length===1?180:160],0x9367de,
        {dest:stageEntry(stages[idx],theme,destProps),arrival:hasTransition(destProps)?stageFrame(stages[idx],theme,destProps,40/stages[idx][4]).heading:stageYaw(stages[idx],destProps,40/stages[idx][4]),yaw:stageYaw(s,props,t),velocityPolicy:props.velocityPolicy||'align',targetStage:idx,label:`To stage ${idx+1}`});
    });
    else if(!links.length) {
      const t=Math.max(.5,1-100/d),e=envelope(t);
      add('finish',stagePosition(s,theme,props,0,e.offset,t),[e.width*2,e.height,props.finishDepth||e.width*2],0x44cc88,{id:'finish',label:'Finish',yaw:stageYaw(s,props,t)});
    }
  });
  objects.forEach((source,i)=>{
    const o=resolveObjectAnchor(source,stages,theme,properties);
    const extra={id:o.id?`object:${o.id}`:`object:${i}`,object:i,color:materials[o.material],surface:o.surface||'surf',label:o.label||o.kind};
    if(o.motion) extra.motion=structuredClone(o.motion);
    if(rampKinds.includes(o.kind)) out.push({...extra,kind:'ramp',shape:o.kind,pivot:[o.x,o.y,o.z],triangles:rampTriangles(o)});
    else out.push({...extra,kind:o.kind,pos:[o.x,o.y,o.z],size:[o.w,o.h,o.d],yaw:o.yaw,dest:[o.dx,o.dy,o.dz],arrival:o.arrival,velocityPolicy:o.velocityPolicy||'align',...(o.strength===undefined?{}:{strength:o.strength}),...(o.direction?{direction:[...o.direction]}:{}),...(o.gravityScale===undefined?{}:{gravityScale:o.gravityScale})});
  });
  for(const o of out){for(const k of ['pos','size','pivot','dest'])if(o[k])o[k]=o[k].map(v=>v===0?0:v);if(o.yaw===0)o.yaw=0;for(const t of o.triangles||[])for(const p of t)for(let i=0;i<3;i++)if(p[i]===0)p[i]=0;}
  const spawn=options.spawn?[...options.spawn]:stageEntry(stages[0],theme,properties[0]||{});
  let killY=Math.min(-4500,...stages.map((s,i)=>s[1]-s[5]*s[6]-(properties[i]?.drop||0)-1600));
  const attached=objects.some(object=>object.anchor);
  if(properties.some(hasTransition)||objects.some(hasTransition)||attached) for(const o of out) for(const triangle of o.triangles||[]) for(const point of triangle) killY=Math.min(killY,point[1]-1600);
  if(attached)for(const o of out)if(['wall','floor','ceiling'].includes(o.kind))killY=Math.min(killY,o.pos[1]-o.size[1]/2-1600);
  const first=properties[0]||{},entryYaw=hasTransition(first)?stageFrame(stages[0],theme,first,40/stages[0][4]).heading:stageYaw(stages[0],first,40/stages[0][4]);
  return {objects:out,spawn,yaw:options.yaw??entryYaw,mode:options.mode||'standard',killY:options.killY??killY};
}
