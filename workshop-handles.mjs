import {stageGeometry,stageFaceGeometry,resolveObjectAnchor} from './scene-compiler.mjs';
import {rampKinds,rampPoint} from './scene-objects.mjs';
import {validateDocument,analyzePhysicalConnections} from './map-schema.mjs';

export const profileTools=['width','slope','bend','bank','curve','endWidth','endSlope','bankStart','bankEnd'];
const parameters={width:'w',slope:'slope',bend:'bend',bank:'bank',curve:'curve',endWidth:'endWidth',endSlope:'endSlope',bankStart:'bankStart',bankEnd:'bankEnd'};
const labels={width:'Entry width',slope:'Entry slope',bend:'Midpoint bend',bank:'Midpoint bank',curve:'Arc angle',endWidth:'Exit width',endSlope:'Exit slope',bankStart:'Entry bank',bankEnd:'Exit bank'};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const snapped=(value,step)=>step>0?Math.round(value/step)*step:value;
const valueFor=(geometry,tool)=>geometry[parameters[tool]]??({endWidth:geometry.w,endSlope:geometry.slope,curve:90}[tool]||0);

/** A handle lies on the actual authored surface. Its derivative is world units
 * per parameter unit, suitable for projection through any authoring camera. */
export function profileHandle(document,{target='stage',index=0}={},tool,{side=1}={}) {
  if(!profileTools.includes(tool)||![1,-1].includes(side))throw Error('Unknown profile handle');
  const stage=target==='stage',source=stage?document.stages[index]:document.objects[index];
  if(!source)return null;
  const properties=stage?(document.stageProperties?.[index]||{}):source;
  const geometry=stage?stageGeometry(source,document.theme,properties):resolveObjectAnchor(source,document.stages,document.theme,document.stageProperties),shape=geometry.shape||geometry.kind||'ramp';
  if(!rampKinds.includes(shape)||(tool==='curve'&&shape!=='helix')||(tool==='bend'&&shape==='helix'))return null;
  const end=['endWidth','endSlope','bankEnd','curve'].includes(tool),middle=['bend','bank'].includes(tool),t=end?1:middle?.5:0;
  const u=['bend','curve'].includes(tool)?0:1;
  const pointFor=value=>{
    if(stage) {
      const s=structuredClone(source),p=structuredClone(properties);
      if(tool==='width')s[5]=value;else if(tool==='slope')s[6]=value;else p[parameters[tool]]=value;
      return rampPoint(stageFaceGeometry(s,document.theme,p,side),u,t);
    }
    return rampPoint({...geometry,[parameters[tool]]:value},u,t);
  };
  const value=valueFor(geometry,tool),epsilon=tool.toLowerCase().includes('slope')?1e-5:1e-3;
  const point=pointFor(value),plus=pointFor(value+epsilon),minus=pointFor(value-epsilon),derivative=plus.map((v,i)=>(v-minus[i])/(epsilon*2));
  if(!derivative.every(Number.isFinite)||Math.hypot(...derivative)<1e-8)return null;
  return {tool,target,index,side,t,point,derivative,value,label:labels[tool],unit:tool==='curve'?'°':tool.toLowerCase().includes('slope')?'ratio':'units',sample:tool==='curve'?1:tool.toLowerCase().includes('slope')?.1:100};
}

/** A screen-space drag projected onto the visible parameter direction. Null
 * means the handle points into the camera; use another view instead of guessing. */
export function projectedProfileDelta(handle,dx,dy,project,width,height) {
  const a=project(handle.point),b=project(handle.point.map((value,index)=>value+handle.derivative[index]*handle.sample));
  const sx=(b[0]-a[0])*width/2,sy=-(b[1]-a[1])*height/2,lengthSquared=sx*sx+sy*sy;
  if(!Number.isFinite(lengthSquared)||lengthSquared<.25)return null;
  return (dx*sx+dy*sy)/lengthSquared*handle.sample;
}

function endpointGroups(document) {
  const parent=Array.from({length:document.stages.length*2},(_,i)=>i);
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
  for(const {from,to} of analyzePhysicalConnections(document).filter(connection=>connection.joined))parent[find(to*2)]=find(from*2+1);
  return endpoint=>parent.map((_,i)=>i).filter(i=>find(i)===find(endpoint));
}

/** Atomic, bounded direct manipulation. Joined endpoints share width/slope/bank
 * when requested. Stage transforms, links and independent world objects stay
 * fixed; attached object base poses follow their edited surface. */
export function applyProfileDelta(document,selection,tool,delta,{snap=0,angleSnap=0,keepJoins=true}={}) {
  if(!profileTools.includes(tool)||!Number.isFinite(delta)||!Number.isFinite(snap)||snap<0||!Number.isFinite(angleSnap)||angleSnap<0)throw Error('Invalid profile edit');
  validateDocument(document,{topology:false});const next=structuredClone(document),stages=[...new Set(selection.stages||[])],objects=[...new Set(selection.objects||[])];
  if(stages.some(i=>!Number.isInteger(i)||!document.stages[i])||objects.some(i=>!Number.isInteger(i)||!document.objects[i]))throw Error('Invalid profile selection');
  next.stageProperties=next.stages.map((_,i)=>next.stageProperties?.[i]||{});
  const slope=tool.toLowerCase().includes('slope'),width=tool.toLowerCase().includes('width'),bank=tool.toLowerCase().includes('bank');
  const movement=snapped(delta,slope?0:tool==='curve'?angleSnap:snap);if(movement===0)return structuredClone(document);
  const adjusted=(value,stage)=>clamp(value+movement,width?(stage?80:16):slope?.2:tool==='curve'?-300:tool==='bend'?-1000:-500,width?(stage?1500:5000):slope?4:tool==='curve'?300:tool==='bend'?1000:500);
  const joined=keepJoins?endpointGroups(document):endpoint=>[endpoint],requests=new Map(),touched=new Set();
  const endpointTool=width||slope||['bankStart','bankEnd'].includes(tool),isExit=['endWidth','endSlope','bankEnd'].includes(tool);
  for(const index of stages) {
    if(!profileHandle(document,{target:'stage',index},tool))throw Error('This profile tool does not affect the selected primitive');
    const geometry=stageGeometry(document.stages[index],document.theme,document.stageProperties?.[index]),value=adjusted(valueFor(geometry,tool),true);
    if(endpointTool)for(const endpoint of joined(index*2+(isExit?1:0)))requests.set(endpoint,value);
    else {next.stageProperties[index][parameters[tool]]=value;touched.add(index);}
  }
  for(const [endpoint,value] of requests) {
    const index=Math.floor(endpoint/2),exit=endpoint%2,p=next.stageProperties[index],original=document.stageProperties?.[index]||{};touched.add(index);
    if(width) {
      // Explicitly keep the opposite end when editing an entry that previously
      // used one constant value. The handle edits the section under the cursor.
      if(p.endWidth===undefined)p.endWidth=original.endWidth??document.stages[index][5];
      if(exit)p.endWidth=value;else next.stages[index][5]=value;
    } else if(slope) {
      if(p.endSlope===undefined)p.endSlope=original.endSlope??document.stages[index][6];
      if(exit)p.endSlope=value;else next.stages[index][6]=value;
    } else if(bank)p[exit?'bankEnd':'bankStart']=value;
  }
  for(const index of objects) {
    if(!profileHandle(document,{target:'object',index},tool))throw Error('Profile handles require a compatible ramp object');
    const object=next.objects[index],original=document.objects[index];
    if(tool==='width'&&object.endWidth===undefined)object.endWidth=original.w;
    if(tool==='slope'&&object.endSlope===undefined)object.endSlope=original.slope;
    object[parameters[tool]]=adjusted(valueFor(original,tool),false);
  }
  if(touched.has(0)){delete next.spawn;delete next.yaw;}
  validateDocument(next,{topology:false});return next;
}
