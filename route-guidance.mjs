// Bounded geometric guidance for recorded examples and qualification witnesses.
// It outputs ordinary strafe/view inputs; simulation owns position and velocity.
import {rampPoint} from './scene-objects.mjs';
import {stageFaceGeometry} from './scene-compiler.mjs';
import {createOpenValleyGuide} from './open-valley-guide.mjs';
import {GRAND_PORTFOLIO_GUIDES} from './xenoscape-grand-portfolio.mjs';
export const isGrandRoute=id=>id==='open-valley-descent'||Object.hasOwn(GRAND_PORTFOLIO_GUIDES,id);
export function createRoutePursuit(document,route,options={}) {
  const {lookahead=300,lookaheadTime=0,faceFraction=.25,side=1,samples=64,stageSides={},stageFractions={}}=options;
  if(!Array.isArray(route)||route[0]!==0||route.length>64||route.some((stage,i)=>!Number.isInteger(stage)||!document.stages[stage]||(i&&!document.stages[route[i-1]][7].includes(stage))))throw Error('Pursuit needs a bounded authored stage route');
  if(isGrandRoute(document.id)&&route.length===document.stages.length&&route.every((stage,index)=>stage===index)){
    return createOpenValleyGuide(document,options);
  }
  if(!Number.isFinite(lookahead)||lookahead<50||lookahead>1500||!Number.isFinite(lookaheadTime)||lookaheadTime<0||lookaheadTime>1.5||!Number.isFinite(faceFraction)||faceFraction<.05||faceFraction>.75||![1,-1].includes(side)||!Number.isInteger(samples)||samples<16||samples>128)throw Error('Invalid pursuit specimen parameters');
  for(const [key,value] of Object.entries(stageSides))if(!route.includes(Number(key))||![1,-1].includes(value))throw Error('Invalid stage-side guidance');
  for(const [key,value] of Object.entries(stageFractions))if(!route.includes(Number(key))||!Number.isFinite(value)||value<.05||value>.75)throw Error('Invalid stage-face guidance');
  const points=[];let distance=0,progress=0;
  for(const [order,stage] of route.entries())for(let i=order?1:0;i<=samples;i++) {
    const position=rampPoint(stageFaceGeometry(document.stages[stage],document.theme,document.stageProperties?.[stage],stageSides[stage]??side),stageFractions[stage]??faceFraction,i/samples);position[1]+=16;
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
    settings:Object.freeze({lookahead,lookaheadTime,faceFraction,side,samples,...(Object.keys(stageSides).length?{stageSides:Object.freeze({...stageSides})}:{}),...(Object.keys(stageFractions).length?{stageFractions:Object.freeze({...stageFractions})}:{})})
  };
}

/** Curated policies describe one demonstrated line, never optimal human input. */
export function courseGuidanceOptions(document, route) {
  if(Object.hasOwn(GRAND_PORTFOLIO_GUIDES,document.id))return GRAND_PORTFOLIO_GUIDES[document.id];
  if(document.id==='open-valley-descent')return Object.freeze({straightSpeed:1750,turnSpeed:1100,lookahead:350,side:1,faceFraction:.12});
  if(document.id==='spiral-atrium')return Object.freeze({lookahead:800});
  if(document.id==='braid-junction')return Object.freeze(route?.[1]===2?{lookahead:600,faceFraction:.5,side:-1}:{lookahead:800,faceFraction:.1,side:1});
  if(document.id==='springwell')return Object.freeze({lookahead:600});
  if(document.id==='meridian')return Object.freeze({lookahead:600,faceFraction:.1});
  if(document.id==='spillway')return Object.freeze({lookahead:600,faceFraction:.4,side:1});
  if(document.id==='river-terraces-flow'||document.id==='cathedral-flow')return Object.freeze({lookahead:500,faceFraction:.25,side:1});
  if(document.id==='needle-flow')return Object.freeze({lookahead:350,faceFraction:.25,side:1});
  if(document.id==='switchyard-flow') {
    if(route?.[1]===1&&route?.[3]===5)return Object.freeze({lookahead:300,faceFraction:.25,side:1,stageSides:{3:-1,5:-1,6:-1},stageFractions:{3:.08}});
    if(route?.[1]===2&&route?.[3]===4)return Object.freeze({lookahead:700,faceFraction:.4,side:-1,stageSides:{3:1,4:1,6:1},stageFractions:{3:.35}});
    return Object.freeze(route?.[1]===2?{lookahead:300,faceFraction:.25,side:-1}:{lookahead:300,faceFraction:.55,side:1});
  }
  if(document.id==='tenfold-junction-flow')return Object.freeze(route?.[1]===2?{lookahead:300,faceFraction:.5,side:-1}:{lookahead:600,faceFraction:.1,side:1});
  if(document.id==='foundry-ii-flow')return Object.freeze({lookahead:900,faceFraction:.55,side:1});
  if(document.id==='redstone-gorge'||document.id==='verdant-watershed')return Object.freeze({lookahead:500,faceFraction:.15,side:1});
  if(document.id==='long-rift')return Object.freeze({lookahead:1500,faceFraction:.1,side:1});
  // Exact ordinary-input route study (PR #10 run 47475934710) qualified
  // both rates at this narrower face fraction for the two sensitive routes.
  if(['prism-watershed','cloudfall-expanse'].includes(document.id))return Object.freeze({lookahead:1500,faceFraction:.08,side:1});
  if(['cellular-descent','planetfall','infinite-cathedral','abyssal-river','cellular-scar','terminal-cathedral'].includes(document.id))return Object.freeze({lookahead:1500,faceFraction:.1,side:1});
  if(['nebular-gorge','spectral-watershed'].includes(document.id))return Object.freeze({lookahead:900,faceFraction:.15,side:1});
  return Object.freeze({lookahead:300});
}

/** Bounded alternate ordinary-input guides for sensitive layouts. Successful
 * examples still require every contact/split and exact replay verification. */
export function courseGuidanceCandidates(document,route) {
  const primary=courseGuidanceOptions(document,route),alternates=[];
  if(document.id==='switchyard-flow'){
    if(route?.[1]===1&&route?.[3]===5)alternates.push({...primary,lookahead:700,faceFraction:.4},{...primary,lookahead:500,faceFraction:.4},{...primary,lookahead:500,faceFraction:.55});
    else if(route?.[1]===2&&route?.[3]===4)alternates.push({...primary,lookahead:500},{...primary,faceFraction:.55},{...primary,stageFractions:{3:.2}});
    else if(route?.[1]===1)alternates.push({...primary,faceFraction:.4},{...primary,lookahead:1100,faceFraction:.1},{...primary,faceFraction:.25});
    else alternates.push({...primary,lookahead:500},{...primary,lookahead:700},{...primary,faceFraction:.35});
  }
  if(document.id==='redstone-gorge'||document.id==='verdant-watershed')alternates.push({...primary,faceFraction:.1},{...primary,faceFraction:.2},{...primary,lookahead:900,faceFraction:.08});
  if(document.id==='long-rift')alternates.push({...primary,faceFraction:.08},{...primary,faceFraction:.15},{...primary,lookahead:1300,faceFraction:.08});
  if(['cellular-descent','planetfall','infinite-cathedral','nebular-gorge','spectral-watershed','abyssal-river','cellular-scar','prism-watershed','terminal-cathedral','cloudfall-expanse'].includes(document.id))alternates.push({...primary,faceFraction:primary.faceFraction===.08?.1:.08},{...primary,lookahead:1100,faceFraction:.1},{...primary,lookahead:700,faceFraction:.15});
  return Object.freeze([primary,...alternates.map(x=>Object.freeze(x))]);
}
