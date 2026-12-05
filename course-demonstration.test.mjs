import assert from 'node:assert/strict';
import test from 'node:test';
import {demonstrationCatalog,buildCourseDemonstration,demonstrationSeconds} from './course-demonstration.mjs';
import {makeRunIdentity} from './run-system.mjs';
import {getCourse,compileCourse} from './courses.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';
import {validateReplay} from './replay.mjs';

test('every curated route produces a verified ordinary-input example at both rates',async()=>{
  const catalog=demonstrationCatalog();assert.equal(catalog.length,30);let count=0;
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('Examples must not read or write PB storage');}});
  try {
    for(const course of catalog)for(let routeIndex=0;routeIndex<course.routes.length;routeIndex++)for(const hz of [66,100]) {
      const phases=new Set(),result=await buildCourseDemonstration(course.id,{hz,routeIndex,numericRuntime:'example-test',schedule:async()=>{},onProgress(progress){phases.add(progress.phase);assert.ok(progress.fraction>=0&&progress.fraction<=1);}});
      assert.equal(result.ok,true,course.id+' '+hz+' '+routeIndex+': '+result.reason);assert.equal(result.verification.ok,true);
      const replay=validateReplay(result.bundle.replay);assert.equal(replay.final.done,true);assert.equal(replay.final.falls,0);assert.ok(replay.ticks<hz*demonstrationSeconds(course.id));if(demonstrationSeconds(course.id)>60){assert.ok(replay.ticks/hz>=120);assert.equal(replay.final.teleports,0);}
      assert.deepEqual(result.provenance.physicalStages,course.routes[routeIndex].stages);assert.equal(result.bundle.context.status,'assisted');assert.equal(result.bundle.context.source,'Controller demonstration');assert.equal(result.provenance.competitiveEligibility,'never-submitted');
      assert.deepEqual([...phases],['recording','verifying']);
      const document=getCourse(course.id),compiled=compileCourse(document),options={hz,launch:compiled.launch,gravity:800,killY:compiled.killY};
      const ordinaryIdentity=makeRunIdentity({course:document,courseId:course.id,physicsVersion:PHYSICS_VERSION,hz,settings:{...options,numericRuntime:'example-test'}});
      assert.equal(replay.identity.key,ordinaryIdentity.key,'demonstration may be compared without becoming a PB');count++;
    }
  } finally {if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
  assert.equal(count,70);
});

test('generation and final verification cancellation expose no partial playable bundle',async()=>{
  for(const phase of ['recording','verifying']) {
    const abort=new AbortController();let observed=false;
    const result=await buildCourseDemonstration('loom',{signal:abort.signal,numericRuntime:'example-test',schedule:async()=>{},onProgress(progress){if(progress.phase===phase&&progress.tick>0){observed=true;abort.abort();}}});
    assert.equal(observed,true);assert.equal(result.ok,false);assert.equal(result.cancelled,true);assert.equal(result.bundle,null);
  }
  const abort=new AbortController();abort.abort();assert.equal((await buildCourseDemonstration('loom',{signal:abort.signal})).cancelled,true);
});

test('example catalog is detached and generation rejects arbitrary IDs, rates and routes',async()=>{
  const catalog=demonstrationCatalog();catalog[0].routes[0].stages[0]=99;assert.equal(demonstrationCatalog()[0].routes[0].stages[0],0);
  for(const [id,options] of [['imported-copy',{}],['loom',{hz:120}],['loom',{routeIndex:-1}],['loom',{numericRuntime:'x'.repeat(2049)}]])await assert.rejects(buildCourseDemonstration(id,options));
});
