import {createSimulation, sampleMotion, PHYSICS_VERSION} from './simulation.mjs';
import {rampPoint,rampTriangles} from './scene-objects.mjs';
import {stageFaceGeometry,alignStageToExit} from './scene-compiler.mjs';
import {rotateY} from './collision.mjs';

export const experimentDefinitions = [
  {id:'entry',name:'Ramp entry',description:'Finite gameplay triangles. Enter the face from a short fall and inspect the preserved tangent.'},
  {id:'seam',name:'Coplanar seam',description:'Two separate ramp objects share an exact edge. Contact should transfer without a seam impulse.'},
  {id:'curve',name:'Curved ribbon',description:'The same segmented ribbon geometry used by the Course Workshop. Normals change from segment to segment.'},
  {id:'bank',name:'Banked ribbon',description:'A changing cross-ramp bank alters the contact normal. Tangential speed is measured without a visual camera model.'},
  {id:'boost',name:'Booster occupancy',description:'Directional acceleration integrates the swept time spent inside the actual booster volume.'},
  {id:'teleport',name:'Teleport velocity',description:'A swept portal rotates, preserves or aligns velocity according to the explicit arrival policy.'},
  {id:'jump',name:'Ground → jump',description:'Actual ground friction and the 270 u/s jump impulse. The scripted jump targets 0.18 seconds, rounded to the nearest simulation tick.'},
  {id:'moving',name:'Moving platform',description:'Analytic vertical motion is sampled by the same simulation and renderer contract. Jump inherits platform velocity.'},
  {id:'carrier',name:'Carrier control & release',description:'A horizontal carrier moves faster than grounded walk speed. The script walks relative to it and jumps at 0.75 seconds; acquired world momentum remains after departure.'},
  {id:'turntable',name:'Rotating carrier release',description:'A broad rotating platform supplies local tangential velocity. Jump at 0.75 seconds, then inspect the free airborne line without a second inherited impulse.'},
  {id:'bounce',name:'Bounce release',description:'A bounded bounce launches the player. A held jump input cannot replace the upward bounce or apply grounded friction while separating.'},
  {id:'transition',name:'Tapered bank transfer',description:'Two Workshop primitives meet with matched endpoint width, slope, bank and grade. Inspect their actual triangulated seam and changing contact normals.'},
  {id:'edge',name:'Finite edge release',description:'A short finite surf face ends in open air. No invisible edge adhesion is added after the support point leaves the surface.'},
  {id:'checkpoint',name:'Checkpoint before hazard',description:'A thin checkpoint and a later void are crossed in one fast tick. Recovery uses the checkpoint crossing, never the later hazard endpoint. This deliberately hostile fixture can still require a restart.'},
  {id:'portal-boost',name:'Portal inside a booster',description:'A long booster overlaps a portal. Only occupancy before the source-path transition can accelerate the arrival state.'},
  {id:'rotor',name:'Rotating obstacle',description:'A bounded authored rotor uses angular substeps and relative velocity. Contact-budget failures remain visible.'},
  {id:'gravity',name:'Low-gravity chamber · LAB',description:'A tick-sampled gravity volume is enabled only for LAB courses; the baseline gravity is unchanged outside it.'}
];
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
function exitSection(left,right=null) {
  const center=rampPoint(left,0,1),before=rampPoint(left,0,.999),dx=center[0]-before[0],dz=center[2]-before[2],length=Math.hypot(dx,dz);
  return {center,forward:[dx/length,0,dz/length],left:rampPoint(left,1,1),right:right?rampPoint(right,1,1):null};
}
export function createLabExperiment(id='entry',parameters={}) {
  const hz=parameters.hz||66,speed=parameters.initial??650,slope=Math.tan((parameters.slope??55)*Math.PI/180),bend=parameters.bend??280,bank=parameters.bank??130;
  const geometry={x:0,y:600,z:0,yaw:0,w:600,d:3500,slope,bend:0,bank:0};
  const ramp=(id,changes={})=>{const g={...geometry,...changes};return {kind:'ramp',id,pivot:[g.x,g.y,g.z],triangles:rampTriangles(g),surface:'surf'};};
  let objects=[ramp('entry')],spawn=[-120,600-120*slope+48,-40],velocity=[0,0,-speed],mode='standard',exit=id==='entry'?exitSection(geometry):null;
  let script=(tick,state)=>({strafe:1,yaw:0,pitch:0});
  if(id==='seam')objects=[ramp('seam-a',{d:1400}),ramp('seam-b',{z:-1400,d:2100})];
  if(id==='curve'||id==='bank') {
    objects=[ramp(id,{kind:'ribbon',shape:'ribbon',bend:id==='curve'?bend:100,bank:id==='bank'?bank:0})];
    script=(tick,state)=>({strafe:1,yaw:-Math.atan((id==='curve'?bend:100)*Math.PI/3500*Math.cos(Math.PI*Math.min(1,Math.max(0,-state.position[2]/3500))))});
  }
  if(id==='boost')objects.push(box('booster','booster',[-120,600-120*slope,-700],[450,500,180],{strength:parameters.strength??900}));
  if(id==='teleport')objects.push(box('teleport','portal',[-120,600-120*slope,-700],[600,600,80],{dest:[2200,700,-1500],arrival:90,velocityPolicy:parameters.teleportPolicy||'rotate'}));
  if(id==='jump'||id==='moving') {
    const motion=id==='moving'?{type:'oscillate',axis:[0,1,0],amplitude:80,period:4,phase:0,rotation:0}:undefined;
    objects=[box('floor','platform',[0,-40,-600],[1800,80,1800],{...(motion?{motion}:{}),surface:parameters.surface||'surf'})];spawn=[0,16.01,0];velocity=id==='moving'?[0,0,0]:[0,0,-speed];script=tick=>({jump:tick===Math.max(1,Math.round(hz*.18)),yaw:0});
  }
  if(id==='carrier'||id==='turntable') {
    const motion=id==='carrier'?{type:'oscillate',axis:[1,0,0],amplitude:300,period:6,phase:0,rotation:0}:{type:'rotate',axis:[0,0,0],amplitude:0,period:6,phase:0,rotation:360};
    const platform=box('floor','carrier',[0,-40,0],[1800,80,1800],{motion,surface:parameters.surface||'surf'}),pose=sampleMotion(platform,0);objects=[platform];spawn=[200,16.01,0];velocity=[pose.velocity[0],0,-pose.angularVelocity*200];script=tick=>({strafe:id==='carrier'&&tick/hz<.75?1:0,jump:tick===Math.max(1,Math.round(hz*.75)),yaw:0});
  }
  if(id==='bounce') {objects=[box('floor','bounce-pad',[0,-40,0],[2200,80,2200],{surface:'bounce'})];spawn=[0,80,0];velocity=[speed,-1000,0];script=()=>({jump:true,yaw:0});}
  if(id==='edge'){objects=[ramp('finite-face',{d:650})];exit=exitSection({...geometry,d:650});}
  if(id==='transition') {
    const a=[0,1000,0,0,1700,650,slope,[1]],ap={shape:'ribbon',bend:0,bank:0,drop:180,endWidth:400,endSlope:1.6,bankStart:0,bankEnd:bank,entryGrade:.1,exitGrade:.2,transitionEase:'smooth'};
    const joined=alignStageToExit(a,ap,[0,0,0,0,1900,400,1.6,[]],{shape:'ribbon',bend:0,bank:0,drop:350,endWidth:700,endSlope:1.3,bankEnd:-bank*.6,exitGrade:.12,transitionEase:'smooth'},0),b=joined.stage,bp=joined.properties;
    objects=[[a,ap],[b,bp]].flatMap(([s,props],i)=>[1,-1].map(side=>({kind:'ramp',id:'transition-'+i+'-'+side,pivot:s.slice(0,3),triangles:rampTriangles(stageFaceGeometry(s,0,props,side)),surface:'surf'})));
    exit=exitSection(stageFaceGeometry(b,0,bp,1),stageFaceGeometry(b,0,bp,-1));
    spawn=rampPoint(stageFaceGeometry(a,0,ap),.2,40/a[4]);spawn[1]+=40;script=(tick,state)=>({strafe:1,yaw:state.contact==='SURF'?Math.atan2(state.normal[2],-state.normal[0]):state.yaw});
  }
  if(id==='checkpoint') {objects=[box('checkpoint','safe-crossing',[0,100,-10],[100,100,2]),box('void','later-hazard',[0,100,-50],[100,100,40])];spawn=[0,100,0];velocity=[0,0,-speed];script=()=>({yaw:0});}
  if(id==='portal-boost') {objects=[box('booster','overlap-boost',[0,100,-10],[100,100,200],{strength:900,direction:[1,0,0]}),box('teleport','overlap-portal',[0,100,-20],[100,100,2],{dest:[500,100,0],arrival:90,velocityPolicy:parameters.teleportPolicy||'preserve'}),box('floor','arrival-floor',[500,-40,-300],[1400,80,1400])];spawn=[0,100,0];velocity=[0,0,-speed];script=()=>({yaw:0});}
  if(id==='rotor') {
    objects.push(box('wall','rotor',[-180,600-180*slope+90,-900],[900,100,50],{motion:{type:'rotate',axis:[0,1,0],amplitude:0,period:8,phase:0,rotation:360}}));
  }
  if(id==='gravity') {mode='lab';objects.push(box('gravity','chamber',[0,200,-900],[1800,1400,1400],{gravityScale:.25}));}
  const scene={objects,spawn,yaw:0,mode,killY:-3500,launch:speed};
  const entryYaw=exit?(parameters.entryYaw??0):0;
  // Do not perform even a zero-angle transform for existing fixtures. Their
  // exact baseline state and scripted input sequence remain unchanged.
  if(entryYaw!==0)velocity=rotateY(velocity,entryYaw*Math.PI/180);
  const sim=createSimulation(scene,{hz,gravity:800,launch:speed,trace:parameters.trace===true});sim.setState({velocity});
  if(entryYaw!==0)sim.setState({yaw:entryYaw*Math.PI/180});
  return {sim,scene,script,exit,definition:experimentDefinitions.find(d=>d.id===id)||experimentDefinitions[0],physicsVersion:PHYSICS_VERSION};
}

/** Identical scripted policy at both supported rates, not an equivalence claim. */
export function compareTickRates(id,parameters={},seconds=5) {
  return [66,100].map(hz=>{
    const {sim,script}=createLabExperiment(id,{...parameters,hz});let contacts=0,candidates=0,peak=0;
    for(let tick=0;tick<Math.round(hz*seconds)&&!sim.state.done;tick++) {sim.step(script(tick+1,sim.state));contacts+=sim.state.metrics.contacts;candidates+=sim.state.metrics.candidates;peak=Math.max(peak,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));}
    return {hz,seconds:sim.state.time,position:[...sim.state.position],velocity:[...sim.state.velocity],horizontalSpeed:Math.hypot(sim.state.velocity[0],sim.state.velocity[2]),peak,contacts,candidates,falls:sim.state.falls,invalid:sim.state.invalid};
  });
}
