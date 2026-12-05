// Research-only, ordinary input controller. It observes simulation state and
// emits forward/strafe/yaw. It never writes velocity, position, contact or time.
import {stageFaceGeometry} from '../scene-compiler.mjs';
import {rampPoint} from '../scene-objects.mjs';
import {CLASSIC_MOVEMENT} from '../movement-profile.mjs';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const radians=Math.PI/180;
export function createOpenValleyGuide(document,{straightSpeed=1850,turnSpeed=1200,lookahead=380,side=1,faceFraction=.12,anticipation=2,method='predict'}={}){
 if(![straightSpeed,turnSpeed,lookahead,faceFraction,anticipation].every(Number.isFinite)||straightSpeed<900||straightSpeed>2400||
 turnSpeed<650||turnSpeed>1900||lookahead<120||lookahead>900||![1,-1].includes(side)||faceFraction<.05||faceFraction>.4||
 anticipation<.5||anticipation>4||!['predict','pulse'].includes(method))throw Error('Invalid open valley guide');
 const points=[],stageStart=[],stageEnd=[];let distance=0;
 for(let stage=0;stage<document.stages.length;stage++){
  stageStart[stage]=distance;
  const geometry=stageFaceGeometry(document.stages[stage],document.theme,document.stageProperties[stage],side);
  const samples=geometry.shape==='helix'?96:64;
  for(let i=stage?1:0;i<=samples;i++){
   const p=rampPoint(geometry,faceFraction,i/samples);p[1]+=16;
   if(points.length){const a=points.at(-1).p;distance+=Math.hypot(p[0]-a[0],p[2]-a[2]);}
   points.push({p,distance,stage});
  }
  stageEnd[stage]=distance;
 }
 let cursor=0,progress=0;
 const params=Object.freeze({straightSpeed,turnSpeed,lookahead,side,faceFraction,anticipation,method});
 const angles=[0,35,65,80,86,89,90,91,94,98,103,110,120,135,150,165,180].flatMap(x=>x===0||x===180?[x*radians]:[x*radians,-x*radians]);
 return {
  settings:params,
  get stage(){return points[cursor].stage;},
  get progress(){return progress;},
  input(s){
   const [x,y,z]=s.position,[vx,vy,vz]=s.velocity,dt=s.dt||1/s.hz,speed=Math.hypot(vx,vz);
   let nearest=cursor,best=Infinity;
   for(let i=Math.max(0,cursor-7);i<Math.min(points.length,cursor+36);i++){
    const p=points[i].p,d=(p[0]-x)**2+(p[2]-z)**2+.25*(p[1]-y)**2;
    if(d<best){best=d;nearest=i;}
   }
   cursor=Math.max(cursor,nearest);progress=points[cursor].distance;
   const stage=points[cursor].stage,curve=document.stageProperties[stage].shape==='helix';
   let targetSpeed=curve?turnSpeed:straightSpeed;
   if(!curve){
    let next=stage+1;while(next<document.stages.length&&document.stageProperties[next].shape!=='helix')next++;
    if(next<document.stages.length){
     const gap=Math.max(0,stageStart[next]-progress);
     targetSpeed=Math.min(targetSpeed,Math.sqrt(turnSpeed**2+2*anticipation*500*gap));
    }
   }
   const lead=Math.min(lookahead,curve?turnSpeed*.28:Math.max(180,speed*.38));let index=cursor;
   while(index<points.length-1&&points[index].distance<progress+lead)index++;
   const goal=points[index].p,dx=goal[0]-x,dz=goal[2]-z,len=Math.hypot(dx,dz)||1;
   const tx=dx/len*targetSpeed,tz=dz/len*targetSpeed;
   const yaw=speed>1?Math.atan2(-vx,-vz):Math.atan2(-dx,-dz);
   const hx=-Math.sin(yaw),hz=-Math.cos(yaw),px=Math.cos(yaw),pz=-Math.sin(yaw);
   const sign=Math.sign(dx*px+dz*pz);
   if(method==='pulse'){
    if(speed>targetSpeed*1.12)return {forward:-1,yaw};
    if(speed<targetSpeed*.72&&speed<400)return {forward:1,yaw:Math.atan2(-dx,-dz)};
    if(speed>targetSpeed&&Math.abs(dx*px+dz*pz)<len*.12)return {yaw};
    return {strafe:sign||1,yaw};
   }
   // Rank a bounded set of ordinary wishes by one-step velocity prediction.
   // The prediction uses the accepted projected wish cap and current support
   // normal only; it is not a simulation transition or a collision oracle.
   const grounded=s.contact==='GROUND',cap=grounded?250:CLASSIC_MOVEMENT.airSpeedCap,budget=(grounded?CLASSIC_MOVEMENT.groundAcceleration:CLASSIC_MOVEMENT.airAcceleration)*250*dt;
   const friction=grounded?Math.max(0,speed-Math.max(speed,100)*4*dt)/Math.max(1,speed):1;
   const base=[vx*friction,vy,vz*friction],support=s.contact==='SURF'||grounded?s.normal:null;
   let choice={yaw},score=Infinity;
   const desiredAngle=Math.atan2((tx-base[0])*px+(tz-base[2])*pz,(tx-base[0])*hx+(tz-base[2])*hz);
   function evaluate(f,a){
    const wx=hx*f+px*a,wz=hz*f+pz*a,addition=f===0&&a===0?0:Math.max(0,Math.min(cap-(base[0]*wx+base[2]*wz),budget));
    let v=[base[0]+addition*wx,base[1]-400*dt,base[2]+addition*wz];
    if(support){const into=Math.min(0,dot(v,support));v=v.map((value,i)=>value-into*support[i]);}
    const cost=(v[0]-tx)**2+(v[2]-tz)**2;
    if(cost<score){score=cost;choice={forward:f,strafe:a,yaw};}
   }
   evaluate(0,0);evaluate(Math.cos(desiredAngle),Math.sin(desiredAngle));
   for(const angle of angles)evaluate(Math.cos(angle),Math.sin(angle));
   return choice;
  }
 };
}
