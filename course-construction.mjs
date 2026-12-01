import {alignStageToExit,stageFrame,stageFaceGeometry} from './scene-compiler.mjs';
import {newObject,rampPoint} from './scene-objects.mjs';
import {validateDocument} from './map-schema.mjs';

/** Authoring convenience only: output is the ordinary bounded course schema. */
export function makePhysicalLine(specifications,{origin=[0,2600,0],yaw=0,theme=0}={}) {
  const stages=[],stageProperties=[];
  for(const [index,specification] of specifications.entries()) {
    const {length=2200,width=600,slope=1.4,gap=0,height=0,lateral=0,matchProfile=true,matchGrade=true,...profile}=specification;
    let stage=[...origin,yaw,length,width,slope,index+1<specifications.length?[index+1]:[]];
    let properties={scenery:false,bend:0,bank:0,linkMode:'physical',finishDepth:240,...profile};
    if(index) {
      const aligned=alignStageToExit(stages[index-1],stageProperties[index-1],stage,properties,theme,{gap,height,lateral,matchProfile,matchGrade});
      stage=aligned.stage;properties=aligned.properties;
    }
    stages.push(stage);stageProperties.push(properties);
  }
  validateDocument({version:2,theme,stages,stageProperties,objects:[]});
  return {stages,stageProperties};
}

export function surfacePlacement(stage,properties,theme,{t=.5,across=.3,side=1,above=0}={}) {
  const position=rampPoint(stageFaceGeometry(stage,theme,properties,side),across,t);position[1]+=above;
  return {position,yaw:stageFrame(stage,theme,properties,t).crossYaw};
}

/** A low ledge at the actual outer edge; it is a physical recovery route. */
export function recoveryShelf(line,theme,{stage=0,t=.75,side='left',width=440,length=800,id='recovery',label='Recovery terrace',material='glass'}={}) {
  const frame=stageFrame(line.stages[stage],theme,line.stageProperties[stage]||{},t),left=side==='left',edge=left?frame.left:frame.right,a=frame.crossYaw*Math.PI/180;
  const direction=left?[-Math.cos(a),0,Math.sin(a)]:[Math.cos(a),0,-Math.sin(a)];
  return {...newObject('floor'),id,label,material,surface:'grip',x:edge[0]+direction[0]*(width/2-40),y:edge[1]-45,z:edge[2]+direction[2]*(width/2-40),yaw:frame.crossYaw,w:width,h:50,d:length};
}
