import test from 'node:test';
import assert from 'node:assert/strict';
import {effectivePixelRatio,summariseSamples} from './graphics-config.mjs';
import {DEFAULT_SETTINGS,normaliseSettings,saveSettings,loadSettings} from './settings.mjs';
test('render scale independently down/up-samples a normal-DPI display while defaults retain the previous cap',()=>{
  assert.equal(effectivePixelRatio(1,1.5),1);
  assert.equal(effectivePixelRatio(1,1.5,.5),.5);
  assert.equal(effectivePixelRatio(1,1.5,1.5),1.5);
  assert.equal(effectivePixelRatio(3,1.5),1.5);
  assert.equal(effectivePixelRatio(3,2,1.5),2);
  assert.equal(effectivePixelRatio(NaN,NaN,NaN),1);
});
test('callback percentiles exclude invalid samples and retain a tail observation',()=>{
  assert.deepEqual(summariseSamples([]),{count:0,p50:null,p95:null});
  assert.deepEqual(summariseSamples([16,12,18,100,NaN,-1]),{count:4,p50:16,p95:100});
});
test('graphics migration, bounds, persistence, and safe optional defaults',()=>{
  const store={value:JSON.stringify({version:2,fov:105}),getItem(){return this.value},setItem(k,v){this.value=v}};
  const migrated=loadSettings(store).settings;
  assert.equal(migrated.fov,105);
  for(const k of ['resolutionScale','showTelemetry','dofEnabled','dofFocus','dofStrength','dofQuality'])assert.equal(migrated[k],DEFAULT_SETTINGS[k]);
  assert.equal(migrated.dofEnabled,false);
  const saved=saveSettings({...migrated,resolutionScale:.65,showTelemetry:false,dofEnabled:true,dofFocus:2200,dofStrength:.8,dofQuality:'high'},store);
  assert.equal(saved.ok,true);assert.deepEqual(loadSettings(store).settings,saved.settings);
  const bad=normaliseSettings({resolutionScale:999,showTelemetry:'false',dofEnabled:1,dofFocus:-1,dofStrength:99,dofQuality:'ultra'});
  assert.equal(bad.resolutionScale,1.5);assert.equal(bad.showTelemetry,true);assert.equal(bad.dofEnabled,false);
  assert.equal(bad.dofFocus,100);assert.equal(bad.dofStrength,1);assert.equal(bad.dofQuality,'low');
});
