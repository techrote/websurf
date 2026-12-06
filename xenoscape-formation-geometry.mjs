/** Newly authored visual-only formations, independent of simulation and RNG.
 * Meshes are normalized to a unit box and reused by type. They are ordinary
 * indexed BufferGeometry in both rendering backends, never collision objects.
 * XenoField supplies their material/atmosphere treatment, not this geometry.
 */
export const XENOSCAPE_FORMATION_TYPES=Object.freeze(['membrane','cell-tower','spire','basalt','arch','terrace','crystal','massif','fractured-basin']);

function meshBuilder() {
  const positions=[],indices=[];
  const vertex=(x,y,z)=>{const index=positions.length/3;positions.push(x,y,z);return index;};
  const triangle=(a,b,c)=>indices.push(a,b,c);
  const quad=(a,b,c,d)=>{triangle(a,b,c);triangle(a,c,d);};
  function box(x,y,z,sx,sy,sz) {
    const ids=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(p=>vertex(x+p[0]*sx/2,y+p[1]*sy/2,z+p[2]*sz/2));
    for(const face of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]])quad(...face.map(i=>ids[i]));
  }
  function tube(rings,sides=7,phase=0) {
    const ids=rings.map(ring=>Array.from({length:sides},(_,k)=>{const a=phase+k*Math.PI*2/sides+(ring.twist||0);return vertex(ring.x+Math.cos(a)*ring.radius,ring.y,ring.z+Math.sin(a)*ring.radius);}));
    for(let j=1;j<rings.length;j++)for(let k=0;k<sides;k++)quad(ids[j-1][k],ids[j][k],ids[j][(k+1)%sides],ids[j-1][(k+1)%sides]);
    for(const [j,top] of [[0,false],[rings.length-1,true]]) {
      const ring=rings[j],center=vertex(ring.x,ring.y,ring.z);
      for(let k=0;k<sides;k++)top?triangle(center,ids[j][(k+1)%sides],ids[j][k]):triangle(center,ids[j][k],ids[j][(k+1)%sides]);
    }
  }
  function finish(type) {
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<positions.length;i++) {const axis=i%3;lo[axis]=Math.min(lo[axis],positions[i]);hi[axis]=Math.max(hi[axis],positions[i]);}
    for(let i=0;i<positions.length;i++) {const axis=i%3;positions[i]=(positions[i]-(lo[axis]+hi[axis])/2)/Math.max(.0001,hi[axis]-lo[axis]);}
    return {type,positions:new Float32Array(positions),indices:new Uint16Array(indices),vertices:positions.length/3,triangles:indices.length/3};
  }
  return {vertex,triangle,quad,box,tube,finish};
}

function membrane(mesh,wrapped=false) {
  // Unequal pores and a low-frequency warp create scalloped sheets. Front/back
  // skins and pore walls preserve depth when the rider passes behind a sheet.
  const radius=.12,rows=6,columns=5;
  const point=(x,y,z)=>{
    if(wrapped){const angle=-x/(columns*Math.sqrt(3)*radius)*Math.PI*2+.035*Math.sin(y*11),r=.38+z+.03*Math.sin(y*9+angle*2);return mesh.vertex(Math.cos(angle)*r,y+.014*Math.sin(angle*3+y*4),Math.sin(angle)*r);}
    return mesh.vertex(x+.028*Math.sin(y*13),y+.018*Math.sin(x*17+y*4),z+.075*Math.sin(x*7+y*3)+.035*Math.cos(y*11));
  };
  for(let row=0;row<rows;row++)for(let column=0;column<columns;column++) {
    const cx=(column+(row%2)*.5)*Math.sqrt(3)*radius,cy=row*radius*1.5,phase=(row*17+column*31)*.371;
    const rings=[[],[],[],[]];
    for(let k=0;k<6;k++) {
      const a=Math.PI/6+k*Math.PI/3,inner=radius*(.49+.13*Math.sin(phase+k*1.37)),jx=.012*Math.sin(phase),jy=.008*Math.cos(phase*1.7);
      rings[0].push(point(cx+Math.cos(a)*radius,cy+Math.sin(a)*radius,.015));
      rings[1].push(point(cx+jx+Math.cos(a)*inner,cy+jy+Math.sin(a)*inner,.015));
      rings[2].push(point(cx+Math.cos(a)*radius,cy+Math.sin(a)*radius,-.015));
      rings[3].push(point(cx+jx+Math.cos(a)*inner,cy+jy+Math.sin(a)*inner,-.015));
    }
    for(let k=0;k<6;k++) {
      const n=(k+1)%6,[of,inf,ob,inb]=rings;
      mesh.quad(of[k],of[n],inf[n],inf[k]);mesh.quad(ob[k],inb[k],inb[n],ob[n]);
      mesh.quad(of[k],ob[k],ob[n],of[n]);mesh.quad(inf[k],inf[n],inb[n],inb[k]);
    }
  }
}

function spire(mesh) {
  const rings=Array.from({length:14},(_,j)=>{const t=j/13;return {x:Math.sin(t*3.9)*.11,y:t-.5,z:Math.sin(t*4.8)*.085,
    radius:(.31-.275*t)*(.92+.08*Math.cos(j*1.7)),twist:t*.85};});
  mesh.tube(rings,9);
}

function basalt(mesh) {
  for(let index=0;index<7;index++) {
    const angle=(index-1)*Math.PI/3,distance=index?.24:0,x=Math.cos(angle)*distance,z=Math.sin(angle)*distance;
    const height=.65+.35*(.5+.5*Math.sin(index*2.13)),radius=index?.145:.17;
    mesh.tube([{x,y:-.5,z,radius},{x:x*.98,y:height*.25-.5,z:z*.98,radius:radius*.97},
      {x:x*.9,y:height-.5,z:z*.9,radius:radius*.87}],6,Math.PI/6);
  }
}

function arch(mesh) {
  const steps=32,rows=[];
  for(let index=0;index<=steps;index++) {
    const a=index*Math.PI/steps;
    rows.push([mesh.vertex(Math.cos(a)*.5,Math.sin(a)*.5, .12),mesh.vertex(Math.cos(a)*.36,Math.sin(a)*.36,.12),
      mesh.vertex(Math.cos(a)*.5,Math.sin(a)*.5,-.12),mesh.vertex(Math.cos(a)*.36,Math.sin(a)*.36,-.12)]);
  }
  for(let index=0;index<steps;index++) {
    const a=rows[index],b=rows[index+1];
    mesh.quad(a[0],b[0],b[1],a[1]);mesh.quad(a[2],a[3],b[3],b[2]);
    mesh.quad(a[0],a[2],b[2],b[0]);mesh.quad(a[1],b[1],b[3],a[3]);
  }
  for(const side of [-1,1]) {
    mesh.box(side*.43,-.25,0,.14,.5,.24);mesh.box(side*.43,-.475,0,.25,.05,.34);mesh.box(side*.43,-.08,0,.2,.06,.3);
  }
}

function terrace(mesh) {
  const heights=[-.5,-.24,-.22,.02,.04,.27,.29,.5],radii=[.48,.48,.39,.39,.3,.3,.19,.19];
  mesh.tube(heights.map((y,index)=>({x:Math.sin(index*.8)*.03,y,z:Math.cos(index*.9)*.04,radius:radii[index],twist:index<2?0:.06})),9,.2);
}

function crystal(mesh) {
  for(let index=0;index<7;index++) {
    const angle=(index-3)*.25,x=(index-3)*.11,z=Math.sin(index*1.9)*.08,height=.56+.44*(.5+.5*Math.cos(index*.93));
    mesh.tube([{x,y:-.5,z,radius:.105},{x:x+Math.sin(angle)*.2,y:height*.65-.5,z:z+.07,radius:.095},
      {x:x+Math.sin(angle)*.4,y:height-.5,z:z+.11,radius:.006}],5,index*.5);
  }
}

/** Deterministic continuous relief, with deliberately irregular terrain rather
 * than a walkable flat platform. All vertices stay inside the normalized unit
 * box. A closed skirt and underside prevent floating open sheets in overview.
 * Vertex winding is outward, including the upper surface.
 */
function terrain(mesh,nx,nz,height){
  const top=[],bottom=[];
  for(let j=0;j<=nz;j++){
    const row=[],low=[];
    for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/nz,x=u-.5,z=v-.5;
      row.push(mesh.vertex(x,height(u,v),z));
      // The lower surface shares a regular grid, making the entire landform
      // watertight without overlapping cap triangles.
      low.push(mesh.vertex(x,-.6,z));
    }
    top.push(row);bottom.push(low);
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=top[j][i],b=top[j][i+1],c=top[j+1][i+1],d=top[j+1][i];
    if((i+j)%2===0)mesh.quad(a,d,c,b);else mesh.quad(b,a,d,c);
    mesh.quad(bottom[j][i],bottom[j][i+1],bottom[j+1][i+1],bottom[j+1][i]);
  }
  for(let i=0;i<nx;i++){
    mesh.quad(top[0][i],top[0][i+1],bottom[0][i+1],bottom[0][i]);
    mesh.quad(top[nz][i+1],top[nz][i],bottom[nz][i],bottom[nz][i+1]);
  }
  for(let j=0;j<nz;j++){
    mesh.quad(top[j+1][0],top[j][0],bottom[j][0],bottom[j+1][0]);
    mesh.quad(top[j][nx],top[j+1][nx],bottom[j+1][nx],bottom[j][nx]);
  }
}
function massif(mesh){
  terrain(mesh,10,18,(u,v)=>{
    const x=u-.5,z=v-.5;
    // Broad eroded shoulders and an asymmetric, broken ridge crest.
    const crest=.075*Math.sin(z*18.0)+.045*Math.sin(z*39.0+1.2);
    const shoulder=Math.max(0,1-Math.abs(x-crest)*2.35);
    const erosion=.08*Math.sin(x*31.0+z*15.0)+.045*Math.cos(z*43.0-x*21.0);
    const raw=.08+.67*shoulder+.10*Math.cos(z*9.5)+erosion;
    // A subtle strata terrace, not an exactly planar surface.
    return .76*raw+.24*Math.floor(raw*7)/7;
  });
}
function fracturedBasin(mesh){
  terrain(mesh,20,20,(u,v)=>{
    const x=u-.5,z=v-.5;
    const channel=x-.14*Math.sin(z*9.0)-.035*Math.sin(z*25.0);
    const banks=1-Math.exp(-Math.abs(channel)*12.0);
    const strata=.075*Math.sin(x*41+z*9)+.065*Math.sin(z*31-x*17)+.045*Math.cos((x+z)*71);
    const relief=.16*banks+.10*Math.cos(x*11-z*7)+strata;
    return -.19+relief;
  });
}
const factories={membrane,'cell-tower':mesh=>membrane(mesh,true),spire,basalt,arch,terrace,crystal,massif,'fractured-basin':fracturedBasin};
export function buildXenoscapeFormation(type) {
  if(!Object.hasOwn(factories,type))throw Error('Unknown Xenoscape formation: '+type);
  const mesh=meshBuilder();factories[type](mesh);return mesh.finish(type);
}
/** Low-frequency, linear-light geological albedo. Sampled once at mesh
 * construction, not at every screen pixel. No change to terrain shape.
 * Colour varies with relief and broken sediment bands; unlike the foreground
 * atlas/spectral graph, these formations do not inherit metallic iridescence.
 */
export function geologicalVertexColors(positions,type) {
  if(!['massif','fractured-basin'].includes(type))throw Error('Geological colour requires a terrain formation');
  const colors=new Float32Array(positions.length);
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    const crest=Math.max(0,Math.min(1,y+.5));
    const ripple=.5+.5*Math.sin(y*28+Math.sin(z*9+x*6)*1.7);
    const erosion=.5+.5*Math.sin(x*12-z*8+Math.cos(z*19)*.8);
    const tone=.76+.26*crest+.10*ripple+.08*erosion;
    const warmth=.025*(ripple-.5);
    colors[i]=tone+warmth;colors[i+1]=tone;colors[i+2]=tone-warmth;
  }
  return colors;
}
export function createXenoscapeFormationGeometry(THREE,type) {
  const data=buildXenoscapeFormation(type),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.positions,3));geometry.setIndex(new THREE.BufferAttribute(data.indices,1));
  if(type==='massif'||type==='fractured-basin')geometry.setAttribute('color',new THREE.BufferAttribute(geologicalVertexColors(data.positions,type),3));
  geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.userData={xenoscapeVisualOnly:true,formation:type,triangles:data.triangles};return geometry;
}
