// Explicit swept primitives. Coordinates are arrays; render libraries do not participate.
const EPSILON = 1e-9;
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
export const sub = (a, b) => a.map((v, i) => v-b[i]);
export const add = (a, b) => a.map((v, i) => v+b[i]);
export const scale = (a, n) => a.map(v => v*n);
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export function normalize(a) { const n = Math.hypot(...a); return n > EPSILON ? scale(a, 1/n) : [0, 0, 0]; }
export function rotateY(p, angle) { const c = Math.cos(angle), s = Math.sin(angle); return [p[0]*c+p[2]*s, p[1], -p[0]*s+p[2]*c]; }

// Segment versus an axis-aligned box. Callers own yaw transforms and player padding.
// An inside start has axis=-1; it is deliberately not assigned a fictitious impact normal.
export function sweepBox(a, b, half) {
  let enter=0, exit=1, axis=-1, sign=0;
  for (let i=0; i<3; i++) {
    const d=b[i]-a[i];
    if (Math.abs(d)<EPSILON) { if (Math.abs(a[i])>half[i]) return null; continue; }
    let lo=(-half[i]-a[i])/d, hi=(half[i]-a[i])/d;
    if (lo>hi) [lo,hi]=[hi,lo];
    if (lo>=enter) { enter=lo; axis=i; sign=-Math.sign(d); }
    exit=Math.min(exit,hi);
    if (enter>exit) return null;
  }
  return {enter,exit,axis,sign};
}

export function triangleRecord(vertices) {
  let [a,b,c]=vertices;
  let n=normalize(cross(sub(b,a),sub(c,a)));
  if (n[1]<0) { [b,c]=[c,b]; n=scale(n,-1); }
  return {a,b,c,n, min:[0,1,2].map(i=>Math.min(a[i],b[i],c[i])), max:[0,1,2].map(i=>Math.max(a[i],b[i],c[i]))};
}

// Point-in-triangle tolerance is in world units, so a long thin ramp does not
// acquire a huge artificial edge. Upper-face support keeps the original foot-point model.
export function pointInTriangle(p, triangle, tolerance=.04) {
  const {a,b,c,n}=triangle;
  for (const [u,v] of [[a,b],[b,c],[c,a]]) {
    const edge=sub(v,u);
    if (dot(cross(edge,sub(p,u)),n)<-tolerance*Math.hypot(...edge)) return false;
  }
  return true;
}
// A boundary crossing which immediately leaves a finite face is not an impact
// with that face's infinite plane. Tangential travel along the edge is retained.
export function triangleEdgeExit(point,direction,triangle) {
  const {a,b,c,n}=triangle;
  for(const [u,v] of [[a,b],[b,c],[c,a]]) {
    const edge=sub(v,u),length=Math.hypot(...edge);
    if(dot(cross(edge,sub(point,u)),n)<=1e-8*length&&dot(cross(edge,direction),n)<-1e-9*length)return true;
  }
  return false;
}
export function sweepTriangle(start, end, triangle, clearance=16) {
  const t=triangle.n ? triangle : triangleRecord(triangle), {a,n}=t;
  if (dot(n,n)<.99) return null;
  const s=[start[0],start[1]-clearance,start[2]], e=[end[0],end[1]-clearance,end[2]];
  const before=dot(sub(s,a),n), after=dot(sub(e,a),n);
  if (before < -.08 || after > 1e-8 || after>=before-1e-10) return null;
  const enter=Math.max(0,Math.min(1,before/(before-after)));
  const point=s.map((x,i)=>x+(e[i]-x)*enter);
  return pointInTriangle(point,t)&&!triangleEdgeExit(point,sub(e,s),t) ? {enter,n,point} : null;
}

export function boundsOverlap(a, b) { return a.min.every((v,i)=>v<=b.max[i] && a.max[i]>=b.min[i]); }
export function segmentBounds(a, b, pad=0) { return {min:a.map((v,i)=>Math.min(v,b[i])-pad), max:a.map((v,i)=>Math.max(v,b[i])+pad)}; }

// A small deterministic AABB tree. Static geometry is built once; moving geometry
// stays in a separate bounded list. The tree changes candidate cost, never semantics.
export function createBroadphase(records) {
  const merge=list=>({min:[0,1,2].map(i=>Math.min(...list.map(r=>r.min[i]))),max:[0,1,2].map(i=>Math.max(...list.map(r=>r.max[i])))});
  function build(list) {
    if (!list.length) return null;
    const bounds=merge(list);
    if (list.length<=8) return {...bounds,records:list};
    const sizes=bounds.max.map((v,i)=>v-bounds.min[i]), axis=sizes.indexOf(Math.max(...sizes));
    const sorted=[...list].sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis])||a.order-b.order), m=sorted.length>>1;
    return {...bounds,left:build(sorted.slice(0,m)),right:build(sorted.slice(m))};
  }
  const root=build(records);
  return {query(bounds) {
    const found=[], stack=root?[root]:[];
    while(stack.length) { const node=stack.pop(); if(!boundsOverlap(node,bounds))continue;
      if(node.records) { for(const r of node.records)if(boundsOverlap(r,bounds))found.push(r); }
      else { stack.push(node.right,node.left); }
    }
    return found.sort((a,b)=>a.order-b.order);
  }};
}
