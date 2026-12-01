import test from 'node:test';
import assert from 'node:assert/strict';
import {createMovementFeedback} from './movement-feedback.mjs';
import {movementAudioTargets,createAudioFeedback} from './audio.mjs';
import {DEFAULT_SETTINGS,normaliseSettings,loadSettings,saveSettings} from './settings.mjs';

const state=(tick,extra={})=>({tick,hz:66,velocity:[tick*6,0,0],contact:'AIR',normal:[0,1,0],yaw:0,surface:'surf',events:[],...extra});
test('feedback uses actual fixed-tick observations without mutating the simulation',()=>{
  const model=createMovementFeedback();
  for(let tick=0;tick<=66;tick++){const sample=state(tick),before=structuredClone(sample);model.update(sample);assert.deepEqual(sample,before);}
  const view=model.snapshot();assert.equal(view.speed,396);assert.equal(view.trend,'gaining');
  assert.ok(Math.abs(view.delta-view.deltaSeconds*66*6)<1e-10);assert.ok(model.samples.length<=16);
  assert.deepEqual(model.update(state(66,{velocity:[999,0,0]})),view,'one tick is observed once');
  view.contact='modified';assert.equal(model.snapshot().contact,'AIR');
});
test('contact shapes show the ramp face and stale surface names disappear in air',()=>{
  const model=createMovementFeedback();
  assert.equal(model.update(state(1,{contact:'SURF',normal:[1,1,0],surface:'ice'})).contactGlyph,'╲');
  assert.equal(model.snapshot().surfaceLabel,'ICE');
  assert.equal(model.update(state(2,{contact:'SURF',normal:[1,1,0],yaw:Math.PI})).contactGlyph,'╱');
  const airborne=model.update(state(3,{surface:'ice'}));assert.equal(airborne.surfaceLabel,'');assert.equal(airborne.contactChanged,true);
  assert.equal(model.update(state(4,{contact:'GROUND'})).contactLabel,'GROUNDED');
});
test('event captions have bounded lifetime and priority, and restarts clear history',()=>{
  const model=createMovementFeedback();
  const view=model.update(state(1,{events:[{type:'boost'},{type:'checkpoint',label:'Landing'},{type:'fall'}]}));
  assert.equal(view.event.type,'fall');assert.equal(view.event.label,'Fall · assisted');
  assert.equal(model.update(state(40)).event.type,'fall');assert.equal(model.update(state(82)).event,null);
  model.update(state(83,{events:[{type:'checkpoint',label:'A'.repeat(100)}]}));assert.ok(model.snapshot().event.label.length<80);
  assert.equal(model.update(state(0)).event,null);assert.equal(model.snapshot().delta,0);
  assert.doesNotThrow(()=>model.update(state(1,{hz:20,events:null})));
  model.update(state(2,{hz:100}));assert.equal(model.hz,100);assert.equal(model.snapshot().delta,0);
});
test('audio targets are finite, bounded and independently mixed',()=>{
  const surf=movementAudioTargets(state(1,{velocity:[2200,0,0],contact:'SURF'}));
  assert.equal(surf.windGain,.34);assert.equal(surf.contactGain,.16);
  assert.equal(movementAudioTargets(state(1),{windVolume:0}).windGain,0);
  assert.equal(movementAudioTargets(state(1,{contact:'SURF'}),{contactVolume:0}).contactGain,0);
  const ice=movementAudioTargets(state(1,{velocity:[2200,0,0],contact:'SURF',surface:'ice'}));
  assert.ok(ice.contactGain<surf.contactGain);assert.ok(ice.contactHz>surf.contactHz);
  const paused=movementAudioTargets(state(1,{contact:'SURF'}),{active:false});assert.equal(paused.windGain,0);assert.equal(paused.contactGain,0);
  for(const value of Object.values(movementAudioTargets({velocity:[Infinity,0,NaN]},{windVolume:NaN,contactVolume:Infinity})))assert.ok(Number.isFinite(value));
});
test('new mix settings preserve old preferences and muted audio remains safe',async()=>{
  const old=normaliseSettings({version:2,sensitivity:.004,audio:true});assert.equal(old.windVolume,1);assert.equal(old.contactVolume,1);assert.equal(old.eventVolume,1);assert.equal(old.sensitivity,.004);
  const normalized=normaliseSettings({windVolume:4,contactVolume:-1,eventVolume:NaN});assert.equal(normalized.windVolume,1);assert.equal(normalized.contactVolume,0);assert.equal(normalized.eventVolume,DEFAULT_SETTINGS.eventVolume);
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
  saveSettings({...old,windVolume:.2,contactVolume:.7,eventVolume:.4},storage);assert.equal(loadSettings(storage).settings.contactVolume,.7);
  const audio=createAudioFeedback({enabled:false,windVolume:.2,contactVolume:.7,eventVolume:.4});assert.equal(await audio.unlock(),false);
  assert.doesNotThrow(()=>{audio.update(state(1));audio.event('land');audio.pause();audio.setOptions({volume:NaN});});
  assert.equal(audio.status.windVolume,.2);assert.equal(audio.status.contactVolume,.7);assert.equal(audio.status.eventVolume,.4);assert.ok(Number.isFinite(audio.status.volume));
  await audio.destroy();await audio.destroy();
});
