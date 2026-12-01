/** Bounded visual descriptors. Scenery never enters collision or replay state. */
export const WORLD_THEMES=Object.freeze([
  {name:'Stone / vaulted',zenith:0x0b182a,horizon:0x40586a,nadir:0x101c28,sun:0xffdfb4,landmark:0x526576,style:'arches'},
  {name:'Glass / tidal',zenith:0x0b2030,horizon:0x376775,nadir:0x0c2029,sun:0xc4ede8,landmark:0x3c6570,style:'crystals'},
  {name:'Garden / terraced',zenith:0x12212c,horizon:0x536b60,nadir:0x142824,sun:0xf0dfb2,landmark:0x566f65,style:'groves'},
  {name:'Foundry / gantries',zenith:0x101c2d,horizon:0x526674,nadir:0x17242e,sun:0xf4cc97,landmark:0x596676,style:'gantries'},
  {name:'Helix / orbital',zenith:0x16172f,horizon:0x615670,nadir:0x201d30,sun:0xe7c8ed,landmark:0x675c77,style:'orbits'},
  {name:'Pendulum / spires',zenith:0x172030,horizon:0x6b6165,nadir:0x25242c,sun:0xf2d5b1,landmark:0x756772,style:'spires'},
].map(theme=>Object.freeze(theme)));
export const CANYON_ENVIRONMENTS=Object.freeze({
  'redstone-canyon':Object.freeze({name:'Redstone / sandstone canyon',zenith:0x233b50,horizon:0xbc8b65,nadir:0x4b2d26,sun:0xffce8d,landmark:0xa66d48,background:0x624d42,style:'mesas'}),
  'verdant-canyon':Object.freeze({name:'Verdant / river canyon',zenith:0x1e4050,horizon:0x85a991,nadir:0x263c35,sun:0xf1e5bc,landmark:0x637c66,background:0x40564c,style:'mesas'}),
  'twilight-canyon':Object.freeze({name:'Twilight / basalt rift',zenith:0x151d38,horizon:0x766e98,nadir:0x29263b,sun:0xe0bedb,landmark:0x62617a,background:0x38364b,style:'mesas'})
});
export const getWorldTheme=(value,environment)=>typeof environment==='string'&&Object.hasOwn(CANYON_ENVIRONMENTS,environment)?CANYON_ENVIRONMENTS[environment]:WORLD_THEMES[Number.isInteger(value)&&value>=0&&value<WORLD_THEMES.length?value:0];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function makeDistantLandmarks(bounds,theme=0,{legacy=false,environment}={}){
  if(legacy)return [];
  if(!bounds||!Array.isArray(bounds.min)||!Array.isArray(bounds.max)||bounds.min.length!==3||bounds.max.length!==3||![...bounds.min,...bounds.max].every(Number.isFinite))throw Error('Finite scenery bounds are required');
  const style=getWorldTheme(theme,environment).style,c=bounds.min.map((n,i)=>(n+bounds.max[i])/2),span=bounds.min.map((n,i)=>Math.max(1,bounds.max[i]-n));
  const margin=clamp(span[0]*.35,1200,4200),xspan=span[0]/2+margin,height=clamp(span[1]*.4+span[2]*.07,700,2600),base=bounds.min[1]-height*.35;
  const landmarks=[],add=(shape,position,size,yaw=0,extra={})=>landmarks.push({shape,position,size,yaw,...extra});
  for(const side of [-1,1])for(let i=0;i<3;i++){
    const x=c[0]+side*xspan,z=c[2]+(i-1)*Math.max(1700,span[2]*.36),h=height*(.72+i*.18),width=clamp(height*.075,55,170);
    if(style==='mesas'){
      // Layered faceted silhouettes stay outside the physical course envelope.
      // The nearby authored strata are the actual collision geometry.
      for(let n=0;n<3;n++){
        const w=Math.min(margin*.65,1500)*(1-n*.22),layerHeight=h*(.65-n*.12),layerY=base+h*.32+n*h*.43;
        add('pillar',[x+side*n*100,layerY,z+(i%2?200:-200)],[w,layerHeight,w],i*.37,{sides:5+i,taper:.76});
      }
    }else if(style==='arches'||style==='gantries'){
      const opening=clamp(span[2]*.06,650,1600),top=base+h;
      add('box',[x,base+h/2,z-opening/2],[width,h,width]);add('box',[x,base+h/2,z+opening/2],[width,h,width]);
      add('box',[x,top,z],[width,style==='arches'?width:width*.55,opening+width]);
      if(style==='gantries')add('box',[x+side*width,top-h*.16,z],[width*.4,width*.4,opening+width]);
    }else if(style==='crystals'){
      // Pointed vertical silhouettes cannot be mistaken for recovery platforms.
      for(let n=0;n<3;n++){
        const crystalHeight=h*(.72+n*.22);
        add('pillar',[x+side*n*200,base+crystalHeight/2,z+(n-1)*310],[105+n*18,crystalHeight,105+n*18],n*.24,{sides:5,taper:0});
      }
    }else if(style==='groves'){
      for(let n=0;n<3;n++)add('pillar',[x+side*n*220,base+h*(.5+n*.06),z+(n-1)*270],[180-n*20,h*(1+n*.12),180-n*20],0,{sides:6,taper:.55});
    }else if(style==='orbits'){
      const radius=h*.32,top=base+h*.75;
      for(const offset of [-radius,radius])add('pillar',[x,base+h*.375,z+offset],[width,h*.75,width],0,{sides:8,taper:1});
      add('ring',[x,top,z],[radius,radius,width*.35],Math.PI/2,{segments:24,arc:Math.PI});
    }else{
      add('pillar',[x,base+h*.5,z],[230,h,230],Math.PI/4,{sides:4,taper:0});
      add('pillar',[x+side*330,base+h*.35,z+260],[120,h*.7,120],Math.PI/4,{sides:4,taper:0});
    }
  }
  return landmarks;
}

/** Gate names are bounded in CSS pixels, with near/edge fading. Their world
 * anchors remain fixed; this never moves a trigger or reads browser HUD state. */
export function signalLabelPresentation({depth,ndcX=0,ndcY=0,viewportWidth,viewportHeight,fov=90}={}){
  const hidden={visible:false,opacity:0,width:0,height:0,pixelWidth:0,pixelHeight:0};
  if(![depth,ndcX,ndcY,viewportWidth,viewportHeight,fov].every(Number.isFinite)||depth<=60||viewportWidth<1||viewportHeight<1)return hidden;
  const pixelsPerUnit=viewportHeight/(2*Math.tan(clamp(fov,30,130)*Math.PI/360)*depth);
  const pixelWidth=Math.min(300*pixelsPerUnit,220,viewportWidth*.24),pixelHeight=pixelWidth*56/300;
  const x=(ndcX+1)*viewportWidth/2,y=(1-ndcY)*viewportHeight/2;
  const marginY=Math.min(64,Math.max(12,viewportHeight*.07));
  const clearance=Math.min(x-pixelWidth/2-8,viewportWidth-x-pixelWidth/2-8,y-pixelHeight/2-marginY,viewportHeight-y-pixelHeight/2-12);
  const opacity=clamp((depth-60)/140,0,1)*clamp((pixelWidth-38)/24,0,1)*clamp(clearance/18,0,1);
  return {visible:opacity>.015,opacity,width:pixelWidth/pixelsPerUnit,height:pixelHeight/pixelsPerUnit,pixelWidth,pixelHeight};
}

/** Short entrance-plane brackets suggest checkpoint/split extents without
 * drawing a cage across the riding surface. The authored trigger is unchanged. */
export function signalGateCorners(object,pivot=[0,0,0]){
  if(!['checkpoint','split'].includes(object?.kind)||!object.pos||!object.size)return [];
  const [width,height,depth]=object.size;
  if(![...object.pos,width,height,depth,...pivot,object.yaw||0].every(Number.isFinite)||Math.min(width,height,depth)<=0)return [];
  const x=width/2,y=height/2,z=depth/2+.7,armX=Math.min(width*.12,80),armY=Math.min(height*.12,80),segments=[];
  const yaw=(object.yaw||0)*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  const point=(px,py)=>[object.pos[0]+px*c+z*s-pivot[0],object.pos[1]+py-pivot[1],object.pos[2]-px*s+z*c-pivot[2]];
  for(const sx of [-1,1])for(const sy of [-1,1]){
    const corner=point(sx*x,sy*y);
    segments.push(...corner,...point(sx*(x-armX),sy*y),...corner,...point(sx*x,sy*(y-armY)));
  }
  return segments;
}

/** Signals use shape as well as color. Static glyphs join the line batches. */
export function signalGlyph(object,pivot=[0,0,0]){
  if(!object?.pos||!object?.size)return [];
  if(!['teleport','finish','checkpoint','split','booster','gravity','void'].includes(object.kind))return [];
  const lightGate=['checkpoint','split'].includes(object.kind);
  const w=Math.min(object.size[0]*.35,lightGate?70:210),h=Math.min(object.size[1]*.35,lightGate?48:140),z=object.size[2]/2+.7,segments=[];
  const yaw=(object.yaw||0)*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  // These wide authored volumes often intersect the ramp ridge. Keep their
  // glyph just inside the upper boundary, where the surf mesh cannot bury it.
  const lift=lightGate?Math.max(0,object.size[1]/2-h*.7):0;
  const point=(x,y,depth=z)=>[object.pos[0]+x*c+depth*s-pivot[0],object.pos[1]+y+lift-pivot[1],object.pos[2]-x*s+depth*c-pivot[2]];
  const line=(a,b)=>segments.push(...point(...a),...point(...b));
  const chain=points=>{for(let i=1;i<points.length;i++)line(points[i-1],points[i]);};
  if(object.kind==='teleport'){
    for(const scale of [1,.84])chain([[-w*.65,-h],[-w,-h*.6],[-w,h*.6],[-w*.65,h],[w*.65,h],[w,h*.6],[w,-h*.6],[w*.65,-h],[-w*.65,-h]].map(p=>p.map(n=>n*scale)));
    line([-w*.3,0],[w*.3,0]);chain([[0,h*.28],[w*.3,0],[0,-h*.28]]);
  }else if(object.kind==='finish'){
    line([-w,h*.65],[w,h*.65]);line([-w,h*.95],[w,h*.95]);
    for(let i=0;i<=10;i++){const x=-w+2*w*i/10;line([x,h*(i%2?.65:.8)],[x,h*(i%2?.8:.95)]);}
    chain([[-w*.22,-h*.1],[-w*.04,-h*.32],[w*.34,h*.3]]);
  }else if(object.kind==='checkpoint'){
    chain([[0,h*.6],[w*.55,0],[0,-h*.6],[-w*.55,0],[0,h*.6]]);line([-w*.18,0],[w*.18,0]);line([0,-h*.2],[0,h*.2]);
  }else if(object.kind==='split'){
    for(const x of [-w*.35,w*.35]){line([x,-h*.55],[x,h*.55]);line([x-w*.12,h*.55],[x+w*.12,h*.55]);line([x-w*.12,-h*.55],[x+w*.12,-h*.55]);}
  }else if(object.kind==='booster'){
    for(let i=-1;i<=1;i++)chain([[-w*.3,-h*.45+i*h*.42],[0,-h*.1+i*h*.42],[w*.3,-h*.45+i*h*.42]]);
  }else if(object.kind==='gravity'){
    chain([[-w*.5,0],[0,h*.6],[w*.5,0],[0,-h*.6],[-w*.5,0]]);line([0,-h*.3],[0,h*.3]);
  }else{line([-w*.4,-h*.5],[w*.4,h*.5]);line([-w*.4,h*.5],[w*.4,-h*.5]);}
  return segments;
}
