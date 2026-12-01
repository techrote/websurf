/** Add only the remaining projected wish-speed budget. The air cap is not a speed limit. */
export function accelerate(v, wish, cap, budget) {
  const projected=v.reduce((sum,x,i)=>sum+x*wish[i],0);
  const add=Math.max(0,Math.min(cap-projected,budget));
  return v.map((x,i)=>x+wish[i]*add);
}
/** Remove inward normal velocity without scaling the tangent. Unit normals required. */
export function clip(v, normal) {
  const into=Math.min(0,v.reduce((sum,x,i)=>sum+x*normal[i],0));
  return v.map((x,i)=>x-into*normal[i]);
}
export function optimalAngle(speed,cap,budget) {
  if(speed<=0||budget<=0)return 0;
  return Math.acos(Math.max(-1,Math.min(1,(cap-Math.min(cap,budget))/speed)));
}
export function groundFriction(v, dt, friction=4, stopSpeed=100) {
  const speed=Math.hypot(v[0],v[2]);
  const factor=speed>0?Math.max(0,speed-Math.max(speed,stopSpeed)*friction*dt)/speed:0;
  return [v[0]*factor,v[1],v[2]*factor];
}
/** Clip against every active plane, then retry earlier planes after corner clipping. */
export function clipManifold(v, normals) {
  let result=[...v];
  for(let pass=0;pass<normals.length+1;pass++) {
    let changed=false;
    for(const n of normals) {
      if(result.reduce((s,x,i)=>s+x*n[i],0)<-1e-8) {result=clip(result,n);changed=true;}
    }
    if(!changed)break;
  }
  return result;
}

/** Closest velocity satisfying n·v >= minimum for a small contact manifold.
 * Moving surfaces contribute minimum=n·surfaceVelocity. Enumerating up to three
 * active planes is exact in 3D and avoids ping-pong between a ramp and a moving wall.
 * Inconsistent opposing constraints are a crush, not an invitation to add energy.
 */
export function projectContactVelocity(velocity, constraints) {
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),tolerance=1e-6;
  const feasible=v=>constraints.every(c=>dot(v,c.normal)>=c.minimum-tolerance);
  if(feasible(velocity))return {velocity:[...velocity],crushed:false};
  let best=null,bestDistance=Infinity;
  function solve(matrix,rhs) {
    const n=rhs.length,a=matrix.map((row,i)=>[...row,rhs[i]]);
    for(let col=0;col<n;col++) {
      let pivot=col;for(let row=col+1;row<n;row++)if(Math.abs(a[row][col])>Math.abs(a[pivot][col]))pivot=row;
      if(Math.abs(a[pivot][col])<1e-8)return null;
      [a[col],a[pivot]]=[a[pivot],a[col]];const div=a[col][col];for(let j=col;j<=n;j++)a[col][j]/=div;
      for(let row=0;row<n;row++)if(row!==col){const mul=a[row][col];for(let j=col;j<=n;j++)a[row][j]-=mul*a[col][j];}
    }
    return a.map(row=>row[n]);
  }
  function inspect(chosen) {
    const selected=chosen.map(i=>constraints[i]),matrix=selected.map(a=>selected.map(b=>dot(a.normal,b.normal))),rhs=selected.map(c=>c.minimum-dot(velocity,c.normal)),lambda=solve(matrix,rhs);
    if(!lambda||lambda.some(x=>x< -tolerance))return;
    const v=velocity.map((x,i)=>x+selected.reduce((s,c,j)=>s+lambda[j]*c.normal[i],0));if(!feasible(v))return;
    const distance=v.reduce((s,x,i)=>s+(x-velocity[i])**2,0);if(distance<bestDistance){bestDistance=distance;best=v;}
  }
  function subsets(start,chosen) {if(chosen.length)inspect(chosen);if(chosen.length===3)return;for(let i=start;i<constraints.length;i++)subsets(i+1,[...chosen,i]);}
  subsets(0,[]);return {velocity:best||[...velocity],crushed:!best};
}
