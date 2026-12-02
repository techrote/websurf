import {rampPoint,rampSegments} from './scene-objects.mjs';
import {stageFaceGeometry,resolveObjectAnchor} from './scene-compiler.mjs';

// A click may be on a faceted approximation of the authored profile. Keep the
// resulting placement close enough to the visible mesh to avoid surprise jumps.
export const MAX_PICK_DEVIATION=32;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const subtract=(a,b)=>a.map((value,i)=>value-b[i]);
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const distance=(a,b)=>Math.hypot(...subtract(a,b));

function barycentric(triangle,point) {
  const a=subtract(triangle[1],triangle[0]),b=subtract(triangle[2],triangle[0]),p=subtract(point,triangle[0]);
  const aa=dot(a,a),ab=dot(a,b),bb=dot(b,b),pa=dot(p,a),pb=dot(p,b),denominator=aa*bb-ab*ab;
  if(denominator<=1e-12*Math.max(1,aa*bb))throw Error('This stage triangle is too thin to place an attachment reliably.');
  const second=(bb*pa-ab*pb)/denominator,third=(aa*pb-ab*pa)/denominator,weights=[1-second-third,second,third];
  const projected=triangle[0].map((_,axis)=>weights.reduce((sum,weight,i)=>sum+weight*triangle[i][axis],0));
  // Render buffers use Float32 positions, while compilation keeps doubles.
  if(weights.some(value=>value<-.001||value>1.001)||distance(point,projected)>.05)throw Error('The pointer does not lie on this visible stage triangle.');
  const bounded=weights.map(value=>clamp(value,0,1)),total=bounded.reduce((sum,value)=>sum+value,0);
  return bounded.map(value=>value/total);
}

/** Match a visible compiled triangle to its original longitudinal/cross grid.
 * No nearest-stage search is used: shared regions keep the face actually hit.
 * A small bounded inverse in X/Z reduces faceting drift inside that same cell. */
export function stageAttachmentFromHit(document,source,triangleIndex,point,{height=0,yawOffset=0}={}) {
  const match=/^stage:(\d+):ramp:(-?1)$/.exec(source?.id||'');
  if(!match||source.kind!=='ramp'||source.object!==undefined||Number(match[1])!==source.stage)throw Error('Point at a stage face to place this attachment.');
  const stageIndex=source.stage,side=Number(match[2]),stage=document.stages[stageIndex];
  if(!stage)throw Error('The picked stage no longer exists.');
  if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))throw Error('Invalid surface-pick point.');
  const geometry=stageFaceGeometry(stage,document.theme,document.stageProperties?.[stageIndex]||{},side);
  const segments=rampSegments(geometry),cross=geometry.shape==='bowl'?8:1;
  if(!Number.isInteger(triangleIndex)||triangleIndex<0||triangleIndex>=segments*cross*2||source.triangles?.length!==segments*cross*2)throw Error('The picked triangle does not match this stage profile.');
  const cell=Math.floor(triangleIndex/2),row=Math.floor(cell/cross),column=cell%cross;
  const t0=row/segments,t1=(row+1)/segments,u0=column/cross,u1=(column+1)/cross;
  const A=[t0,u1],B=[t0,u0],C=[t1,u0],D=[t1,u1],uv=triangleIndex%2?[A,C,D]:[A,B,C];
  const expected=uv.map(([t,u])=>rampPoint(geometry,u,t)),triangle=source.triangles[triangleIndex];
  if(expected.some((vertex,i)=>distance(vertex,triangle[i])>1e-7))throw Error('Stage geometry changed during placement. Pick its updated surface again.');
  const weights=barycentric(triangle,point);
  let t=uv.reduce((sum,value,i)=>sum+weights[i]*value[0],0),across=uv.reduce((sum,value,i)=>sum+weights[i]*value[1],0);
  for(let iteration=0;iteration<8;iteration++) {
    const p=rampPoint(geometry,across,t),error=[p[0]-point[0],p[2]-point[2]];
    if(Math.hypot(...error)<1e-7)break;
    const ta=clamp(t-1e-5,t0,t1),tb=clamp(t+1e-5,t0,t1),ua=clamp(across-1e-5,u0,u1),ub=clamp(across+1e-5,u0,u1);
    const alongA=rampPoint(geometry,across,ta),alongB=rampPoint(geometry,across,tb),crossA=rampPoint(geometry,ua,t),crossB=rampPoint(geometry,ub,t);
    const tx=(alongB[0]-alongA[0])/(tb-ta),tz=(alongB[2]-alongA[2])/(tb-ta),ux=(crossB[0]-crossA[0])/(ub-ua),uz=(crossB[2]-crossA[2])/(ub-ua),determinant=tx*uz-tz*ux;
    if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-8)break;
    const nextT=clamp(t-(error[0]*uz-error[1]*ux)/determinant,t0,t1),nextAcross=clamp(across-(tx*error[1]-tz*error[0])/determinant,u0,u1);
    if(Math.abs(nextT-t)+Math.abs(nextAcross-across)<1e-12)break;
    t=nextT;across=nextAcross;
  }
  const anchor={stage:stageIndex,t:clamp(t,0,1),side,across:clamp(across,0,1),height,yawOffset};
  const resolved=resolveObjectAnchor({id:'surface-pick',anchor},document.stages,document.theme,document.stageProperties);
  const position=[resolved.x,resolved.y,resolved.z],surfacePoint=[resolved.x,resolved.y-height,resolved.z],deviation=distance(surfacePoint,point);
  if(deviation>MAX_PICK_DEVIATION)throw Error('This mesh is too coarsely segmented for precise attachment picking. Increase its segments or use the attachment fields.');
  return {anchor,position,yaw:resolved.yaw,surfacePoint,meshPoint:[...point],deviation,triangleIndex};
}
