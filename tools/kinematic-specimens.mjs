// Explicit initialized research scenes, separate from input-only course witnesses.
import {rampTriangles} from '../scene-objects.mjs';
import {sampleMotion,transformPoint} from '../simulation.mjs';
import {rotateY} from '../collision.mjs';
export const KINEMATIC_SPECIMENS=Object.freeze(['translating-carrier','rotating-carrier','rotating-thin-bar','rotating-ramp','oscillating-ramp','bar-before-portal','moving-portal','motion-budget-edge']);
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const motion=(phase,extra={})=>({type:'rotate',axis:[0,0,0],amplitude:0,period:1.2,phase,rotation:360,...extra});
const add=(a,b)=>a.map((v,i)=>v+b[i]);
export function kinematicSpecimen(id,{phase,speed,hz}) {
  if(!KINEMATIC_SPECIMENS.includes(id)||!Number.isFinite(phase)||phase<0||phase>=1||![0,650,1800,3500].includes(speed)||![66,100].includes(hz))throw Error('Invalid bounded kinematic specimen');
  let objects=[],spawn=[200,100,600],velocity=[0,0,-speed],gravity=0,jumpTick=null;
  if(id==='translating-carrier'||id==='rotating-carrier') {
    const moving=motion(phase,id==='translating-carrier'?{type:'oscillate',axis:[1,0,0],amplitude:120,period:2,rotation:0}:{period:2});
    const carrier=box('floor','carrier',[0,-20,0],[1400,40,1400],{surface:'ice',motion:moving}),pose=sampleMotion(carrier,0);
    spawn=transformPoint([150,16.001,0],pose);
    const radius=spawn.map((v,i)=>v-pose.pivot[i]-pose.offset[i]),bodyVelocity=add(pose.velocity,[pose.angularVelocity*radius[2],0,-pose.angularVelocity*radius[0]]);
    velocity=add(bodyVelocity,rotateY([0,0,-speed],pose.yaw));objects=[carrier];gravity=800;jumpTick=Math.max(1,Math.round(hz*.3));
  } else if(id==='rotating-ramp'||id==='oscillating-ramp') {
    const geometry={x:0,y:500,z:0,yaw:0,w:600,d:1200,slope:1.25,bend:0,bank:0},moving=motion(phase,id==='oscillating-ramp'?{type:'oscillate',axis:[0,1,0],amplitude:80,period:1.5,rotation:35}:{});
    objects=[{kind:'ramp',id:'moving-ramp',pivot:[0,500,0],surface:'surf',triangles:rampTriangles(geometry),motion:moving}];spawn=[-180,330,100];velocity=[0,-150,-speed];gravity=800;
  } else if(id==='moving-portal') {
    spawn=[0,100,300];objects=[box('booster','approach-boost',[0,100,-20],[1000,400,180],{strength:900,direction:[0,0,-1]}),box('teleport','moving-portal',[0,100,-50],[1000,400,4],{dest:[3000,100,-2000],arrival:90,velocityPolicy:'rotate',checkpoint:false,motion:motion(phase,{type:'oscillate',axis:[1,0,0],amplitude:100,period:1.2,rotation:90})})];
  } else {
    objects=[box('wall','thin-bar',[0,100,0],[1400,180,6],{motion:motion(phase,id==='motion-budget-edge'?{type:'oscillate',period:.5,rotation:90}:{})})];
    if(id==='bar-before-portal')objects.push(box('booster','source-boost',[0,100,10],[2000,400,220],{strength:900,direction:[0,0,-1]}),box('teleport','portal',[0,100,-60],[2000,400,2],{dest:[3000,100,-2000],arrival:90,velocityPolicy:'rotate',checkpoint:false}));
  }
  return {id,phase,speed,hz,seconds:1,scene:{objects,spawn,yaw:0,launch:0,killY:-10000,mode:'lab'},initial:{position:spawn,velocity,yaw:Math.atan2(-velocity[0],-velocity[2]),pitch:0},options:{hz,gravity,launch:0,trace:true},jumpTick,input:tick=>({jump:tick===jumpTick}),initialComponentLimitExceeded:velocity.some(v=>Math.abs(v)>3500)};
}
