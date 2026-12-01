import {stageEntryPose} from './scene-compiler.mjs';
import {PLAYER_CLEARANCE} from './simulation.mjs';

/** A display pose only. It neither mutates the document nor predicts a flight. */
export function practicePreviewPose(document,{stage=0,side=1}={}) {
  if(!Number.isInteger(stage)||!document?.stages?.[stage])throw Error('Choose an existing stage to preview.');
  if(![1,-1].includes(side))throw Error('Choose the left or right surf face.');
  const pose=stageEntryPose(document.stages[stage],document.theme,document.stageProperties?.[stage]||{},{side});
  const angle=pose.yaw*Math.PI/180;
  return {
    stage,side,position:[...pose.position],yaw:pose.yaw,
    facing:[-Math.sin(angle),0,-Math.cos(angle)],
    footpoint:[pose.position[0],pose.position[1]-PLAYER_CLEARANCE,pose.position[2]],
    clearance:PLAYER_CLEARANCE,
  };
}
