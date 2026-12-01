import assert from 'node:assert/strict';
import {practicePreviewPose} from './workshop-practice-preview.mjs';
import {getCourse,compileCourse} from './courses.mjs';
import {makeStagePractice} from './stage-practice.mjs';
import {createSimulation,PLAYER_CLEARANCE} from './simulation.mjs';

let cases=0;
for(const [id,stage] of [['training-ridge',0],['loom',2],['spiral-atrium',2],['counterweight',2],['spillway',1],['meridian',6]]) {
  const document=getCourse(id),before=structuredClone(document);
  for(const side of [1,-1])for(const speed of [0,900]) {
    const preview=practicePreviewPose(document,{stage,side});
    const variant=makeStagePractice(document,{stage,side,speed});
    const simulation=createSimulation(compileCourse(variant),{hz:66});
    assert.deepEqual(preview.position,simulation.state.position,id+' preview is the actual practice spawn');
    assert.equal(preview.yaw*Math.PI/180,simulation.state.yaw);
    for(let axis=0;axis<3;axis++)assert.ok(Math.abs(preview.facing[axis]*speed-simulation.state.velocity[axis])<1e-10,id+' facing follows the actual initial velocity');
    assert.equal(preview.footpoint[1],preview.position[1]-PLAYER_CLEARANCE);
    assert.deepEqual(preview.footpoint.filter((_,i)=>i!==1),preview.position.filter((_,i)=>i!==1));
    assert.deepEqual(document,before,'entry inspection leaves authored geometry and metadata unchanged');cases++;
  }
}
const unfinished=getCourse('loom');unfinished.stages[0][7]=[];
assert.ok(practicePreviewPose(unfinished,{stage:3}).position.every(Number.isFinite),'an unfinished line can still show its authored entry');
assert.throws(()=>practicePreviewPose(unfinished,{stage:-1}));
assert.throws(()=>practicePreviewPose(unfinished,{stage:99}));
assert.throws(()=>practicePreviewPose(unfinished,{stage:1.5}));
assert.throws(()=>practicePreviewPose(unfinished,{side:0}));
console.log(`Practice entry preview PASS: ${cases} real simulation starts across ridge, curved, machinery, channel and expedition profiles; no document changes.`);
