import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { compileCourse, getCourse } from './courses.mjs';
import { rampPoint, rampProfile, rampTangent, rampTriangles, newObject, validateObjects } from './scene-objects.mjs';
import { stageFrame, stageFaceGeometry, alignStageToExit, stageConnection, stageEntryPose, compileScene } from './scene-compiler.mjs';
import { validateDocument, diagnoseCourse, analyzePhysicalConnections } from './map-schema.mjs';

const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} ≈ ${b}`);
const nearPoint=(a,b)=>a.forEach((value,i)=>near(value,b[i]));

// Captured from the qualified base before introducing optional transitions.
const baseline=JSON.parse(await readFile(new URL('./tests/fixtures/renaissance-geometry.json',import.meta.url)));
for(const row of baseline.courses) {
  const compiled=compileCourse(row.id);
  const digest=createHash('sha256').update(JSON.stringify(compiled.objects.filter(o=>o.triangles).map(({id,triangles})=>({id,triangles})))).digest('hex');
  assert.equal(digest,row.trianglesSHA256,row.id+' unchanged collision and render triangles');
  assert.deepEqual(compiled.spawn,row.spawn,row.id+' unchanged spawn');
  assert.equal(compiled.yaw,row.yaw,row.id+' unchanged launch heading');
}

const primitive={...newObject('ribbon'),x:0,y:1000,z:0,w:600,d:2400,slope:1.2,bend:0,bank:0,drop:480,
  endWidth:240,endSlope:1.8,bankStart:0,bankEnd:90,entryGrade:.1,exitGrade:.3,transitionEase:'smooth'};
validateObjects([primitive]);
assert.deepEqual(rampProfile(primitive,0),{width:600,slope:1.2,bank:0});
assert.deepEqual(rampProfile(primitive,1),{width:240,slope:1.8,bank:90});
nearPoint(rampPoint(primitive,0,0),[0,1000,0]);
nearPoint(rampPoint(primitive,0,1),[0,520,-2400]);
nearPoint(rampPoint(primitive,1,1),[-240,178,-2400]);
for(const [t,grade] of [[0,.1],[1,.3]]) {
  const tangent=rampTangent(primitive,t);near(-tangent[1]/Math.hypot(tangent[0],tangent[2]),grade);
}
const smoothWidth=rampProfile(primitive,1e-6).width;
assert.ok(Math.abs(smoothWidth-primitive.w)<1e-7,'smooth taper has zero entry derivative');
const linear={...primitive,transitionEase:'linear'};
near(rampProfile(linear,.25).width,510);
assert.ok(rampTriangles(primitive).length>2,'transition profiles receive longitudinal tessellation');

for(const kind of ['ramp','ribbon','helix','wave','bowl']) {
  const o={...primitive,kind,curve:65,waveHeight:30,frequency:1};
  for(const triangle of rampTriangles(o)) {
    assert.ok(triangle.flat().every(Number.isFinite));
    const a=triangle[1].map((v,i)=>v-triangle[0][i]),b=triangle[2].map((v,i)=>v-triangle[0][i]);
    assert.ok(Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])>1e-6,kind+' triangle area');
  }
}

const source=[100,1800,-300,25,2400,500,1.4,[1]];
const sourceProps={shape:'helix',curve:55,drop:500,endWidth:350,endSlope:1.7,bankStart:25,bankEnd:90,entryGrade:.12,exitGrade:.24,bend:0,bank:0,linkMode:'physical',scenery:false,split:'Taper'};
const target=[1000,700,-5000,-40,1800,600,1.2,[]];
const targetProps={shape:'ribbon',bend:0,bank:0,drop:450,endWidth:480,endSlope:1.4,exitGrade:.15,scenery:false,split:'Release',checkpoint:true};
const before=structuredClone({source,sourceProps,target,targetProps});
const aligned=alignStageToExit(source,sourceProps,target,targetProps,0);
assert.deepEqual({source,sourceProps,target,targetProps},before,'join proposal is pure');
const exit=stageFrame(source,0,sourceProps,1),entry=stageFrame(aligned.stage,0,aligned.properties,0);
nearPoint(exit.center,entry.center);nearPoint(exit.left,entry.left);nearPoint(exit.right,entry.right);nearPoint(exit.forward,entry.forward);
for(const side of [-1,1]) for(const u of [0,.125,.35,.75,1]) {
  nearPoint(rampPoint(stageFaceGeometry(source,0,sourceProps,side),u,1),rampPoint(stageFaceGeometry(aligned.stage,0,aligned.properties,side),u,0));
}
const document={version:2,id:'transition-test',name:'Compound transition specimen',theme:0,mode:'standard',launch:650,
  stages:[source,aligned.stage],stageProperties:[sourceProps,aligned.properties],objects:[]};
validateDocument(document);
const connection=stageConnection(document,0,1);assert.ok(connection.edgeMismatch<1e-8);near(connection.headingDelta,0);near(connection.pitchDelta,0);
const diagnostics=diagnoseCourse(document);assert.equal(diagnostics.valid,true);assert.equal(diagnostics.stats.joinedSeams,1);assert.equal(diagnostics.connections[0].ballistic.available,false);
assert.deepEqual(compileCourse(document),compileCourse(JSON.parse(JSON.stringify(document))),'transition serialization and deterministic compile');

const compiled=compileScene(document.stages,0,[],document);
assert.deepEqual(stageEntryPose(source,0,sourceProps).position,compiled.spawn,'stage practice uses the normal tapered entry pose');
for(const side of [-1,1]){const pose=stageEntryPose(aligned.stage,0,aligned.properties,{side});const point=rampPoint(stageFaceGeometry(aligned.stage,0,aligned.properties,side),.2,40/aligned.stage[4]);point[1]+=40;nearPoint(pose.position,point);}
assert.throws(()=>stageEntryPose(source,0,sourceProps,{across:2}),/pose/);
assert.equal(compiled.objects.some(o=>o.kind==='teleport'),false,'physical join emits no teleport');
for(const kind of ['split','checkpoint','finish']) {
  const volume=compiled.objects.find(o=>o.kind===kind&&o.stage===1),t=kind==='split'?.5:kind==='checkpoint'?.18:1-100/aligned.stage[4];
  const section=stageFrame(aligned.stage,0,aligned.properties,t);
  assert.ok(volume.size[0]>=section.width*2,'trigger width follows actual tapered section');
  for(const point of [section.left,section.right,section.center]) assert.ok(point[1]>=volume.pos[1]-volume.size[1]/2&&point[1]<=volume.pos[1]+volume.size[1]/2,'trigger covers banked cross-section');
}

const transfer=structuredClone(document),offset=alignStageToExit(source,sourceProps,target,targetProps,0,{gap:500,height:-250});
transfer.stages[1]=offset.stage;transfer.stageProperties[1]=offset.properties;
const flight=analyzePhysicalConnections(transfer)[0];assert.equal(flight.joined,false);assert.equal(flight.ballistic.available,true);assert.ok(flight.ballistic.entrySpeed>0);
assert.equal(flight.ballistic.speedKind,'horizontal');assert.ok(Math.abs(flight.ballistic.lateralOffset)<1e-7);
const lateralMiss=structuredClone(transfer),miss=alignStageToExit(source,sourceProps,target,targetProps,0,{gap:500,height:-250,lateral:2000});
lateralMiss.stages[1]=miss.stage;lateralMiss.stageProperties[1]=miss.properties;
const missEstimate=analyzePhysicalConnections(lateralMiss)[0].ballistic;
assert.equal(missEstimate.available,false);assert.match(missEstimate.reason,/misses the entry width/);
const reverseEntry=structuredClone(transfer);reverseEntry.stages[1][3]+=180;
assert.equal(analyzePhysicalConnections(reverseEntry)[0].ballistic.available,false,'opposing entry is not a straight flight estimate');
const mismatched=structuredClone(document);mismatched.stages[1][5]+=150;
assert.ok(diagnoseCourse(mismatched).warnings.some(message=>message.includes('outer edges differ')));
const steep=structuredClone(document);steep.stageProperties[1].entryGrade=1.4;
assert.ok(diagnoseCourse(steep).warnings.some(message=>message.includes('tangent change')));

for(const [field,value] of [['endWidth',0],['endSlope',Infinity],['bankEnd',501],['entryGrade',3],['transitionEase','bounce']]) {
  const invalid=getCourse('training-ridge');invalid.stageProperties[0][field]=value;
  assert.throws(()=>validateDocument(invalid),/Geometry|interpolation/);
}
const folded=getCourse('helix');folded.stageProperties[0].curve=180;folded.stageProperties[0].endWidth=1490;
assert.throws(()=>validateDocument(folded),/inner radius/);
assert.throws(()=>alignStageToExit(source,sourceProps,target,{shape:'bowl'},0),/cross-section/);
assert.throws(()=>alignStageToExit(source,sourceProps,target,targetProps,0,{gap:Infinity}),/offsets/);
const practice=getCourse('training-ridge');practice.runPolicy='practice';validateDocument(practice);
practice.runPolicy='ranked-anyway';assert.throws(()=>validateDocument(practice),/Run policy/);

console.log('Transitions PASS: 18 exact legacy geometries, endpoint interpolation and grades, nondegenerate primitives, matched physical seams, actual trigger envelopes and explicit diagnostic limits.');
