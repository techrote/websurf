import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PHYSICS_VERSION} from './simulation.mjs';
import {experimentDefinitions} from './lab-experiments.mjs';
import {normalizeLabScenario,parseLabScenario,encodeLabScenario,decodeLabScenario,labPresets,createLabSession,compareLabSessions,contactTimeline,summarizeLabHistory,laboratoryCSV} from './lab-analysis.mjs';

test('scenario exchanges retain the complete reproducible policy and reject incompatible data',()=>{
  const value=normalizeLabScenario({experiment:'curve',policy:'relative',seconds:2,parameters:{hz:100,initial:1230,angle:-73,bend:-380}});
  assert.deepEqual(parseLabScenario(JSON.stringify(value)),value);assert.deepEqual(decodeLabScenario(encodeLabScenario(value)),value);
  for(const invalid of [{experiment:'missing'},{parameters:{hz:144}},{parameters:{initial:Infinity}},{parameters:{initial:3501}},{parameters:{extra:1}},{physicsVersion:'old-physics'},{seconds:31},{schema:'unknown'}])assert.throws(()=>normalizeLabScenario(invalid));
  assert.throws(()=>parseLabScenario('not JSON'));assert.throws(()=>parseLabScenario(' '.repeat(16385)));assert.throws(()=>decodeLabScenario('#lab=%broken'));assert.throws(()=>decodeLabScenario('#something-else'));
});

test('every actual-game fixture records finite independent contact snapshots at both rates',()=>{
  for(const hz of [66,100])for(const experiment of ['air',...experimentDefinitions.map(d=>d.id)]) {
    const a=createLabSession({experiment,seconds:.5,parameters:{hz}}),b=createLabSession({experiment,seconds:.5,parameters:{hz}});a.step();const held=structuredClone(a.history.at(-1));a.run();b.run();assert.deepEqual(a.history,b.history,experiment+' repeat');assert.deepEqual(a.history[1],held,experiment+' snapshot');assert.equal(a.history.length,Math.round(hz*.5)+1);assert.equal(a.complete,true);
    for(const record of a.history){assert.ok(record.position.every(Number.isFinite));assert.ok(record.velocity.every(Number.isFinite));assert.equal(record.invalid,false,experiment);for(const hit of record.contacts){assert.ok(hit.normal.every(Number.isFinite));assert.ok(hit.incoming.every(Number.isFinite));assert.ok(hit.outgoing.every(Number.isFinite));}}
  }
});

test('presets are actual reproducible scenarios and inspection never mutates prior states',()=>{
  for(const preset of labPresets){const session=createLabSession(preset.scenario);session.run();assert.ok(session.history.length>1);assert.equal(session.scenario.physicsVersion,PHYSICS_VERSION);assert.equal(session.history.at(-1).invalid,false,preset.id);}
  const session=createLabSession({experiment:'entry',seconds:1});session.step();const copy=structuredClone(session.history[1]);session.fixture.sim.state.position[0]+=100;assert.deepEqual(session.history[1],copy);
});

test('shared-rate comparison uses exact common tick samples and exposes jump quantization',()=>{
  const result=compareLabSessions({experiment:'jump',seconds:2});assert.deepEqual(result.runs.map(r=>r.hz),[66,100]);assert.equal(result.shared.length,5);
  for(const sample of result.shared){assert.equal(sample.tick66,sample.time*66);assert.equal(sample.tick100,sample.time*100);assert.ok(Number.isFinite(sample.positionDistance));}
  const jump=result.eventDeltas.find(e=>e.type==='jump');assert.equal(jump.tick66,12);assert.equal(jump.tick100,18);assert.ok(Math.abs(jump.deltaSeconds-(.18-12/66))<1e-12);
  const fixed=compareLabSessions({experiment:'jump',policy:'fixed',seconds:2,parameters:{angle:0}});assert.ok(!fixed.eventDeltas.some(e=>e.type==='jump'));assert.notDeepEqual(fixed.runs[0].summary.position,result.runs[0].summary.position);
});

test('contact timeline partitions simulated time and preserves explicit bounce release',()=>{
  const session=createLabSession({experiment:'bounce',seconds:1,parameters:{initial:900}});session.run();const hit=session.history.find(r=>r.events.some(e=>e.type==='bounce'));assert.ok(hit);assert.equal(hit.contact,'AIR');assert.ok(hit.contacts.some(c=>c.response==='bounce'&&c.separating));assert.ok(!session.history.slice(0,hit.tick+10).some(r=>r.events.some(e=>e.type==='jump')));
  const spans=contactTimeline(session.history);assert.equal(spans[0].start,0);assert.equal(spans.at(-1).end,session.history.at(-1).time);for(let i=1;i<spans.length;i++)assert.equal(spans[i].start,spans[i-1].end);
  const summary=summarizeLabHistory(session.history);assert.equal(Object.values(summary.contactTicks).reduce((a,b)=>a+b,0),session.history.length-1);assert.equal(summary.contacts,session.history.reduce((sum,r)=>sum+r.metrics.contacts,0));
});

test('trajectory and contact CSV retain inputs, actual normals and complete policy parameters',()=>{
  const session=createLabSession({experiment:'seam',seconds:1,parameters:{initial:3500,hz:100}});session.run();const csv=laboratoryCSV(session),contacts=laboratoryCSV(session,'contacts'),lines=csv.trim().split('\n'),columns=lines[0].split(',');
  assert.equal(lines.length,102);for(const name of ['physics_version','hz','experiment','wx','wy','wz','input_forward','input_strafe','yaw','pitch','policy','initial_speed','ramp_angle','motion_slices'])assert.ok(columns.includes(name));
  assert.ok(lines[1].startsWith(PHYSICS_VERSION+',100,seam,0,'));for(const line of lines)assert.equal(line.split(',').length,columns.length);assert.match(contacts,/incoming_vx/);assert.match(contacts,/body_vx/);assert.ok(contacts.trim().split('\n').length>1);assert.throws(()=>laboratoryCSV(session,'unknown'));
});

test('checkpoint and overlapping portal fixtures expose first-crossing data',()=>{
  const checkpoint=createLabSession({experiment:'checkpoint',seconds:.5,parameters:{initial:3500}});const first=checkpoint.step();assert.equal(first.falls,1);assert.ok(Math.abs(first.position[2]+9)<1e-8);const crossing=first.triggers.find(t=>t.kind==='checkpoint');assert.ok(Math.abs(crossing.position[2]+9)<1e-8);assert.ok(crossing.time<1/66);
  const portal=createLabSession({experiment:'portal-boost',seconds:.5,parameters:{initial:3500,teleportPolicy:'preserve'}}),record=portal.step(),boost=record.triggers.find(t=>t.kind==='booster');assert.ok(Math.abs(boost.occupancy-19/3500)<1e-10);assert.ok(record.events.some(e=>e.type==='teleport'));assert.ok(Math.abs(record.velocity[0]-900*19/3500)<1e-8);
});
