import assert from 'node:assert/strict';
import {profileHandle,projectedProfileDelta,applyProfileDelta} from './workshop-handles.mjs';
import {makePhysicalLine} from './course-construction.mjs';
import {stageFrame,stageGeometry} from './scene-compiler.mjs';
import {rampPoint,newObject} from './scene-objects.mjs';
import {analyzePhysicalConnections} from './map-schema.mjs';
import {createWorkshopModel} from './workshop-model.mjs';

const line=makePhysicalLine([
  {length:1800,width:450,slope:1.3,shape:'helix',curve:40,drop:300,endWidth:300,endSlope:1.7,bankStart:0,bankEnd:60,entryGrade:.12,exitGrade:.2},
  {length:2000,shape:'ribbon',drop:400,endWidth:700,endSlope:1.2,bankEnd:-40,exitGrade:.2},
  {length:2200,shape:'helix',curve:-40,drop:400,endWidth:550,endSlope:1.5,bankEnd:0,exitGrade:.2},
],{origin:[100,2200,-300],yaw:65,theme:0});
const document={version:2,theme:0,mode:'standard',...line,objects:[{...newObject('helix'),x:2000,y:500,z:-300,w:220,d:2200,curve:80,drop:300}]};
const close=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-5,message+': '+a+' / '+b);
for(const index of [0,1,2])for(const side of [1,-1])for(const tool of ['width','slope','endWidth','endSlope','bankStart','bankEnd']) {
  const handle=profileHandle(document,{target:'stage',index},tool,{side}),frame=stageFrame(document.stages[index],0,document.stageProperties[index],handle.t);
  assert.deepEqual(handle.point,side===1?frame.left:frame.right,'profile handle sits on actual section edge');
  const changed=applyProfileDelta(document,{stages:[index]},tool,.001,{keepJoins:false});
  const after=profileHandle(changed,{target:'stage',index},tool,{side});
  handle.derivative.forEach((value,axis)=>close((after.point[axis]-handle.point[axis])/.001,value,'drag derivative follows geometry'));
}

const handle=profileHandle(document,{target:'stage',index:0},'endWidth');
const project=point=>[point[0]/2000,point[1]/2000];
const pixels=handle.derivative.map(value=>value*120); // An exact 120-unit displacement in an orthographic front view.
const delta=projectedProfileDelta(handle,pixels[0]/2000*800/2,-pixels[1]/2000*600/2,project,800,600);
close(delta,120,'screen projection preserves actual parameter displacement');
const bank=profileHandle(document,{target:'stage',index:0},'bankEnd');
assert.equal(projectedProfileDelta(bank,100,0,point=>[point[0],point[2]],800,600),null,'edge-on bank handle requires a different camera');
assert.equal(profileHandle(document,{target:'stage',index:0},'bend'),null,'helix ignores sinusoidal bend');
assert.equal(profileHandle(document,{target:'stage',index:1},'curve'),null,'ribbon has no helix angle');

for(const tool of ['endWidth','endSlope','bankEnd']) {
  const changed=applyProfileDelta(document,{stages:[0]},tool,tool==='endSlope'?.1:50,{keepJoins:true});
  assert.equal(analyzePhysicalConnections(changed).filter(connection=>connection.joined).length,2,'profile propagation retains all joined seams');
  assert.deepEqual(changed.objects,document.objects,'profile edit leaves machinery unchanged');
  const left=stageFrame(changed.stages[0],0,changed.stageProperties[0],1),right=stageFrame(changed.stages[1],0,changed.stageProperties[1],0);
  close(left.width,right.width,'shared width');close(left.slope,right.slope,'shared slope');close(left.bank,right.bank,'shared bank');
}
const group=applyProfileDelta(document,{stages:[0,1,2]},'width',50,{keepJoins:true});
assert.equal(analyzePhysicalConnections(group).filter(connection=>connection.joined).length,2);
for(const index of [0,1,2])close(group.stages[index][5],document.stages[index][5]+50,'group adjustment occurs once');
const open=applyProfileDelta(document,{stages:[0]},'endWidth',50,{keepJoins:false});
assert.equal(analyzePhysicalConnections(open)[0].joined,false,'turning off propagation permits a deliberate unmatched transfer');

const legacy={version:2,theme:1,stages:[[0,2200,0,0,2000,500,1.5,[]]],stageProperties:[{}],objects:[]};
const entry=applyProfileDelta(legacy,{stages:[0]},'width',100);
assert.equal(entry.stages[0][5],600);assert.equal(entry.stageProperties[0].endWidth,500,'entry handle keeps unedited exit width');
const bend=applyProfileDelta(legacy,{stages:[0]},'bend',50);
assert.equal(bend.stageProperties[0].bend,270,'handle starts from effective themed bend');
const object=applyProfileDelta(document,{objects:[0]},'width',80);
assert.equal(object.objects[0].w,300);assert.equal(object.objects[0].endWidth,220);
assert.deepEqual(profileHandle(document,{target:'object',index:0},'curve').point,rampPoint(document.objects[0],0,1));
const snapshot=structuredClone(document),model=createWorkshopModel(document);
assert.deepEqual(applyProfileDelta(document,{stages:[0]},'width',0),document,'zero drag preserves exact document');
assert.deepEqual(applyProfileDelta(document,{stages:[0]},'width',12,{snap:50}),document,'sub-grid movement does not rewrite profiles');
assert.throws(()=>applyProfileDelta(document,{stages:[0]},'curve',260),/inner radius/);
assert.deepEqual(document,snapshot,'invalid handle geometry cannot mutate the source');
model.replace(applyProfileDelta(model.document,{stages:[0]},'endWidth',50));model.undo();assert.deepEqual(model.document,createWorkshopModel(document).document,'one drag is one undo transaction');
assert.throws(()=>applyProfileDelta(document,{stages:[99]},'width',1),/selection/);
assert.throws(()=>applyProfileDelta(document,{stages:[0]},'width',NaN),/Invalid profile/);
console.log('Workshop handles PASS: actual mirrored face positions, projected movement, joined endpoint propagation, exact opposite-end preservation and atomic undo.');
