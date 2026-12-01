import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createLabExperiment} from './lab-experiments.mjs';
import {createLabSession} from './lab-analysis.mjs';
import {normalizeSweepConfig,runLabSweep,inspectSweepCell,summarizeSweepSession,sweepCSV} from './lab-sweep.mjs';
const immediate=()=>Promise.resolve();

test('zero entry heading retains every preserved v3 fixture state exactly',async()=>{
  const reference=JSON.parse(await readFile(new URL('./tests/fixtures/lab-v3-zero-heading.json',import.meta.url),'utf8'));
  for(const specimen of reference.specimens)for(const entryYaw of [undefined,0]) {
    const fixture=createLabExperiment(specimen.experiment,{hz:specimen.hz,...(entryYaw===undefined?{}:{entryYaw})});for(let tick=0;tick<specimen.ticks;tick++)fixture.sim.step(fixture.script(tick+1,fixture.sim.state));
    assert.equal(createHash('sha256').update(JSON.stringify(fixture.sim.state)).digest('hex'),specimen.stateSHA256,specimen.experiment+' '+specimen.hz+' Hz');
  }
});
test('sweep axes and observation windows enforce a small finite work budget',()=>{
  assert.equal(normalizeSweepConfig().cells,50);assert.throws(()=>normalizeSweepConfig({speeds:[1]}));assert.throws(()=>normalizeSweepConfig({headings:[0,0]}));assert.throws(()=>normalizeSweepConfig({headings:[Infinity]}));assert.throws(()=>normalizeSweepConfig({rates:[66,66]}));assert.throws(()=>normalizeSweepConfig({speeds:[100,200,300,400,500,600]}));assert.throws(()=>normalizeSweepConfig({scenario:{experiment:'moving',policy:'coast'}}));assert.throws(()=>normalizeSweepConfig({scenario:{experiment:'entry',seconds:10}}));assert.throws(()=>normalizeSweepConfig({scenario:{experiment:'entry',policy:'optimal'}}));
});
test('actual contact and exit measurements distinguish airborne boundary crossing from contact',async()=>{
  const report=await runLabSweep({scenario:{experiment:'edge',policy:'coast',seconds:1},headings:[-30,0,30],speeds:[950]},{yieldTask:immediate});assert.equal(report.completed,6);assert.equal(report.cancelled,false);
  for(const hz of [66,100]) {
    const records=report.records.filter(r=>r.hz===hz),withContact=records.find(r=>r.entryYaw===0),airborne=records.find(r=>r.entryYaw===30);
    assert.ok(withContact.firstContact);assert.ok(withContact.exit?.withinWidth);assert.ok(Math.abs(withContact.firstContact.tangentRatio-1)<1e-12);assert.equal(withContact.ratioReference,'exit-plane');assert.equal(airborne.firstContact,null);assert.equal(airborne.contacts,0);assert.ok(airborne.exit?.withinWidth,'A plane crossing alone does not establish surf contact');
    assert.ok(Math.abs(withContact.exit.time-610/950)<1e-12);assert.equal(withContact.final.invalid,false);assert.ok(withContact.speedRatio>1,'Gravity can increase horizontal speed; ratio is not an energy score');
  }
  for(const record of report.records){const session=inspectSweepCell(record);assert.deepEqual(summarizeSweepSession(session).final,record.final);assert.ok(!Object.hasOwn(record,'history'));}
});
test('cancellation preserves only completed cells and a fresh run cannot inherit stale results',async()=>{
  const controller=new AbortController(),config={scenario:{experiment:'entry',policy:'coast',seconds:1},headings:[-15,0,15],speeds:[350,950],rates:[66]},seen=[];
  const partial=await runLabSweep(config,{signal:controller.signal,yieldTask:immediate,onCell:record=>{seen.push(record.id);if(seen.length===2)controller.abort();}});assert.equal(partial.cancelled,true);assert.equal(partial.completed,2);assert.equal(partial.records.length,2);assert.equal(partial.planned,6);
  const fresh=await runLabSweep(config,{yieldTask:immediate});assert.equal(fresh.cancelled,false);assert.equal(fresh.completed,6);assert.deepEqual(fresh.records.slice(0,2),partial.records);assert.equal(new Set(fresh.records.map(r=>r.id)).size,6);
  const early=new AbortController();let yielded=0;const mid=await runLabSweep(config,{signal:early.signal,yieldTask:()=>{if(++yielded===1)early.abort();return immediate();}});assert.equal(mid.cancelled,true);assert.equal(mid.completed,0);assert.deepEqual(mid.records,[]);
});
test('coast scenario exchange and CSV retain the independent heading and finite-window outcome',async()=>{
  const report=await runLabSweep({scenario:{experiment:'entry',policy:'coast',seconds:.5},headings:[22.5],speeds:[1234.5],rates:[100]},{yieldTask:immediate}),record=report.records[0],session=createLabSession(record.scenario);session.run();assert.deepEqual(summarizeSweepSession(session).final,record.final);assert.ok(session.history.every(r=>r.input.forward===0&&r.input.strafe===0&&!r.input.jump));
  const csv=sweepCSV(report);assert.match(csv,/launch_speed,entry_heading,outcome/);assert.ok(csv.includes('1234.5,22.5'));assert.ok(csv.includes('""entryYaw"":22.5'));assert.equal(csv.trim().split('\n').length,2);assert.ok(!csv.includes('NaN'));assert.throws(()=>inspectSweepCell({...record,final:{...record.final,tick:999}}),/no longer reproduces/);
});
