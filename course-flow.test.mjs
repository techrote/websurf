import test from 'node:test';
import assert from 'node:assert/strict';
import {courses,getCourse,compileCourse} from './courses.mjs';
import {auditCourseFlow,courseFlowSummary,courseFlowWarnings} from './course-flow.mjs';
import {diagnoseCourse} from './map-schema.mjs';
import {generateCourse,mutateCourse} from './course-generator.mjs';
import {createWorkshopModel} from './workshop-model.mjs';

test('actual compiled catalogue topology, physical archive classification and legacy indices',()=>{
  const baseline=courses.slice(0,25),oldPortalIds=['tenfold-junction','river-terraces','garden-descent','machine-drop','fruit-chambers','vegetable-foundry','cathedral','switchyard','momentum-garden','helix','needle','foundry-ii','tidal-bowl','pendulum'];
  assert.deepEqual(baseline.filter(c=>c.portalArchive).map(c=>c.id),oldPortalIds);
  let oldRoutes=0;
  for(const c of courses){
    const document=getCourse(c.id),audit=auditCourseFlow(document,compileCourse(document)),summary=courseFlowSummary(document);
    assert.equal(audit.truncated,false,c.id);assert.equal(audit.cycles,0,c.id);
    assert.ok(audit.routes.length>0,c.id);assert.equal(audit.portalLinks,summary.portalLinks,c.id);
    assert.equal(audit.physicalLinks,summary.physicalLinks,c.id);
    assert.equal(audit.freePortals.length,summary.freePortals,c.id);
    assert.equal(c.portalArchive,!audit.portalFree,c.id);
    assert.ok(!c.featured||audit.portalFree,c.id);
    if(c.index<25)oldRoutes+=audit.routes.length;
  }
  assert.equal(oldRoutes,33);
  const cathedral=auditCourseFlow(getCourse('cathedral'));
  assert.equal(cathedral.routes[0].portalCount,4);assert.equal(cathedral.allPortalRoutes,1);assert.equal(cathedral.maxConsecutive,4);
  const mixed=auditCourseFlow(getCourse('momentum-garden'));assert.equal(mixed.maxRoutePortals,2);assert.equal(mixed.allPortalRoutes,0);assert.equal(mixed.maxConsecutive,2);
});
test('three physical redesigns preserve originals and contain actual seams/transfers, not portals',()=>{
  const added=courses.slice(25,28);
  assert.deepEqual(added.map(c=>c.id),['river-terraces-flow','cathedral-flow','needle-flow']);
  for(const c of added){
    const d=getCourse(c.id),old=getCourse(d.design.archiveId),compiled=compileCourse(d),a=auditCourseFlow(d,compiled);
    assert.notEqual(d.id,old.id);assert.ok(auditCourseFlow(old).compiledPortalCount>0);
    assert.equal(a.compiledPortalCount,0);assert.equal(a.portalLinks,0);assert.equal(a.routes.length,1);
    assert.equal(a.seams+a.transfers,d.stages.length-1);assert.ok(a.seams>=2);
    assert.equal(a.routes[0].portalDensity,0);assert.equal(diagnoseCourse(d).valid,true);
    assert.equal(compiled.objects.filter(o=>o.kind==='finish').length,1);
  }
  assert.equal(auditCourseFlow(getCourse('needle-flow')).transfers,0);
  assert.equal(auditCourseFlow(getCourse('cathedral-flow')).transfers,1);
  assert.equal(auditCourseFlow(getCourse('river-terraces-flow')).transfers,1);
});
test('legacy maps warn without changing their geometry, new links prefer physical',()=>{
  const d=getCourse('cathedral'),snapshot=JSON.stringify(d);
  const checked=diagnoseCourse(d);assert.equal(checked.valid,true);assert.match(checked.warnings.join(' '),/teleport at every ramp/);assert.equal(JSON.stringify(d),snapshot);
  const terminal={version:2,theme:0,stages:[[0,1500,0,0,1000,400,1.4,[]],[0,1000,-1200,0,1000,400,1.4,[]]],stageProperties:[],objects:[]};
  // Model requires a complete starting document; duplicate a stage first.
  const model=createWorkshopModel(getCourse('training-ridge')),next=model.duplicateStage(0);
  // Explicit physical mode in Training Ridge remains physical.
  model.linkStages(0,next);assert.equal(model.document.stageProperties[0].linkMode,'physical');
  const unlinked={...terminal,stages:[terminal.stages[0]]},fresh=createWorkshopModel(unlinked),n=fresh.duplicateStage(0);
  fresh.linkStages(0,n);assert.equal(fresh.document.stageProperties[0].linkMode,'physical');
  fresh.undo();assert.equal(fresh.document.stageProperties[0].linkMode,undefined);
  const oldModel=createWorkshopModel(d),before=JSON.stringify(oldModel.document);
  assert.equal(oldModel.document.stageProperties[0].linkMode,undefined);assert.equal(JSON.stringify(oldModel.document),before);
});
test('generated and mutated ordinary lines remain portal-free; bounded route inventory does not hang',()=>{
  for(const seed of ['river','flow','needle','continuity']){
    const d=generateCourse(seed);assert.equal(auditCourseFlow(d).portalFree,true);assert.equal(auditCourseFlow(mutateCourse(d,seed+'-m')).portalFree,true);
  }
  const a=auditCourseFlow(getCourse('switchyard'),undefined,{routeLimit:1});
  assert.equal(a.routes.length,1);assert.equal(a.truncated,true);assert.match(courseFlowWarnings(a).join(' '),/partial/);
  const b=auditCourseFlow(getCourse('switchyard'),undefined,{visitLimit:1});assert.equal(b.truncated,true);
  const standalone=structuredClone(getCourse('training-ridge'));
  standalone.objects.push({kind:'teleport',material:'stone',surface:'surf',x:0,y:1000,z:-1000,yaw:0,w:100,h:100,d:100,slope:1.5,bend:0,bank:0,dx:0,dy:1000,dz:-2000,arrival:0});
  const portal=auditCourseFlow(standalone);
  assert.equal(portal.portalFree,false);assert.equal(portal.portalLinks,0);assert.equal(portal.freePortals.length,1);assert.match(courseFlowWarnings(portal).join(' '),/necessity is not inferred/);
});

test('second wave has real fork/convergence topology, ten-stage architecture and moving machinery',()=>{
  const added=courses.slice(28,31);
  assert.deepEqual(added.map(c=>c.id),['switchyard-flow','tenfold-junction-flow','foundry-ii-flow']);
  for(const [id,stages,routes] of [['switchyard-flow',7,4],['tenfold-junction-flow',10,2],['foundry-ii-flow',5,1]]) {
    const d=getCourse(id),compiled=compileCourse(d),a=auditCourseFlow(d,compiled),check=diagnoseCourse(d);
    assert.equal(check.valid,true,id+': '+check.errors.join(', '));assert.equal(d.stages.length,stages);
    assert.equal(a.compiledPortalCount,0);assert.equal(a.routes.length,routes);
    assert.deepEqual(a.routes.map(r=>r.stages),d.design.routes.map(r=>r.stages));
    assert.ok(a.routes.every(r=>r.portalCount===0&&r.physicalCount===r.links));
    assert.ok(a.transfers>0);
  }
  const sw=getCourse('switchyard-flow');assert.deepEqual(sw.stages[0][7],[1,2]);assert.deepEqual(sw.stages[3][7],[4,5]);
  const ten=getCourse('tenfold-junction-flow');assert.equal(auditCourseFlow(ten).seams,6);assert.ok(ten.objects.length>=6);
  const foundry=compileCourse('foundry-ii-flow');
  assert.equal(foundry.objects.filter(o=>o.motion).length,4);
  assert.ok(foundry.objects.some(o=>o.motion?.type==='rotate'));
});

test('long canyon expeditions stay inside schema bounds and descend continuously',()=>{
  const added=courses.slice(31,34);
  assert.deepEqual(added.map(c=>c.id),['redstone-gorge','verdant-watershed','long-rift']);
  const expected=[['redstone-gorge',13,55000,12,0],['verdant-watershed',13,54000,9,3],['long-rift',18,70000,17,0]];
  for(const [id,stages,minLength,seams,transfers] of expected){
    const d=getCourse(id),c=compileCourse(d),audit=auditCourseFlow(d,c),check=diagnoseCourse(d);
    assert.equal(check.valid,true,id+': '+check.errors.join(', '));assert.equal(d.stages.length,stages);
    assert.equal(audit.routes.length,1);assert.equal(audit.compiledPortalCount,0);
    assert.equal(audit.seams,seams);assert.equal(audit.transfers,transfers);
    assert.ok(audit.routes[0].authoredRampLength>=minLength);
    assert.ok(d.stages.every((s,i)=>!i||s[1]<d.stages[i-1][1]),id+' stage origins descend');
    assert.ok(d.stageProperties.every(p=>p.drop>0&&p.linkMode==='physical'));
    assert.ok(d.objects.length>=30&&d.objects.length<=128);
    assert.ok(d.environment.endsWith('-canyon'));
  }
});
