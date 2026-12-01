import {rampTriangles,rampPoint,rampKinds,materials} from './scene-objects.mjs';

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
export function stageYaw(s,props={},t=0) {return s[3]-(props.shape==='helix'?(props.curve??90)*t:0);}
export function stagePosition(s,theme,props={},lateral=0,height=0,t=0) {
  const p=rampPoint(stageGeometry(s,theme,props),0,t),a=stageYaw(s,props,t)*Math.PI/180;
  return [p[0]+lateral*Math.cos(a),p[1]+height,p[2]-lateral*Math.sin(a)];
}
export function stageEntry(s,theme,props={}) {
  const p=rampPoint(stageGeometry(s,theme,props),.2,40/s[4]);p[1]+=40;return p;
}

/** Compile pure data to triangles and kinematic boxes. All angles in degrees. */
export function compileScene(stages,theme,objects=[],options={}) {
  const out=[],[left,right,wall]=palettes[theme]||palettes[0],properties=options.stageProperties||[];
  stages.forEach((s,i)=>{
    const [x,y,z,yaw,d,w,k,links]=s,props=properties[i]||{},shape=stageGeometry(s,theme,props);
    const crossSign=props.shape==='bowl'?1:-1;
    let serial=0;
    const add=(kind,pos,size,color,extra={})=>{
      const o={id:`stage:${i}:${kind}:${serial++}`,kind,pos,size,color,stage:i,surface:'surf',...extra};out.push(o);return o;
    };
    for(const side of [1,-1]) out.push({id:`stage:${i}:ramp:${side}`,kind:'ramp',shape:props.shape||'ramp',stage:i,color:side===1?left:right,surface:props.surface||'surf',pivot:[x,y,z],triangles:rampTriangles({...shape,w:w*side,slope:k*side,bank:(shape.bank||0)*side})});
    if(props.scenery!==false) {
      if((theme===3||theme===5)&&props.boosters!==false) add('booster',stagePosition(s,theme,props,0,crossSign*w*k*.4,.45),[w*1.8,w*k+160,240],0xffa044,{yaw:stageYaw(s,props,.45),strength:900});
      if(theme===1||theme===2) add('floor',stagePosition(s,theme,props,w+220,-w*k-50,.5),[300,40,300],wall,{surface:'grip'});
      for(const side of [-1,1]) for(let j=1;j<=3;j++) add('wall',stagePosition(s,theme,props,side*(w+100),-w*k+150,j/4),[90,500,90],wall);
      if(theme>=4&&props.ceiling!==false) add('ceiling',stagePosition(s,theme,props,0,400,.5),[w*2,30,d],wall,{yaw});
    }
    if(props.split) add('split',stagePosition(s,theme,props,0,crossSign*w*k*.45,.5),[w*2+80,w*k+240,90],0x6acbdd,{id:`stage:${i}:split`,label:typeof props.split==='string'?props.split:`Stage ${i+1}`,yaw:stageYaw(s,props,.5)});
    if(props.checkpoint) add('checkpoint',stagePosition(s,theme,props,0,crossSign*w*k*.45,.18),[w*2+80,w*k+240,100],0x66ba9a,{id:`stage:${i}:checkpoint`,label:`Stage ${i+1} recovery`,yaw:stageYaw(s,props,.18)});
    if(links.length&&props.linkMode!=='physical') links.forEach((idx,j)=>{
      if(!stages[idx]) return;
      const destProps=properties[idx]||{},t=Math.max(.5,1-100/d);
      add('teleport',stagePosition(s,theme,props,links.length===1?0:(j?1:-1)*w*.5,crossSign*w*k*.45,t),[links.length===1?w*2:w,w*k+200,links.length===1?180:160],0x9367de,
        {dest:stageEntry(stages[idx],theme,destProps),arrival:stageYaw(stages[idx],destProps,40/stages[idx][4]),yaw:stageYaw(s,props,t),velocityPolicy:props.velocityPolicy||'align',targetStage:idx,label:`To stage ${idx+1}`});
    });
    else if(!links.length) {
      const t=Math.max(.5,1-100/d);
      add('finish',stagePosition(s,theme,props,0,crossSign*w*k*.45,t),[w*2,w*k+240,props.finishDepth||w*2],0x44cc88,{id:'finish',label:'Finish',yaw:stageYaw(s,props,t)});
    }
  });
  objects.forEach((o,i)=>{
    const extra={id:o.id?`object:${o.id}`:`object:${i}`,object:i,color:materials[o.material],surface:o.surface||'surf',label:o.label||o.kind};
    if(o.motion) extra.motion=structuredClone(o.motion);
    if(rampKinds.includes(o.kind)) out.push({...extra,kind:'ramp',shape:o.kind,pivot:[o.x,o.y,o.z],triangles:rampTriangles(o)});
    else out.push({...extra,kind:o.kind,pos:[o.x,o.y,o.z],size:[o.w,o.h,o.d],yaw:o.yaw,dest:[o.dx,o.dy,o.dz],arrival:o.arrival,velocityPolicy:o.velocityPolicy||'align',...(o.strength===undefined?{}:{strength:o.strength}),...(o.direction?{direction:[...o.direction]}:{}),...(o.gravityScale===undefined?{}:{gravityScale:o.gravityScale})});
  });
  for(const o of out){for(const k of ['pos','size','pivot','dest'])if(o[k])o[k]=o[k].map(v=>v===0?0:v);if(o.yaw===0)o.yaw=0;for(const t of o.triangles||[])for(const p of t)for(let i=0;i<3;i++)if(p[i]===0)p[i]=0;}
  const spawn=options.spawn?[...options.spawn]:stageEntry(stages[0],theme,properties[0]||{});
  return {objects:out,spawn,yaw:options.yaw??stageYaw(stages[0],properties[0]||{},40/stages[0][4]),mode:options.mode||'standard',killY:options.killY??Math.min(-4500,...stages.map((s,i)=>s[1]-s[5]*s[6]-(properties[i]?.drop||0)-1600))};
}
