// Qualification-only input policies. These never mutate simulation state and are
// not player assists or a claim about human difficulty. They find reachable routes.
import {rampPoint} from '../scene-objects.mjs';
import {stageGeometry} from '../scene-compiler.mjs';
export function createWitnessController(document) {
  let stage=0;
  return {
    input(state) {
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
      for(const event of state.events)if(event.type==='teleport'&&Number.isInteger(event.targetStage))stage=event.targetStage;
    }
  };
}
