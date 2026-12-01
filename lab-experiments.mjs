import {createSimulation, PHYSICS_VERSION} from './simulation.mjs';
import {rampTriangles} from './scene-objects.mjs';

export const experimentDefinitions = [
  {id:'entry',name:'Ramp entry',description:'Finite gameplay triangles. Enter the face from a short fall and inspect the preserved tangent.'},
  {id:'seam',name:'Coplanar seam',description:'Two separate ramp objects share an exact edge. Contact should transfer without a seam impulse.'},
  {id:'curve',name:'Curved ribbon',description:'The same segmented ribbon geometry used by the Course Workshop. Normals change from segment to segment.'},
  {id:'bank',name:'Banked ribbon',description:'A changing cross-ramp bank alters the contact normal. Tangential speed is measured without a visual camera model.'},
  {id:'boost',name:'Booster occupancy',description:'Directional acceleration integrates the swept time spent inside the actual booster volume.'},
  {id:'teleport',name:'Teleport velocity',description:'A swept portal rotates, preserves or aligns velocity according to the explicit arrival policy.'},
  {id:'jump',name:'Ground → jump',description:'Actual ground friction and the 270 u/s jump impulse; the scripted jump occurs on tick 12.'},
  {id:'moving',name:'Moving platform',description:'Analytic vertical motion is sampled by the same simulation and renderer contract. Jump inherits platform velocity.'},
  {id:'rotor',name:'Rotating obstacle',description:'A bounded authored rotor uses angular substeps and relative velocity. Contact-budget failures remain visible.'},
  {id:'gravity',name:'Low-gravity chamber · LAB',description:'A tick-sampled gravity volume is enabled only for LAB courses; the baseline gravity is unchanged outside it.'}
];
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
export function createLabExperiment(id='entry',parameters={}) {
  const hz=parameters.hz||66,speed=parameters.initial??650,slope=Math.tan((parameters.slope??55)*Math.PI/180),bend=parameters.bend??280,bank=parameters.bank??130;
  const geometry={x:0,y:600,z:0,yaw:0,w:600,d:3500,slope,bend:0,bank:0};
  const ramp=(id,changes={})=>{const g={...geometry,...changes};return {kind:'ramp',id,pivot:[g.x,g.y,g.z],triangles:rampTriangles(g),surface:'surf'};};
  let objects=[ramp('entry')],spawn=[-120,600-120*slope+48,-40],velocity=[0,0,-speed],mode='standard';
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
    objects=[box('floor','platform',[0,-40,-600],[1800,80,1800],{...(motion?{motion}:{}),surface:parameters.surface||'surf'})];spawn=[0,16.01,0];velocity=id==='moving'?[0,0,0]:[0,0,-speed];script=tick=>({jump:tick===12,yaw:0});
  }
  if(id==='rotor') {
    objects.push(box('wall','rotor',[-180,600-180*slope+90,-900],[900,100,50],{motion:{type:'rotate',axis:[0,1,0],amplitude:0,period:8,phase:0,rotation:360}}));
  }
  if(id==='gravity') {mode='lab';objects.push(box('gravity','chamber',[0,200,-900],[1800,1400,1400],{gravityScale:.25}));}
  const scene={objects,spawn,yaw:0,mode,killY:-3500,launch:speed};
  const sim=createSimulation(scene,{hz,gravity:800,launch:speed});sim.setState({velocity});
  return {sim,scene,script,definition:experimentDefinitions.find(d=>d.id===id)||experimentDefinitions[0],physicsVersion:PHYSICS_VERSION};
}

/** Identical scripted policy at both supported rates, not an equivalence claim. */
export function compareTickRates(id,parameters={},seconds=5) {
  return [66,100].map(hz=>{
    const {sim,script}=createLabExperiment(id,{...parameters,hz});let contacts=0,candidates=0,peak=0;
    for(let tick=0;tick<Math.round(hz*seconds)&&!sim.state.done;tick++) {sim.step(script(tick+1,sim.state));contacts+=sim.state.metrics.contacts;candidates+=sim.state.metrics.candidates;peak=Math.max(peak,Math.hypot(sim.state.velocity[0],sim.state.velocity[2]));}
    return {hz,seconds:sim.state.time,position:[...sim.state.position],velocity:[...sim.state.velocity],horizontalSpeed:Math.hypot(sim.state.velocity[0],sim.state.velocity[2]),peak,contacts,candidates,falls:sim.state.falls,invalid:sim.state.invalid};
  });
}
