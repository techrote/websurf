import {xenoscapeExpeditions} from './xenoscape-expeditions.mjs';
import {stageFrame,stageFaceGeometry,compileScene} from './scene-compiler.mjs';
import {rampTriangles} from './scene-objects.mjs';
import {XENOSCAPE_PRESET_IDS} from './xenoscape-catalogue.mjs';
import {XENOSCAPE_FORMATION_TYPES} from './xenoscape-formation-geometry.mjs';
import {hashData} from './replay.mjs';

// Authored presentation sidecars never enter a course document or compileScene.
// Their path samples are a read-only environmental coordinate system, not a
// route controller. Decorative geometry must never become a simulation object.
export const XENOSCAPE_VISUAL_FORMAT='websurf-xenoscape-regions';
export const XENOSCAPE_VISUAL_VERSION=1;
export const XENOSCAPE_LANDMARK_LIMIT=160;
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
const smooth=t=>t*t*(3-2*t);
const rgb=hex=>[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const definitions={
  'cellular-descent':{defaultPresetId:'cellular-heavens',structure:'membranes',color:'#b8cab2',accent:'#e0ecc2',timeline:[
    [0,'cellular-heavens','Membrane rim'],[.3,'porcelain-storm','Hollow cloud chambers'],[.62,'celestial-gardens','Light through the pores'],[.87,'cellular-heavens','The lower cellular vault']]},
  planetfall:{defaultPresetId:'planetfall',structure:'planetary',color:'#6c7888',accent:'#d8aa7c',timeline:[
    [0,'planetfall','Orbital rim'],[.2,'ion-veil','Upper ionosphere'],[.4,'gas-giant','The cloud deck'],[.65,'alien-monsoon','Atmospheric entry'],[.83,'xenocanyon','Planetary geology']]},
  'nebular-gorge':{defaultPresetId:'nebular-river',structure:'crystals',color:'#5a477b',accent:'#bd9ce0',timeline:[
    [0,'void-descent','Rift mouth'],[.2,'nebular-river','The luminous river'],[.54,'chromatic-rift','Energy curtains'],[.82,'crystal-expanse','Crystalline outlet']]},
  'infinite-cathedral':{defaultPresetId:'infinite-cathedral',structure:'cathedral',color:'#8e887b',accent:'#d4bea1',timeline:[
    [0,'infinite-cathedral','The outer nave'],[.3,'golden-abyss','Golden organ'],[.58,'obsidian-labyrinth','The dark transept'],[.8,'phase-cathedral','The horizon sanctuary']]},
  'spectral-watershed':{defaultPresetId:'spectral-ocean',structure:'watershed',color:'#4e9093',accent:'#a6d6cc',timeline:[
    [0,'frozen-star','Chromatic source'],[.22,'bioluminescent-ravine','Living terraces'],[.5,'crystal-expanse','Crystal floodplain'],[.76,'spectral-ocean','The spectral coast']]},
  "abyssal-river":{"defaultPresetId":"xenocanyon","structure":"watershed","color":"#506d68","accent":"#a5e8c6","timeline":[[0,"xenocanyon","River source"],[0.26,"bioluminescent-ravine","Living confluence"],[0.58,"nebular-river","Luminous lowland"],[0.84,"spectral-ocean","Open abyss"]]},
  "cellular-scar":{"defaultPresetId":"cellular-heavens","structure":"membranes","color":"#a9b9a0","accent":"#d3e8b8","timeline":[[0,"cellular-heavens","Fractured rim"],[0.28,"fractal-wilderness","Living galleries"],[0.59,"porcelain-storm","Pale spires"],[0.84,"celestial-gardens","Luminous aperture"]]},
  "prism-watershed":{"defaultPresetId":"frozen-star","structure":"crystals","color":"#526e9a","accent":"#a1e2f0","timeline":[[0,"frozen-star","Prismatic rim"],[0.24,"crystal-expanse","Crystal valley"],[0.56,"chromatic-rift","Spectral tributaries"],[0.84,"spectral-ocean","Spectral basin"]]},
  "terminal-cathedral":{"defaultPresetId":"golden-abyss","structure":"cathedral","color":"#817a76","accent":"#dcbf8e","timeline":[[0,"golden-abyss","Outer ruins"],[0.26,"obsidian-labyrinth","Arcades of dusk"],[0.56,"phase-cathedral","Spectral choir"],[0.85,"infinite-cathedral","Terminal light"]]},
  "cloudfall-expanse":{"defaultPresetId":"planetfall","structure":"planetary","color":"#596c82","accent":"#d5c7a6","timeline":[[0,"planetfall","Above the clouds"],[0.22,"ion-veil","Ion horizon"],[0.44,"gas-giant","Cloud sea"],[0.65,"alien-monsoon","Canyon emergence"],[0.86,"xenocanyon","Clear ground"]]},
  'open-valley-descent':{defaultPresetId:'aster-strata',structure:'open-valley',color:'#617b72',accent:'#b7cdd0',timeline:[
    [0,'aster-strata','Aster rim'],[.16,'living-fault','Living fault'],[.33,'celestial-gardens','Ancient gardens'],
    [.50,'prismatic-obsidian','Prismatic banks'],[.68,'golden-abyss','Amber basin'],[.84,'bioluminescent-ravine','Luminous river'],[.94,'spectral-ocean','Far coast']]},
  'amber-switchbacks':{defaultPresetId:'amber-clearreach',structure:'grand-amber',color:'#8d6b49',accent:'#dab981',timeline:[
    [0,'amber-clearreach','Amber rim'],[.21,'aster-strata','Sediment terraces'],[.41,'amber-clearreach','Fossil escarpment'],[.62,'living-fault','Narrow fault'],[.83,'amber-clearreach','Sunlit outlet']]},
  'prismatic-longwater':{defaultPresetId:'crystal-horizon',structure:'grand-crystal',color:'#456a8d',accent:'#a6def0',timeline:[
    [0,'crystal-horizon','Prismatic rim'],[.2,'frozen-star','Cold tributaries'],[.4,'crystal-horizon','Mirror terraces'],[.6,'prismatic-obsidian','Mineral banks'],[.8,'crystal-horizon','Luminous coast']]},
  'celestial-escarpment':{defaultPresetId:'amber-clearreach',structure:'grand-celestial',color:'#77937c',accent:'#d5e4b4',timeline:[
    [0,'amber-clearreach','Cloud rim'],[.2,'porcelain-storm','Hollow valley'],[.4,'celestial-gardens','Living terraces'],[.6,'crystal-horizon','Golden aperture'],[.8,'bioluminescent-ravine','Ancient garden']]}
};

export function buildXenoscapePath(document) {
  const path=[];let distance=0;
  for(const [stageIndex,stage] of document.stages.entries())for(let sample=stageIndex?1:0;sample<=8;sample++) {
    const position=stageFrame(stage,document.theme,document.stageProperties[stageIndex],sample/8).center;
    if(path.length)distance+=Math.hypot(...position.map((value,axis)=>value-path.at(-1).position[axis]));
    path.push({position,distance,stageIndex,t:sample/8});
  }
  return {path,length:distance};
}

/** Conservative horizontal exclusion against the actual triangulated faces.
 * Normalized formation meshes stay inside their descriptor's oriented unit
 * box. Expanding the rotated world AABB by 64 units deliberately rejects
 * possible false positives instead of accepting any projected overlap.
 */
export function grandLandmarkClearance(document){
  const boxes=[];
  document.stages.forEach((stage,index)=>{
    for(const side of [-1,1])for(const triangle of rampTriangles(stageFaceGeometry(stage,document.theme,document.stageProperties[index],side))){
      boxes.push([Math.min(...triangle.map(p=>p[0])),Math.max(...triangle.map(p=>p[0])),Math.min(...triangle.map(p=>p[2])),Math.max(...triangle.map(p=>p[2]))]);
    }
  });
  return ({position,size,yaw=0},margin=64)=>{
    const a=yaw*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const hx=(size[0]*c+size[2]*s)*.5+margin,hz=(size[0]*s+size[2]*c)*.5+margin;
    const x0=position[0]-hx,x1=position[0]+hx,z0=position[2]-hz,z1=position[2]+hz;
    return !boxes.some(b=>x0<=b[1]&&x1>=b[0]&&z0<=b[3]&&z1>=b[2]);
  };
}

/** Actual course-bound extent and recovery plane; no authoring estimate can
 * waive the decorative exclusion. The basin's highest vertex remains below
 * the compiled recovery boundary, so it cannot suggest a viable recovery
 * floor. Perimeter masses instead satisfy horizontal face exclusion.
 */
export const GRAND_LANDSCAPE_TYPES=Object.freeze(['massif','fractured-basin']);
export function grandLandscapeEnvelope(document){
  const compiled=compileScene(document.stages,document.theme,document.objects||[],document),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const object of compiled.objects)for(const triangle of object.triangles||[])for(const p of triangle)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p[a]);hi[a]=Math.max(hi[a],p[a]);}
  return {lo,hi,killY:compiled.killY};
}
function appendGrandLandscape(document,definition,add,color,accent){
  const {lo,hi,killY}=grandLandscapeEnvelope(document),clear=grandLandmarkClearance(document),mid=lo.map((v,i)=>(v+hi[i])*.5),span=hi.map((v,i)=>v-lo[i]);
  const rock=color.map((v,i)=>v*.48+accent[i]*.065),deep=rock.map(v=>v*.48+.007);
  // A single fractured geological field, well below the actual fall plane.
  const depth=4200;
  add('fractured-basin',[mid[0],killY-950-depth*.5,mid[2]],[span[0]+14000,depth,span[2]+14000],{color:deep,stageIndex:document.stages.length-1});
  // A loose perimeter of immense but off-route escarpments, with different
  // crest heights and footprints. Leave the north/south horizon open.
  for(const side of [-1,1])for(let j=0;j<4;j++){
    const f=(j+.5)/4,w=4100+(j%3)*1050,h=5400+(j%3)*1050,z=lo[2]+span[2]*f;
    const position=[side<0?lo[0]-1800-w*.5:hi[0]+1800+w*.5,mid[1]-2600+(side<0?1700:-1200)+(j%2)*1400,z];
    const size=[w,h,span[2]/4+2500],yaw=side<0?0:180;
    if(clear({position,size,yaw},256))add('massif',position,size,{yaw,color:rock.map((v,i)=>v*(.92+.10*(j%3))+.006*i),stageIndex:Math.round(f*(document.stages.length-1))});
  }
  // Broken islands of stratified rock outside the extreme turns. Unlike a
  // giant ring wall, these leave gaps and distant silhouettes.
  for(const side of [-1,1])for(let j=0;j<3;j++){
    const f=(j+.5)/3,w=span[0]/3*.78,h=3900+j*800,zWidth=3800+(j%2)*900;
    const position=[lo[0]+span[0]*f,mid[1]-3300+(2-j)*900,side<0?lo[2]-1900-zWidth*.5:hi[2]+1900+zWidth*.5];
    const size=[w,h,zWidth],yaw=0;
    if(clear({position,size,yaw},256))add('massif',position,size,{color:rock.map(v=>v*(.85+.08*j)),stageIndex:Math.round(f*(document.stages.length-1))});
  }
}

function makeLandmarks(document,definition,path,length) {
  const landmarks=[],color=rgb(definition.color),accent=rgb(definition.accent);
  const grandClearance=definition.structure.startsWith('grand-')?grandLandmarkClearance(document):null;
  const stageProgress=document.stages.map((_,stageIndex)=>(path.find(point=>point.stageIndex===stageIndex&&point.t===.5)?.distance||0)/length);
  const add=(type,position,size,values={})=>{
    let regionIndex=0;
    for(let index=1;index<definition.timeline.length;index++)if(definition.timeline[index][0]<=stageProgress[values.stageIndex||0])regionIndex=index;
    landmarks.push({id:document.id+'-landmark-'+landmarks.length,type,position,size,color:[...color],yaw:0,emission:0,
      colliding:false,presetId:definition.timeline[regionIndex][1],regionId:document.id+'-region-'+regionIndex,...values});
  };
  document.stages.forEach((stage,index)=>{
    const properties=document.stageProperties[index],frame=stageFrame(stage,document.theme,properties,.5),a=frame.crossYaw*Math.PI/180;
    const offset=(side,across,above=0,along=0)=>[frame.center[0]+side*Math.cos(a)*across-Math.sin(a)*along,frame.center[1]+above,frame.center[2]-side*Math.sin(a)*across-Math.cos(a)*along];
    const yaw=frame.crossYaw,extent=frame.width+1900,indexPhase=index%4;
    if(grandClearance){
      // Alternate distinct silhouettes and place them at the actual outside
      // edges. Never add a spanning arch or decoration over a physical face.
      const addClear=(type,side,t,size,above,values={})=>{
        const f=stageFrame(stage,document.theme,properties,t),angle=f.crossYaw*Math.PI/180;
        for(const extra of [245,320,400,500]){
          const across=f.width+extra,position=[f.center[0]+side*Math.cos(angle)*across,f.center[1]+above,f.center[2]-side*Math.sin(angle)*across];
          const candidate={position,size,yaw:f.crossYaw};
          if(grandClearance(candidate)){add(type,position,size,{yaw:f.crossYaw,stageIndex:index,...values});return;}
        }
      };
      if(properties.shape!=='helix'){
        const kind=definition.structure==='grand-amber'?'basalt':definition.structure==='grand-crystal'?'crystal':'spire';
        const other=definition.structure==='grand-amber'?'terrace':definition.structure==='grand-crystal'?'spire':'cell-tower';
        const phase=index%4;
        addClear(kind,-1,.42,[210+phase*35,1650+phase*340,480+phase*100],100+phase*120,{emission:definition.structure==='grand-crystal'?.1:0});
        addClear(other,1,.63,[210,definition.structure==='grand-amber'?500:1450+phase*200,definition.structure==='grand-amber'?1250:500],definition.structure==='grand-amber'?-650:260,{color:[...accent],emission:definition.structure==='grand-crystal'?.08:.015});
        if(index%6===0)addClear('spire',1,.22,[180,2550,270],600,{color:[...accent],emission:.04});
      }else if(index%2===0){
        addClear('basalt',index%4===0?1:-1,.5,[150,1200,170],220,{color:[...accent]});
      }
    } else if(definition.structure==='open-valley') {
      // Lane spacing is only 2200 units; keep formations outside the
      // 650-unit physical face and inside the inter-lane margin. No
      // spanning arch, low ceiling or large repeated cross-lane geometry.
      const reach=frame.width+245;
      if(properties.shape==='helix'){
        add('basalt',offset(index%2?1:-1,reach,-650),[175,950,215],{yaw,stageIndex:index});
      }else{
        add(index%4===0?'spire':'basalt',offset(-1,reach,-580),[200,1250+indexPhase*150,420],{yaw,stageIndex:index});
        add('terrace',offset(1,reach,-1060),[220,260,Math.min(stage[4]*.45,1850)],{yaw,color:[...accent],emission:index%6===0?.06:0,stageIndex:index});
      }
    } else if(definition.structure==='cathedral') {
      for(const side of [-1,1])for(const along of [-650,650])add('basalt',offset(side,extent,700,along),[380,4300,460],{yaw,stageIndex:index});
      add('arch',offset(1,0,1500),[extent*2+600,4700,1100],{yaw,color:[...accent],stageIndex:index});
      if(index%2===0)add('torus',offset(1,0,3900),[1800,1800,1800],{yaw,color:[...accent],emission:.08,stageIndex:index});
    } else if(definition.structure==='membranes') {
      for(const side of [-1,1]) {
        const tower=index%3===1;
        add(tower?'cell-tower':'membrane',offset(side,extent+indexPhase*180,1600),tower?[2100+indexPhase*160,4900+indexPhase*220,2100]:[2600+indexPhase*180,4200+indexPhase*220,1200],{yaw:yaw+side*18,stageIndex:index});
        if(index%2===0)add('terrace',offset(side,extent+1900,3100),[2600,1500,2600],{color:[...accent],stageIndex:index});
      }
    } else if(definition.structure==='crystals') {
      for(const side of [-1,1])for(const along of [-700,700])add(index%3===0?'spire':'crystal',offset(side,extent+indexPhase*250,200+indexPhase*150,along),[950+indexPhase*150,3300+indexPhase*400,950+indexPhase*150],{yaw:yaw+index*13,color:index%2?[...accent]:[...color],emission:index%3===0?.15:0,stageIndex:index});
      if(index%3===0)add('torus',offset(1,0,3200),[3600,3600,1000],{yaw,color:[...accent],emission:.15,stageIndex:index});
    } else if(definition.structure==='planetary') {
      if(index<5)for(const side of [-1,1])add('sphere',offset(side,extent+2500,1400),[1100+indexPhase*600,850+indexPhase*300,1200],{yaw,color:[...accent],stageIndex:index});
      else for(const side of [-1,1]) {
        add(index%2?'basalt':'spire',offset(side,extent+1000,1000),[2200,5500+indexPhase*600,2200],{yaw,stageIndex:index});
        add('terrace',offset(side,extent+1200,-500),[2200,1800,Math.min(stage[4]*.8,3000)],{yaw,color:[...accent],stageIndex:index});
      }
    } else {
      for(const side of [-1,1]) {
        add('terrace',offset(side,extent+400,-1000),[2600,900,Math.min(stage[4]*.8,3000)],{yaw,color:[...accent],emission:.08,stageIndex:index});
        add(index%2?'crystal':'spire',offset(side,extent+1700,650),[2300,4200+indexPhase*450,1800],{yaw,stageIndex:index});
      }
      if(index%4===0)add('sphere',offset(1,0,-2900),[4000,500,3500],{color:[...accent],emission:.12,stageIndex:index});
    }
  });
  if(definition.structure==='open-valley'||definition.structure.startsWith('grand-'))appendGrandLandscape(document,definition,add,color,accent);
  if(landmarks.length>XENOSCAPE_LANDMARK_LIMIT)throw Error('Xenoscape decorative geometry exceeds its bounded catalogue budget');
  return landmarks;
}

function makeSidecar(document) {
  const definition=definitions[document.id],{path,length}=buildXenoscapePath(document);
  return {format:XENOSCAPE_VISUAL_FORMAT,version:1,courseId:document.id,courseHash:hashData(document),defaultPresetId:definition.defaultPresetId,
    seed:44000+xenoscapeExpeditions.indexOf(document),path,length,transitionWidth:.075,
    regions:definition.timeline.map(([at,presetId,name],index)=>({id:document.id+'-region-'+index,at,presetId,name})),
    landmarks:makeLandmarks(document,definition,path,length)};
}
export const XENOSCAPE_COURSE_VISUALS=freeze(Object.fromEntries(xenoscapeExpeditions.map(document=>[document.id,makeSidecar(document)])));
export function getXenoscapeCourseVisuals(courseId,{courseHash}={}) {
  const sidecar=XENOSCAPE_COURSE_VISUALS[courseId];
  return sidecar&&(!courseHash||courseHash===sidecar.courseHash)?structuredClone(sidecar):null;
}

/** Nearest three-dimensional centreline projection. Stage hints restrict the
 * search around actual progress to disambiguate stacked and neighbouring lines.
 * No mutable cursor means respawns, replay scrubs and teleports cannot leave a
 * stale region. The caller may provide routeProgress directly for previews. */
export function xenoscapePathProgress(sidecar,position,{stageIndex}={}) {
  if(!sidecar?.path?.length||!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))return 0;
  let best=Infinity,nearestDistance=0;
  const hinted=Number.isInteger(stageIndex)&&stageIndex>=0;
  for(let index=1;index<sidecar.path.length;index++) {
    const a=sidecar.path[index-1],b=sidecar.path[index];
    if(hinted&&Math.abs(b.stageIndex-stageIndex)>1)continue;
    const delta=b.position.map((value,axis)=>value-a.position[axis]),lengthSquared=delta.reduce((sum,value)=>sum+value*value,0);
    const t=lengthSquared?clamp(delta.reduce((sum,value,axis)=>sum+value*(position[axis]-a.position[axis]),0)/lengthSquared,0,1):0;
    const distance=delta.reduce((sum,value,axis)=>sum+(position[axis]-a.position[axis]-value*t)**2,0);
    if(distance<best){best=distance;nearestDistance=a.distance+(b.distance-a.distance)*t;}
  }
  if(best===Infinity&&hinted)return xenoscapePathProgress(sidecar,position);
  return clamp(nearestDistance/(sidecar.length||1),0,1);
}

/** Numeric profile blending happens in the shared XenoFX layer. This sampler
 * returns stable IDs and a smooth crossfade; distinct field families can still
 * change at the profile layer's documented midpoint. */
export function sampleXenoscapeRegion(sidecar,position,options={}) {
  if(!sidecar?.regions?.length)return {presetId:sidecar?.defaultPresetId||'classic',blend:0,regionName:'Course environment',progress:0};
  const progress=Number.isFinite(options.routeProgress)?clamp(options.routeProgress,0,1):xenoscapePathProgress(sidecar,position,options);
  let current=sidecar.regions[0];
  for(let index=1;index<sidecar.regions.length;index++) {
    const next=sidecar.regions[index],width=Math.min(sidecar.transitionWidth||.075,(next.at-current.at)*.8),start=next.at-width/2,end=next.at+width/2;
    if(progress<start)break;
    if(progress<end)return {presetId:current.presetId,nextPresetId:next.presetId,blend:smooth((progress-start)/width),regionName:progress<next.at?current.name:next.name,regionId:progress<next.at?current.id:next.id,progress};
    current=next;
  }
  return {presetId:current.presetId,blend:0,regionName:current.name,regionId:current.id,progress};
}

export function validateXenoscapeVisuals(sidecar) {
  if(!sidecar||sidecar.format!==XENOSCAPE_VISUAL_FORMAT||sidecar.version!==1)throw Error('Unsupported Xenoscape regional sidecar');
  if(typeof sidecar.courseId!=='string'||!sidecar.courseId.length||sidecar.courseId.length>128||!/^[a-f0-9]{16}$/i.test(sidecar.courseHash||'')||
    !Number.isInteger(sidecar.seed)||sidecar.seed<0||sidecar.seed>4294967295||!Number.isFinite(sidecar.transitionWidth)||sidecar.transitionWidth<0||sidecar.transitionWidth>.5)throw Error('Invalid Xenoscape identity or transition bounds');
  if(!Array.isArray(sidecar.path)||sidecar.path.length<2||sidecar.path.length>8193||!Number.isFinite(sidecar.length)||sidecar.length<=0||sidecar.length>1e8)throw Error('Invalid Xenoscape path');
  let previousDistance=-1;
  for(const point of sidecar.path) {
    if(!Array.isArray(point.position)||point.position.length!==3||!point.position.every(value=>Number.isFinite(value)&&Math.abs(value)<=250000)||
      !Number.isFinite(point.distance)||point.distance<previousDistance||point.distance<0||!Number.isInteger(point.stageIndex)||point.stageIndex<0||point.stageIndex>1023||
      !Number.isFinite(point.t)||point.t<0||point.t>1)throw Error('Invalid Xenoscape path sample');
    previousDistance=point.distance;
  }
  if(sidecar.path[0].distance!==0||Math.abs(sidecar.path.at(-1).distance-sidecar.length)>1e-5)throw Error('Inconsistent Xenoscape path length');
  if(!XENOSCAPE_PRESET_IDS.includes(sidecar.defaultPresetId)||!Array.isArray(sidecar.regions)||!sidecar.regions.length||sidecar.regions.length>32)throw Error('Invalid Xenoscape regions');
  const regionIds=new Set();let previous=-1;
  for(const region of sidecar.regions){if(!Number.isFinite(region.at)||region.at<0||region.at>1||region.at<=previous||!XENOSCAPE_PRESET_IDS.includes(region.presetId)||
    typeof region.name!=='string'||!region.name.length||region.name.length>100||typeof region.id!=='string'||!region.id.length||region.id.length>160||regionIds.has(region.id))throw Error('Invalid Xenoscape region');previous=region.at;regionIds.add(region.id);}
  if(sidecar.regions[0].at!==0)throw Error('Xenoscape timeline must begin at the route start');
  if(!Array.isArray(sidecar.landmarks)||sidecar.landmarks.length>XENOSCAPE_LANDMARK_LIMIT)throw Error('Invalid Xenoscape landmarks');
  const landmarkIds=new Set();
  for(const landmark of sidecar.landmarks) {
    if(!['box','sphere','cone','torus','cylinder',...XENOSCAPE_FORMATION_TYPES].includes(landmark.type)||landmark.colliding!==false)throw Error('Landmarks must be supported visual-only geometry');
    for(const key of ['position','size','color'])if(!Array.isArray(landmark[key])||landmark[key].length!==3||!landmark[key].every(Number.isFinite))throw Error('Invalid landmark '+key);
    if(landmark.position.some(value=>Math.abs(value)>250000)||landmark.size.some(value=>value<1||value>250000)||landmark.color.some(value=>value<0||value>1)||!Number.isFinite(landmark.yaw)||
      !Number.isFinite(landmark.emission)||landmark.emission<0||landmark.emission>4)throw Error('Landmark values exceed presentation bounds');
    if(typeof landmark.id!=='string'||!landmark.id.length||landmark.id.length>160||landmarkIds.has(landmark.id)||!regionIds.has(landmark.regionId)||!XENOSCAPE_PRESET_IDS.includes(landmark.presetId))throw Error('Invalid landmark association');
    landmarkIds.add(landmark.id);
  }
  return sidecar;
}
