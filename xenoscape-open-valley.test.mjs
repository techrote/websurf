import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOpenValley} from './xenoscape-open-valley.mjs';
import {diagnoseCourse,LIMITS} from './map-schema.mjs';
import {compileCourse} from './courses.mjs';
import {createSimulation} from './simulation.mjs';
import {createOpenValleyGuide} from './tools/open-valley-guide.mjs';
test('bounded unstacked grand route has 58 sections, 57 joined seams and one finish',()=>{
 const doc=makeOpenValley(),d=diagnoseCourse(doc);assert.equal(d.valid,true);assert.deepEqual(d.warnings,[]);
 assert.equal(doc.stages.length,58);assert.equal(d.stats.joinedSeams,57);assert.equal(d.flow.portalLinks,0);assert.equal(d.flow.compiledPortalCount,0);
 assert.ok(doc.stages.reduce((a,s)=>a+s[4],0)>220000);
 const starts=doc.stages.filter((_,i)=>i%6===0);assert.equal(starts.length,10);
 for(let i=1;i<starts.length;i++)assert.ok(Math.abs(starts[i][0]-starts[i-1][0])>2000);
 assert.ok(doc.stages.every(s=>s.slice(0,3).every(v=>Math.abs(v)<=LIMITS.coordinate)));
 assert.throws(()=>makeOpenValley({legs:11,radius:1550}),/footprint/);
});
test('guide emits finite ordinary controls without mutating simulation state',()=>{
 const doc=makeOpenValley(),sim=createSimulation(compileCourse(doc),{hz:66}),guide=createOpenValleyGuide(doc);
 for(let i=0;i<64;i++){const before=structuredClone(sim.state),input=guide.input(sim.state);assert.deepEqual(sim.state,before);assert.ok(Object.values(input).every(Number.isFinite));assert.ok(Object.keys(input).every(k=>['forward','strafe','yaw'].includes(k)));sim.step(input);}
});
