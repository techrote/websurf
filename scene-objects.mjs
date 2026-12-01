/** Bounded authoring primitives; no renderer or browser dependency. */
export const kinds = ['ramp','ribbon','helix','wave','bowl','wall','floor','ceiling','booster','teleport','checkpoint','split','void','gravity'];
export const rampKinds = ['ramp','ribbon','helix','wave','bowl'];
export const triggerKinds = ['booster','teleport','checkpoint','split','void','gravity','finish'];
export const surfaces = ['surf','ice','grip','bounce'];
export const materials = {stone:0x888e98,metal:0x65798a,brick:0xa56b50,tile:0x4599a8,glass:0x78c5cb,gold:0xcaa76a,violet:0x9c83c7};
export const surfaceColors = {surf:0x55b3c7,ice:0xb8edf7,grip:0x91ad6c,bounce:0xeab16a};

/** Compile-time placement on a stage face. Motion axes remain world-space. */
export function validateAnchor(anchor) {
  if(anchor===undefined)return;
  const keys=['stage','t','side','across','height','yawOffset'];
  if(!anchor||typeof anchor!=='object'||Array.isArray(anchor)||Object.keys(anchor).some(key=>!keys.includes(key)))throw Error('Invalid stage anchor descriptor');
  if(!Number.isInteger(anchor.stage)||anchor.stage<0||anchor.stage>=64)throw Error('Anchor stage must be a valid stage index');
  if(!Number.isFinite(anchor.t)||anchor.t<0||anchor.t>1||!Number.isFinite(anchor.across)||anchor.across<0||anchor.across>1||![1,-1].includes(anchor.side))throw Error('Anchor position needs t/across from 0 to 1 and side 1 or -1');
  if(anchor.height!==undefined&&(!Number.isFinite(anchor.height)||Math.abs(anchor.height)>2000))throw Error('Anchor height must be within 2000 units');
  if(anchor.yawOffset!==undefined&&(!Number.isFinite(anchor.yawOffset)||Math.abs(anchor.yawOffset)>360))throw Error('Anchor yaw offset must be within 360 degrees');
}

export function validateMotion(m) {
  if (m == null) return;
  if (!['oscillate','rotate'].includes(m.type)) throw Error('Motion must oscillate or rotate');
  if (!Array.isArray(m.axis)||m.axis.length!==3||!m.axis.every(Number.isFinite)||m.axis.some(v=>Math.abs(v)>1)) throw Error('Motion axis must contain three values between -1 and 1');
  for (const k of ['amplitude','period','phase','rotation']) if (!Number.isFinite(m[k])) throw Error('Invalid motion '+k);
  if(m.amplitude<0||m.amplitude>1500||m.period<.5||m.period>120||Math.abs(m.phase)>100||Math.abs(m.rotation)>360) throw Error('Motion exceeds bounded kinematic limits');
  if(m.amplitude>0&&Math.hypot(...m.axis)<1e-6) throw Error('Moving translation needs a nonzero axis');
}

export function validateGeometryOptions(o={}) {
  const ranges={curve:[-300,300],drop:[-1200,4000],waveHeight:[0,600],frequency:[.5,3],segments:[1,96],endWidth:[16,5000],endSlope:[.2,4],bankStart:[-500,500],bankEnd:[-500,500],entryGrade:[-2,2],exitGrade:[-2,2]};
  for(const [key,[min,max]] of Object.entries(ranges)) if(o[key]!==undefined&&(!Number.isFinite(o[key])||o[key]<min||o[key]>max)) throw Error('Geometry '+key+' is out of range');
  if(o.segments!==undefined&&!Number.isInteger(o.segments)) throw Error('Geometry segments must be an integer');
  if(o.shape!==undefined&&!rampKinds.includes(o.shape)) throw Error('Unknown ramp shape');
  if(o.transitionEase!==undefined&&!['smooth','linear'].includes(o.transitionEase)) throw Error('Transition interpolation must be smooth or linear');
}

export function validateObjects(objects=[]) {
  if(!Array.isArray(objects)||objects.length>128) throw Error('Maximum 128 objects');
  const ids=new Set();
  for(const [i,o] of objects.entries()) {
    if(!o||!kinds.includes(o.kind)||!Object.hasOwn(materials,o.material)) throw Error('Invalid object type or material at object '+(i+1));
    for(const k of ['x','y','z','yaw','w','h','d','slope','bend','bank','dx','dy','dz','arrival']) if(!Number.isFinite(o[k])||Math.abs(o[k])>12000) throw Error('Invalid '+k+' at object '+(i+1));
    if([o.w,o.h,o.d].some(v=>v<16||v>5000)||o.slope<.2||o.slope>4||Math.abs(o.bend)>1000||Math.abs(o.bank)>500||Math.abs(o.yaw)>360||Math.abs(o.arrival)>360) throw Error('Invalid object dimensions at object '+(i+1));
    if(o.surface!==undefined&&!surfaces.includes(o.surface)) throw Error('Unknown physical surface');
    if(o.velocityPolicy!==undefined&&!['align','preserve','rotate','reset'].includes(o.velocityPolicy)) throw Error('Unknown teleport velocity policy');
    if(o.label!==undefined&&(typeof o.label!=='string'||o.label.length>80)) throw Error('Object label is too long');
    if(o.id!==undefined) {if(typeof o.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(o.id)||ids.has(o.id)) throw Error('Object IDs must be unique simple names');ids.add(o.id);}
    validateGeometryOptions(o);validateMotion(o.motion);validateAnchor(o.anchor);
    if(o.gravityScale!==undefined&&(!Number.isFinite(o.gravityScale)||o.gravityScale<.1||o.gravityScale>2)) throw Error('Gravity scale must be 0.1–2');
    if(o.strength!==undefined&&(!Number.isFinite(o.strength)||o.strength<0||o.strength>2500)) throw Error('Booster strength must be 0–2500');
    if(o.direction!==undefined&&(!Array.isArray(o.direction)||o.direction.length!==3||!o.direction.every(Number.isFinite)||Math.hypot(...o.direction)<1e-6||o.direction.some(v=>Math.abs(v)>1))) throw Error('Invalid booster direction');
  }
  return objects;
}

export function newObject(kind='wall') {
  return {kind,material:'stone',surface:'surf',x:0,y:600,z:-500,yaw:0,w:300,h:100,d:kind==='helix'?1800:300,slope:1.5,bend:0,bank:0,dx:0,dy:700,dz:-1000,arrival:0,curve:90,drop:0,waveHeight:80,frequency:1,velocityPolicy:'align',label:''};
}

export const transitionKeys = ['endWidth','endSlope','bankStart','bankEnd','entryGrade','exitGrade','transitionEase'];
export function hasTransition(o={}) {return transitionKeys.some(key=>o[key]!==undefined);}

/** Width and slope use signed values on the two faces of a paired stage. */
export function rampProfile(o,t) {
  const mix=o.transitionEase==='linear'?t:t*t*(3-2*t);
  return {
    width:o.endWidth===undefined?o.w:o.w+(o.endWidth-o.w)*mix,
    slope:o.endSlope===undefined?o.slope:o.slope+(o.endSlope-o.slope)*mix,
    bank:(o.bank||0)*Math.sin(Math.PI*t)+(o.bankStart||0)+((o.bankEnd||0)-(o.bankStart||0))*mix,
  };
}

/** Optional endpoint grades are positive downhill, in vertical/horizontal units. */
function heightProfile(o,t) {
  const drop=o.drop||0;
  if(o.entryGrade===undefined&&o.exitGrade===undefined) return -drop*t;
  const a=-(o.entryGrade??drop/o.d)*o.d,b=-(o.exitGrade??drop/o.d)*o.d,t2=t*t,t3=t2*t;
  return (t3-2*t2+t)*a+(2*t3-3*t2)*drop+(t3-t2)*b;
}

function heightDerivative(o,t) {
  const drop=o.drop||0;
  if(o.entryGrade===undefined&&o.exitGrade===undefined) return -drop;
  const a=-(o.entryGrade??drop/o.d)*o.d,b=-(o.exitGrade??drop/o.d)*o.d;
  return (3*t*t-4*t+1)*a+(6*t*t-6*t)*drop+(3*t*t-2*t)*b;
}

/** A signed face: stage pairs use +w,+slope and -w,-slope. */
export function rampPoint(o,u,t) {
  const shape=o.shape||(rampKinds.includes(o.kind)?o.kind:'ramp'),yaw=(o.yaw||0)*Math.PI/180;
  let x=(o.bend||0)*Math.sin(Math.PI*t),z=-o.d*t,angle=0;
  if(shape==='helix') {
    const sweep=(o.curve??90)*Math.PI/180;
    if(Math.abs(sweep)>1e-6) {const radius=o.d/sweep;angle=sweep*t;x=radius*(1-Math.cos(angle));z=-radius*Math.sin(angle);}
  }
  const profile=rampProfile(o,t);
  x-=profile.width*u*Math.cos(angle);z-=profile.width*u*Math.sin(angle);
  // Keep the legacy arithmetic path exact when no transition is authored.
  let y=hasTransition(o)?-profile.width*profile.slope*u+profile.bank*u+heightProfile(o,t):-o.w*o.slope*u+(o.bank||0)*Math.sin(Math.PI*t)*u-(o.drop||0)*t;
  if(shape==='wave') y+=(o.waveHeight??80)*Math.sin(Math.PI*2*(o.frequency??1)*t);
  if(shape==='bowl') y=hasTransition(o)?profile.width*profile.slope*u*u+profile.bank*u+heightProfile(o,t):o.w*o.slope*u*u+(o.bank||0)*Math.sin(Math.PI*t)*u-(o.drop||0)*t;
  return [o.x+x*Math.cos(yaw)+z*Math.sin(yaw),o.y+y,o.z-x*Math.sin(yaw)+z*Math.cos(yaw)];
}

/** Exact centreline tangent; authoring joins use this instead of visual guesses. */
export function rampTangent(o,t) {
  const shape=o.shape||o.kind||'ramp',yaw=(o.yaw||0)*Math.PI/180;
  let x=(o.bend||0)*Math.PI*Math.cos(Math.PI*t),z=-o.d;
  if(shape==='helix'&&Math.abs((o.curve??90)*Math.PI/180)>1e-6) {
    const angle=(o.curve??90)*Math.PI/180*t;x=o.d*Math.sin(angle);z=-o.d*Math.cos(angle);
  }
  let y=heightDerivative(o,t);
  if(shape==='wave') y+=(o.waveHeight??80)*Math.PI*2*(o.frequency??1)*Math.cos(Math.PI*2*(o.frequency??1)*t);
  const vector=[x*Math.cos(yaw)+z*Math.sin(yaw),y,-x*Math.sin(yaw)+z*Math.cos(yaw)],length=Math.hypot(...vector);
  return vector.map(v=>v/length);
}

export function rampSegments(o) {
  const shape=o.shape||o.kind||'ramp',curved=shape!=='ramp'||o.bend||o.bank||o.drop||hasTransition(o);
  return o.segments||(shape==='helix'?Math.max(24,Math.ceil(Math.abs(o.curve||90)/4)):curved?(shape==='ramp'?16:32):1);
}

export function rampTriangles(o) {
  const shape=o.shape||o.kind||'ramp',n=rampSegments(o),cross=shape==='bowl'?8:1,out=[];
  for(let i=0;i<n;i++) for(let j=0;j<cross;j++) {
    const A=rampPoint(o,(j+1)/cross,i/n),B=rampPoint(o,j/cross,i/n),C=rampPoint(o,j/cross,(i+1)/n),D=rampPoint(o,(j+1)/cross,(i+1)/n);
    out.push([A,B,C],[A,C,D]);
  }
  return out;
}
