import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compileCourse,getCourse} from './courses.mjs';
import {makePhysicalLine} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';
import {compileScene,stageFrame} from './scene-compiler.mjs';
import {validateDocument,normalizeDocument} from './map-schema.mjs';
import {createWorkshopModel,copySelection,pasteSelection,transformSelection,selectionOrigin} from './workshop-model.mjs';
import {sampleMotion,transformPoint} from './simulation.mjs';
import {profileHandle,applyProfileDelta} from './workshop-handles.mjs';

const fixtures=JSON.parse(readFileSync(new URL('./tests/fixtures/unanchored-compiled.json',import.meta.url),'utf8'));
assert.equal(fixtures.courses.length,23);
for(const fixture of fixtures.courses)assert.equal(createHash('sha256').update(JSON.stringify(compileCourse(fixture.id))).digest('hex'),fixture.sha256,fixture.id+' entire unanchored compiler output');
const line=makePhysicalLine([
  {length:1800,width:600,slope:1.3,shape:'helix',curve:35,drop:300,endWidth:400,endSlope:1.6,bankStart:0,bankEnd:50,entryGrade:.1,exitGrade:.2},
  {length:2000,shape:'ribbon',drop:350,endWidth:700,endSlope:1.2,bankEnd:-40,exitGrade:.2},
  {length:1900,shape:'helix',curve:-45,drop:300,endWidth:500,endSlope:1.5,bankEnd:0,exitGrade:.15},
],{origin:[100,2600,-500],yaw:35,theme:1});
const motion={type:'oscillate',axis:[1,0,0],amplitude:150,period:6,phase:.2,rotation:15};
const document={version:2,id:'anchor-specimen',theme:1,mode:'standard',...line,objects:[
  {...newObject('wall'),id:'gate',w:100,h:500,d:80,anchor:{stage:1,t:.5,side:-1,across:1,height:230,yawOffset:25},motion},
  {...newObject('ribbon'),id:'face',w:180,d:800,slope:1.3,drop:140,anchor:{stage:0,t:.6,side:1,across:.4,height:20,yawOffset:0},motion:{...motion,axis:[0,1,0],rotation:0}},
  {...newObject('teleport'),id:'portal',anchor:{stage:2,t:.8,side:1,across:.2,height:180,yawOffset:-30}},
]};
const compiledObjects=d=>compileScene(d.stages,d.theme,d.objects,d).objects.filter(object=>object.object!==undefined);
const byId=(d,id)=>compiledObjects(d).find(object=>object.id==='object:'+id);
const close=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-7,message+': '+a+' / '+b);
validateDocument(document);
const gate=byId(document,'gate'),section=stageFrame(document.stages[1],document.theme,document.stageProperties[1],.5);
gate.pos.forEach((value,i)=>close(value,section.right[i]+(i===1?230:0),'attachment uses actual stage face'));
close(gate.yaw,section.crossYaw+25,'anchor yaw follows the section plus explicit offset');
assert.deepEqual(gate.motion,motion,'motion descriptor remains in world coordinates');
assert.deepEqual(selectionOrigin(document,{objects:[0]}),gate.pos,'selection origin uses resolved placement');
assert.deepEqual(compiledObjects(normalizeDocument(JSON.parse(JSON.stringify(document)))),compiledObjects(document),'normal schema roundtrip retains anchors');
const movingParent=structuredClone(document);movingParent.stageProperties[1].motion=motion;delete movingParent.objects[0].motion;
const independent=byId(movingParent,'gate');assert.equal(independent.motion,undefined,'attachment is resolved at compile time and does not inherit runtime parent motion');assert.deepEqual(independent.pos,gate.pos);
const attachedHandle=profileHandle(document,{target:'object',index:1},'endWidth');
assert.ok(attachedHandle.point[1]>1000,'object profile handle uses resolved attachment, not stale world fields');
const reshaped=applyProfileDelta(document,{objects:[1]},'endWidth',20);assert.deepEqual(reshaped.objects[1].anchor,document.objects[1].anchor);
const low={version:2,theme:0,stages:[[0,-8000,0,0,2000,80,.2,[]]],objects:[{...newObject('floor'),anchor:{stage:0,t:.5,side:1,across:1,height:-2000}}]};
validateDocument(low);const lowScene=compileScene(low.stages,low.theme,low.objects,low),lowFloor=lowScene.objects.find(object=>object.object===0);
assert.ok(lowScene.killY<lowFloor.pos[1]-lowFloor.size[1]/2-1000,'legal low attachment is not below an earlier derived fall boundary');
assert.equal(compileScene(low.stages,low.theme,low.objects,{...low,killY:-8500}).killY,-8500,'explicit authored fall boundary remains authoritative');

const edited=createWorkshopModel(document),original=structuredClone(edited.document),before=byId(edited.document,'gate');
edited.edit(d=>{d.stages[1][3]+=30;d.stageProperties[1].bankEnd=100;d.stages[1][4]+=200;});
const moved=byId(edited.document,'gate');assert.notDeepEqual(moved.pos,before.pos);assert.deepEqual(moved.motion.axis,before.motion.axis);
for(const time of [0,.37,2.5])assert.deepEqual(sampleMotion(moved,time).offset,sampleMotion(before,time).offset,'rotated stage does not rotate an explicit world motion axis');
const beforeDetach=compiledObjects(edited.document);edited.detachObjects([0,1,2]);
assert.ok(edited.document.objects.every(object=>!object.anchor));assert.deepEqual(compiledObjects(edited.document),beforeDetach,'detach preserves exact collider pose and motion');
for(const time of [0,.37,2.5])for(const object of beforeDetach){const after=compiledObjects(edited.document).find(candidate=>candidate.id===object.id),point=object.pos||object.triangles[0][0];assert.deepEqual(transformPoint(point,sampleMotion(object,time)),transformPoint(point,sampleMotion(after,time)),'detach preserves rendered phase');}
edited.undo();assert.ok(edited.document.objects.every(object=>object.anchor));edited.undo();assert.deepEqual(edited.document,original,'detach and stage edits have independent undo transactions');

const blocked=createWorkshopModel(document),blockedSnapshot=structuredClone(blocked.document);
for(const options of [{translation:[10,0,0]},{rotation:30},{scale:1.2}])assert.throws(()=>blocked.transform({objects:[0]},options),/Detach/);
assert.throws(()=>blocked.edit(d=>d.objects[0].x+=10),/Detach/);
assert.throws(()=>blocked.edit(d=>d.objects[0]={...d.objects[0],yaw:20}),/Detach/);
assert.deepEqual(blocked.document,blockedSnapshot);assert.equal(blocked.canUndo,false,'rejected world edits add no history');
blocked.edit(d=>d.objects[0].w+=50);assert.equal(blocked.document.objects[0].w,150,'numeric dimensions remain independently editable');assert.deepEqual(byId(blocked.document,'gate').pos,gate.pos);
const stageMoved=transformSelection(document,{stages:[1]},{translation:[300,0,0],rotation:15});assert.notDeepEqual(byId(stageMoved,'gate').pos,gate.pos,'stage transforms carry their attachments');assert.deepEqual(stageMoved.objects[0].motion,motion);

const attaching=createWorkshopModel({...getCourse(0),objects:[{...newObject('booster'),id:'new-boost'}]});
attaching.attachObject(0,{stage:0,t:.5,side:1,across:.3,height:80,yawOffset:10});assert.equal(attaching.document.objects[0].anchor.stage,0);
const attached=byId(attaching.document,'new-boost');attaching.detachObjects([0]);assert.deepEqual(byId(attaching.document,'new-boost'),attached);attaching.undo();assert.ok(attaching.document.objects[0].anchor);

for(const anchor of [{stage:9,t:.5,side:1,across:.5},{stage:0,t:Infinity,side:1,across:.5},{stage:0,t:.5,side:0,across:.5},{stage:0,t:.5,side:1,across:2},{stage:0,t:.5,side:1,across:.5,height:2001},{stage:0,t:.5,side:1,across:.5,yawOffset:361},{stage:0,t:.5,side:1,across:.5,x:123}]) {
  const invalid=structuredClone(document);invalid.objects[0].anchor=anchor;assert.throws(()=>validateDocument(invalid),/Anchor|anchor/);
}
const outOfBounds=structuredClone(document);outOfBounds.stages[0][0]=11900;outOfBounds.stages[0][3]=0;outOfBounds.objects[0].anchor={stage:0,t:0,side:-1,across:1};assert.throws(()=>validateDocument(outOfBounds),/12000-unit/);
assert.throws(()=>attaching.attachObject(0,{stage:55,t:.5,side:1,across:.2}),/missing stage/);

const deletion=createWorkshopModel(document),priorFace=byId(deletion.document,'face'),priorGate=byId(deletion.document,'gate');
deletion.removeStages([0]);assert.equal(deletion.document.objects[1].anchor,undefined,'deleted parent detaches its object');assert.deepEqual(byId(deletion.document,'face'),priorFace,'deleted parent preserves detached geometry');
assert.equal(deletion.document.objects[0].anchor.stage,0,'surviving reference remaps to its original parent');assert.deepEqual(byId(deletion.document,'gate'),priorGate);
assert.equal(deletion.document.objects[2].anchor.stage,1);deletion.undo();assert.deepEqual(deletion.document,original);
deletion.removeStages([0,2]);assert.equal(deletion.document.objects[0].anchor.stage,0);assert.equal(deletion.document.objects[1].anchor,undefined);assert.equal(deletion.document.objects[2].anchor,undefined);deletion.undo();

const fragment=copySelection(document,{stages:[1]});assert.equal(fragment.objects.length,1,'stage copy includes attached machinery');assert.equal(fragment.objects[0].anchor.stage,0);assert.equal(fragment.copiedAttachments,1);assert.equal(fragment.detachedAnchors,0);
const host=normalizeDocument(getCourse(0)),pasted=pasteSelection(host,fragment,{offset:[300,40,-300]});
assert.equal(pasted.document.objects[0].anchor.stage,1,'paste remaps the fragment parent, never the host stage at index0');
const pastedGate=byId(pasted.document,pasted.document.objects[0].id);pastedGate.pos.forEach((value,i)=>close(value,gate.pos[i]+[300,40,-300][i],'copied anchor moves exactly once'));assert.deepEqual(pastedGate.motion,motion);
const alone=copySelection(document,{objects:[0]});assert.equal(alone.detachedAnchors,1);assert.equal(alone.objects[0].anchor,undefined);assert.equal(document.objects[0].anchor.stage,1,'object-only copy leaves original attached');
const detachedPaste=pasteSelection(host,alone,{offset:[100,0,0]});assert.equal(detachedPaste.document.objects[0].anchor,undefined);byId(detachedPaste.document,detachedPaste.document.objects[0].id).pos.forEach((value,i)=>close(value,gate.pos[i]+(i===0?100:0),'independent copied pose'));
const copyModel=createWorkshopModel(document),duplicated=copyModel.duplicateStage(1);assert.equal(duplicated,3);assert.equal(copyModel.document.objects.length,4);assert.equal(copyModel.document.objects[3].anchor.stage,3);copyModel.undo();assert.deepEqual(copyModel.document,original);
const duplicates=copyModel.duplicateObjects([0]);assert.equal(copyModel.document.objects[duplicates[0]].anchor,undefined);assert.ok(copyModel.document.objects[0].anchor);copyModel.undo();
const malformed=structuredClone(fragment);malformed.objects[0].anchor.stage=10;assert.throws(()=>copyModel.paste(malformed),/missing stage/);assert.deepEqual(copyModel.document,original);assert.equal(copyModel.canUndo,false);
const foreign=structuredClone(alone);foreign.objects[0].anchor={stage:0,t:.5,side:1,across:.2};assert.throws(()=>pasteSelection(host,foreign),/own copied stage/);
const anonymous=createWorkshopModel({...document,objects:document.objects.map(({id,...object})=>object)});anonymous.deleteObjects([0]);assert.equal(anonymous.document.objects.length,2,'legacy objects without IDs still delete atomically');
const history=copyModel.exportHistory();copyModel.restoreHistory(history);assert.deepEqual(copyModel.document,original);
console.log('Anchors PASS: 23 exact unanchored compiler outputs, bounded surface placement, world-axis motion, phase-exact detach, atomic transform rejection, safe stage deletion and portable clipboard remapping.');
