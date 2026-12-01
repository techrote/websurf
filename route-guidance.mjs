// Bounded geometric guidance for recorded examples and qualification witnesses.
// It outputs ordinary strafe/view inputs; simulation owns position and velocity.
import {rampPoint} from './scene-objects.mjs';
import {stageFaceGeometry} from './scene-compiler.mjs';
export function createRoutePursuit(document,route,{lookahead=300,lookaheadTime=0,faceFraction=.25,side=1,samples=64}={}) {
  if(!Array.isArray(route)||route[0]!==0||route.length>64||route.some((stage,i)=>!Number.isInteger(stage)||!document.stages[stage]||(i&&!document.stages[route[i-1]][7].includes(stage))))throw Error('Pursuit needs a bounded authored stage route');
  if(!Number.isFinite(lookahead)||lookahead<50||lookahead>1500||!Number.isFinite(lookaheadTime)||lookaheadTime<0||lookaheadTime>1.5||!Number.isFinite(faceFraction)||faceFraction<.05||faceFraction>.75||![1,-1].includes(side)||!Number.isInteger(samples)||samples<16||samples>128)throw Error('Invalid pursuit specimen parameters');
  const points=[];let distance=0,progress=0;
  for(const [order,stage] of route.entries())for(let i=order?1:0;i<=samples;i++) {
    const position=rampPoint(stageFaceGeometry(document.stages[stage],document.theme,document.stageProperties?.[stage],side),faceFraction,i/samples);position[1]+=16;
    if(points.length)distance+=Math.hypot(position[0]-points.at(-1).position[0],position[2]-points.at(-1).position[2]);points.push({position,distance,stage});
  }
  return {
    input(state) {
      const position=state.position,velocity=state.velocity;let best=Infinity,nearest=progress;
      // Local monotonic search keeps a later underpass from stealing progress just
      // because it occupies the same X/Z. Height participates in the distance.
      for(let i=Math.max(0,progress-3);i<Math.min(points.length,progress+20);i++) {const point=points[i].position,distance=(position[0]-point[0])**2+(position[2]-point[2])**2+.25*(position[1]-point[1])**2;if(distance<best){best=distance;nearest=i;}}
      progress=Math.max(progress,nearest);const speed=Math.hypot(velocity[0],velocity[2]),lead=Math.min(1500,lookahead+lookaheadTime*speed);let target=progress;
      while(target<points.length-1&&points[target].distance<points[progress].distance+lead)target++;
      const goal=points[target].position;if(speed<1)return {forward:1,yaw:Math.atan2(position[0]-goal[0],position[2]-goal[2])};
      const perpendicular=[-velocity[2]/speed,velocity[0]/speed],sign=Math.sign((goal[0]-position[0])*perpendicular[0]+(goal[2]-position[2])*perpendicular[1]);
      // Keep the view aligned with horizontal momentum and alternate ordinary A/D
      // wishes. This avoids a 180-degree camera flip when steering changes side.
      return {strafe:sign,yaw:Math.atan2(-velocity[0],-velocity[2])};
    },
    get progress(){return progress;},
    get stage(){return points[progress].stage;},
    settings:Object.freeze({lookahead,lookaheadTime,faceFraction,side,samples})
  };
}

/** Curated policies describe one demonstrated line, never optimal human input. */
export function courseGuidanceOptions(document, route) {
  if(document.id==='spiral-atrium')return Object.freeze({lookahead:800});
  if(document.id==='braid-junction')return Object.freeze(route?.[1]===2?{lookahead:600,faceFraction:.5,side:-1}:{lookahead:800,faceFraction:.1,side:1});
  if(document.id==='springwell')return Object.freeze({lookahead:600});
  if(document.id==='meridian')return Object.freeze({lookahead:600,faceFraction:.1});
  if(document.id==='spillway')return Object.freeze({lookahead:600,faceFraction:.4,side:1});
  if(document.id==='river-terraces-flow'||document.id==='cathedral-flow')return Object.freeze({lookahead:500,faceFraction:.25,side:1});
  if(document.id==='needle-flow')return Object.freeze({lookahead:350,faceFraction:.25,side:1});
  return Object.freeze({lookahead:300});
}
