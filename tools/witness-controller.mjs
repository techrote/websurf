// Qualification-only input policies. These never mutate simulation state and are
// not player assists or a claim about human difficulty. They find reachable routes.
import {rampPoint} from '../scene-objects.mjs';
import {stageGeometry} from '../scene-compiler.mjs';
import {rotateY} from '../collision.mjs';
import {createRoutePursuit} from './route-pursuit.mjs';

/** Bounded enumeration of authored start-to-finish paths. Cycles are reported,
 * never expanded forever; this is a topology inventory, not a playability proof. */
export function enumerateCourseRoutes(document,{limit=64}={}) {
  if(!Number.isInteger(limit)||limit<1||limit>256)throw Error('Route inventory limit must be 1–256');
  const routes=[];let cycles=0,truncated=false;
  function visit(stage,path) {
    if(routes.length>=limit){truncated=true;return;}
    if(path.includes(stage)){cycles++;return;}
    const links=document.stages[stage]?.[7];if(!Array.isArray(links))throw Error('Invalid stage in route inventory');
    const next=[...path,stage];if(!links.length){routes.push(next);return;}for(const target of links)visit(target,next);
  }
  visit(0,[]);return {routes,cycles,truncated};
}

export function createWitnessController(document,options={}) {
  const requested=options.route??null,lookahead=options.lookahead??300,faceFraction=options.faceFraction??.25;
  if(requested&&(!Array.isArray(requested)||requested[0]!==0||requested.some((stage,i)=>!Number.isInteger(stage)||!document.stages[stage]||(i>0&&!document.stages[requested[i-1]][7].includes(stage)))))throw Error('Witness route must follow authored stage links from stage 0');
  if(!Number.isFinite(lookahead)||lookahead<50||lookahead>1500||!Number.isFinite(faceFraction)||faceFraction<.05||faceFraction>.75)throw Error('Witness steering parameters are outside their bounded research range');
  const physicalRoute=requested??document.design?.routes?.[0]?.stages;
  const profile=document.id==='spiral-atrium'?{lookahead:800}:document.id==='braid-junction'?(physicalRoute?.[1]===2?{lookahead:600,faceFraction:.5,side:-1}:{lookahead:800,faceFraction:.1,side:1}):document.id==='springwell'?{lookahead:600}:{lookahead:300};
  const pursuit=document.design?.family==='connected'||document.id==='springwell'||options.pursuit?createRoutePursuit(document,physicalRoute??enumerateCourseRoutes(document).routes[0],{...profile,...options.pursuit,...(options.lookahead===undefined?{}:{lookahead}),...(options.faceFraction===undefined?{}:{faceFraction})}):null;
  let stage=0;const visited=[0];
  function enter(next) {if(Number.isInteger(next)&&next!==stage&&document.stages[stage][7].includes(next)){stage=next;visited.push(next);}}
  return {
    input(state) {
      if(pursuit)return pursuit.input(state);
      const source=document.stages[stage],links=source[7];
      if(requested&&links.length>1) {
        const target=requested[requested.indexOf(stage)+1],side=links.indexOf(target)===0?1:-1,geometry=stageGeometry(source,document.theme,document.stageProperties?.[stage]);
        const local=rotateY(state.position.map((value,i)=>value-source[i]),-source[3]*Math.PI/180),progress=Math.max(0,-local[2]/source[4]),goal=rampPoint(geometry,faceFraction*side,Math.min(1,progress+lookahead/source[4]));
        const speed=Math.hypot(state.velocity[0],state.velocity[2])||1,perpendicular=[-state.velocity[2]/speed,state.velocity[0]/speed],toward=[goal[0]-state.position[0],goal[2]-state.position[2]],sign=Math.sign(toward[0]*perpendicular[0]+toward[1]*perpendicular[1]);
        // A perpendicular wish rotates momentum toward the chosen face. It uses
        // the ordinary air-acceleration cap; no position or velocity is assigned.
        if(sign)return {forward:1,yaw:Math.atan2(-perpendicular[0]*sign,-perpendicular[1]*sign)};
      }
      if(document.id==='tidal-bowl')return {forward:1,yaw:state.yaw};
      if(document.id!=='helix') {
        const yaw=state.contact==='SURF'?Math.atan2(state.normal[2],-state.normal[0]):state.yaw;
        return {strafe:1,yaw};
      }
      const geometry=stageGeometry(document.stages[stage],document.theme,document.stageProperties[stage]);
      const p=state.position,v=state.velocity;let nearest=0,best=Infinity;
      for(let i=0;i<=200;i++) {
        const q=rampPoint(geometry,.2,i/200),distance=(q[0]-p[0])**2+(q[2]-p[2])**2;
        if(distance<best){best=distance;nearest=i/200;}
      }
      const a=rampPoint(geometry,.2,Math.min(1,nearest+.02)),b=rampPoint(geometry,.2,Math.min(1,nearest+.04));
      const length=Math.hypot(b[0]-a[0],b[2]-a[2])||1,speed=Math.max(200,Math.hypot(v[0],v[2]));
      const desired=[(b[0]-a[0])/length*speed+.2*(a[0]-p[0])-v[0],(b[2]-a[2])/length*speed+.2*(a[2]-p[2])-v[2]];
      return {forward:1,yaw:Math.atan2(-desired[0],-desired[1])};
    },
    observe(state) {
      // Trace observation is optional. It confirms physical stage transfers in
      // Node witnesses; ordinary browser controllers still follow portal events.
      for(const contact of state.trace?.contacts||[]) {const match=/^stage:(\d+):/.exec(contact.id);if(match)enter(Number(match[1]));}
      for(const event of state.events) {if(event.type==='teleport'&&Number.isInteger(event.targetStage))enter(event.targetStage);else if(event.type==='split'&&Number.isInteger(event.stage))enter(event.stage);}
    },
    get stage(){return stage;},
    get route(){return [...visited];},
    policy:pursuit?'physical-route-air-strafe':requested?'authored-branch-air-strafe':document.id==='helix'?'tangent-lookahead':document.id==='tidal-bowl'?'channel-forward':'contact-normal-feedback',
    parameters:pursuit?.settings??Object.freeze({lookahead,faceFraction})
  };
}
