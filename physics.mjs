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
 * Unit normals required.
 * Moving surfaces contribute minimum=n·surfaceVelocity. Enumerating up to three
 * active planes is exact in 3D and avoids ping-pong between a ramp and a moving wall.
 * Alternative groups describe convex box edges: satisfying any face in a group
 * is enough to stay outside that one box. Independent surfaces remain required.
 * Inconsistent opposing constraints are a crush, not an invitation to add energy.
 */
export function projectContactVelocity(velocity, constraints, alternatives=[]) {
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),tolerance=1e-6;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const satisfies=(v,c)=>dot(v,c.normal)>=c.minimum-tolerance,feasible=v=>constraints.every(c=>satisfies(v,c))&&alternatives.every(group=>group.some(c=>satisfies(v,c)));
  if(feasible(velocity))return {velocity:[...velocity],crushed:false};
  // Every feasible branch is an intersection of half-spaces. Its closest point
  // uses at most three active planes, so the same bounded enumeration covers all
  // branches without expanding the Cartesian product of alternative groups.
  const planes=[];for(const p of [...constraints,...alternatives.flat()])if(!planes.some(c=>Math.hypot(...c.normal.map((v,i)=>v-p.normal[i]))<=1e-10&&Math.abs(c.minimum-p.minimum)<=1e-10))planes.push(p);
  let best=null,bestDistance=Infinity;
  function inspect(chosen) {
    const selected=chosen.map(i=>planes[i]),rhs=selected.map(c=>c.minimum-dot(velocity,c.normal)),a=selected[0].normal,basis=[a],amounts=[rhs[0]],lambda=[rhs[0]];
    // An orthogonal basis avoids squaring the condition number in a Gram matrix.
    // Near-opposing walls can be feasible even when 1-(a·b)^2 rounds to zero.
    if(selected.length>=2) {
      const b=selected[1].normal,edge=cross(a,b),sine=Math.hypot(...edge);if(sine<1e-14)return;
      const cosine=dot(a,b),second=cross(edge,a).map(v=>v/sine),amount=(rhs[1]-cosine*rhs[0])/sine;basis.push(second);amounts.push(amount);lambda[1]=amount/sine;lambda[0]=rhs[0]-cosine*lambda[1];
      if(selected.length===3) {
        const c=selected[2].normal,third=edge.map(v=>v/sine),x=dot(c,a),y=dot(c,second),z=dot(c,third);if(Math.abs(z)<1e-14)return;
        const amount=(rhs[2]-x*amounts[0]-y*amounts[1])/z;basis.push(third);amounts.push(amount);lambda[2]=amount/z;lambda[1]=(amounts[1]-y*lambda[2])/sine;lambda[0]=amounts[0]-cosine*lambda[1]-x*lambda[2];
      }
    }
    if(lambda.some(x=>!Number.isFinite(x)||x< -tolerance))return;
    const v=velocity.map((x,i)=>x+basis.reduce((sum,normal,j)=>sum+amounts[j]*normal[i],0));if(v.some(x=>!Number.isFinite(x))||!feasible(v))return;
    const distance=v.reduce((s,x,i)=>s+(x-velocity[i])**2,0);if(distance<bestDistance){bestDistance=distance;best=v;}
  }
  function subsets(start,chosen) {if(chosen.length)inspect(chosen);if(chosen.length===3)return;for(let i=start;i<planes.length;i++)subsets(i+1,[...chosen,i]);}
  subsets(0,[]);return {velocity:best||[...velocity],crushed:!best};
}
