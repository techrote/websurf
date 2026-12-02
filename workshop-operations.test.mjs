import assert from 'node:assert/strict';
import {createWorkshopModel,copySelection,pasteSelection,transformSelection,planStageConnection} from './workshop-model.mjs';
import {newObject} from './scene-objects.mjs';
import {compileScene,stageConnection} from './scene-compiler.mjs';
import {diagnoseCourse,validateDocument} from './map-schema.mjs';

const initial={version:2,id:'joined-editor-test',name:'Join / group specimen',theme:0,mode:'standard',launch:650,
  stages:[[0,1800,0,0,1200,400,1.3,[]]],
  stageProperties:[{shape:'ribbon',bend:0,bank:0,drop:180,endWidth:320,endSlope:1.5,bankStart:0,bankEnd:35,entryGrade:.1,exitGrade:.2,linkMode:'physical',scenery:false}],objects:[]};
const model=createWorkshopModel(initial),original=structuredClone(model.document);
let last=0;
for(let i=0;i<3;i++)last=model.extendStage(last);
assert.equal(last,3);validateDocument(model.document);assert.equal(diagnoseCourse(model.document).stats.joinedSeams,3);
for(let i=0;i<3;i++)assert.ok(stageConnection(model.document,i,i+1).edgeMismatch<1e-8);
const chain=structuredClone(model.document);
assert.equal(model.undo(),true);assert.equal(model.document.stages.length,3);assert.equal(model.redo(),true);assert.deepEqual(model.document,chain);

const proposal=model.previewConnection(0,1,{gap:200,height:-100});
assert.deepEqual(model.document,chain,'preview has no history or document side effects');
assert.ok(proposal.connection.distance>200);
model.connectStages(0,1,{gap:200,height:-100});assert.deepEqual(model.document,proposal.document);model.undo();assert.deepEqual(model.document,chain);
assert.throws(()=>model.connectStages(0,1,{height:50000}),/offsets/);assert.deepEqual(model.document,chain);

const fragment=copySelection(chain,{stages:[1,2]}),pasted=pasteSelection(chain,fragment,{offset:[1000,100,-200]});
assert.equal(fragment.externalLinks,1);assert.deepEqual(fragment.stages.map(stage=>stage[7]),[[1],[]]);
assert.deepEqual(pasted.selection.stages,[4,5]);assert.deepEqual(pasted.document.stages[4][7],[5]);assert.deepEqual(pasted.document.stages[5][7],[]);
assert.deepEqual(pasted.document.stages.slice(0,4),chain.stages,'paste leaves original routes intact');
assert.equal(pasted.document.stages[4][0],chain.stages[1][0]+1000);
const copied=model.duplicateStages([1,2]);assert.deepEqual(copied,[4,5]);model.undo();assert.deepEqual(model.document,chain,'group duplication is one undo transaction');
model.removeStages([1,2]);assert.equal(model.document.stages.length,2);assert.deepEqual(model.document.stages[0][7],[]);model.undo();assert.deepEqual(model.document,chain,'group deletion and route repair undo together');
assert.throws(()=>model.removeStages([0,1,2,3]),/Keep at least one/);assert.deepEqual(model.document,chain);

const transformed=transformSelection(chain,{stages:[0,1,2,3]},{translation:[100,200,-50],rotation:30,scale:1.2,pivot:[0,0,0]});
validateDocument(transformed);
for(let i=0;i<3;i++)assert.ok(stageConnection(transformed,i,i+1).edgeMismatch<1e-8,'uniform group transform preserves joins');
const before=compileScene(chain.stages,chain.theme,[],chain).objects.filter(o=>o.triangles),after=compileScene(transformed.stages,transformed.theme,[],transformed).objects.filter(o=>o.triangles);
const angle=Math.PI/6;
for(let i=0;i<before.length;i++)for(let j=0;j<before[i].triangles.length;j++)for(let k=0;k<3;k++) {
  const [x,y,z]=before[i].triangles[j][k],expected=[1.2*(x*Math.cos(angle)+z*Math.sin(angle))+100,y*1.2+200,1.2*(-x*Math.sin(angle)+z*Math.cos(angle))-50];
  assert.ok(Math.hypot(...expected.map((v,axis)=>v-after[i].triangles[j][k][axis]))<1e-8,'scale/rotation changes the whole profile coherently');
}
assert.throws(()=>model.transform({stages:[0,1,2,3]},{scale:10}),/dimensions|range|width/);assert.deepEqual(model.document,chain,'invalid group transform is atomic');
assert.throws(()=>model.transform({stages:[99]},{translation:[1,0,0]}),/Unknown stage/);
assert.throws(()=>planStageConnection(chain,0,0),/different/);

const machinery=structuredClone(initial);machinery.objects=[{...newObject('ribbon'),id:'moving-ramp',endWidth:200,endSlope:1.8,drop:150,motion:{type:'oscillate',axis:[1,0,0],amplitude:100,period:6,phase:0,rotation:0}},{...newObject('teleport'),id:'portal',dx:500,dy:700,dz:-800}];
const moved=transformSelection(machinery,{objects:[0,1]},{rotation:90,scale:1.2,pivot:[0,0,0]});
assert.ok(Math.abs(moved.objects[0].motion.axis[0])<1e-8);assert.equal(moved.objects[0].motion.axis[2],-1);assert.equal(moved.objects[0].motion.amplitude,120);assert.equal(moved.objects[0].endWidth,240);
assert.deepEqual([moved.objects[1].dx,moved.objects[1].dy,moved.objects[1].dz],[500,700,-800],'explicit portal targets retain world coordinates');
const objects=pasteSelection(machinery,copySelection(machinery,{objects:[0,1]}));assert.equal(new Set(objects.document.objects.map(object=>object.id)).size,4);
const malformed=structuredClone(fragment);malformed.stages[0][7]=[99];assert.throws(()=>model.paste(malformed),/links/);assert.deepEqual(model.document,chain);
assert.throws(()=>copySelection(chain,{stages:[]}),/Select at least/);
assert.throws(()=>pasteSelection(chain,{format:'wrong'}),/clipboard/);

const reset=createWorkshopModel(initial);reset.extendStage(0);reset.undo();assert.deepEqual(reset.document,original);
const stored=model.exportHistory(),returned=createWorkshopModel(model.document);returned.restoreHistory(stored);
assert.equal(returned.canUndo,model.canUndo);returned.undo();model.undo();assert.deepEqual(returned.document,model.document,'persisted undo returns to the same full document');
const beforeHistory=structuredClone(returned.document);assert.throws(()=>returned.restoreHistory({past:[{version:99}],future:[]}),/format/);assert.deepEqual(returned.document,beforeHistory);
const unfinished=createWorkshopModel(initial);unfinished.duplicateStage(0);assert.equal(diagnoseCourse(unfinished.document).valid,false);
const restoredDraft=createWorkshopModel(initial);restoredDraft.load(unfinished.document,{topology:false});assert.deepEqual(restoredDraft.document,unfinished.document,'unfinished route drafts survive reload');
assert.throws(()=>validateDocument(restoredDraft.document),/Unreachable/,'playable maps still require complete topology');
console.log('Workshop operations PASS: physical extension and preview, coherent group transforms, internal-link clipboard, atomic history and malformed/oversized edit rejection.');
