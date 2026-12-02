import test from 'node:test';
import assert from 'node:assert/strict';
import {createRenderPacer,frameSource,createFrameMeter} from './frame-pacing.mjs';
import {DEFAULT_SETTINGS,normaliseSettings,loadSettings,saveSettings} from './settings.mjs';

test('no cap preserves every callback; explicit cap tracks target phase without bursts',()=>{
  const pacer=createRenderPacer();
  assert.ok([0,1,2,3].every(now=>pacer.shouldRender(now,0)));
  for(const [refresh,cap] of [[60,30],[144,60],[165,90],[240,120]]) {
    pacer.reset(); let submitted=0;
    for(let i=0;i<refresh*10;i++)submitted+=Number(pacer.shouldRender(i*1000/refresh,cap));
    assert.ok(Math.abs(submitted-cap*10)<=1,refresh+' / '+cap+' yielded '+submitted);
  }
  pacer.reset(); assert.equal(pacer.shouldRender(0,30),true);
  assert.equal(pacer.shouldRender(1,30),false); assert.equal(pacer.shouldRender(2000,30),true);
  assert.equal(pacer.shouldRender(2001,30),false);
  assert.equal(pacer.shouldRender(2001,0),true);
  assert.equal(pacer.shouldRender(2001,60),true);
  assert.equal(pacer.shouldRender(NaN,60),false);
});

test('timer mode is foreground riding only; counters distinguish callbacks, submissions and ticks',()=>{
  assert.equal(frameSource('timer',true,false),'timer');
  for(const args of [['refresh',true,false],['timer',false,false],['timer',true,true]])assert.equal(frameSource(...args),'refresh');
  const meter=createFrameMeter(0); let r;
  for(let i=1;i<=100;i++)r=meter.observe(i*10,i%2===0, i%5===0?2:0);
  assert.deepEqual(r,{callbackHz:100,submissionHz:50,tickHz:40});
});

test('existing v2 preferences migrate without resetting old preferences',()=>{
  const storage={value:JSON.stringify({version:2,fov:105,pixelRatio:1,ghost:'off'}),getItem(){return this.value},setItem(key,value){this.value=value}};
  const migrated=loadSettings(storage).settings;
  assert.equal(migrated.fov,105);assert.equal(migrated.ghost,'off');
  for(const k of ['fpsLimit','frameScheduler','cameraHeightOffset','fogStrength','antialias'])assert.equal(migrated[k],DEFAULT_SETTINGS[k]);
  assert.equal(saveSettings({...migrated,fpsLimit:144,frameScheduler:'timer',cameraHeightOffset:24,fogStrength:.5,antialias:false},storage).ok,true);
  const loaded=loadSettings(storage).settings;
  assert.equal(loaded.fpsLimit,144);assert.equal(loaded.frameScheduler,'timer');assert.equal(loaded.cameraHeightOffset,24);assert.equal(loaded.fogStrength,.5);assert.equal(loaded.antialias,false);
  const malformed=normaliseSettings({fpsLimit:42,frameScheduler:'busy',cameraHeightOffset:99999,fogStrength:-2,antialias:0});
  assert.equal(malformed.fpsLimit,0);assert.equal(malformed.frameScheduler,'refresh');assert.equal(malformed.cameraHeightOffset,96);assert.equal(malformed.fogStrength,0);assert.equal(malformed.antialias,true);
});
