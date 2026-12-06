import test from 'node:test';
import assert from 'node:assert/strict';
import {rendererMode,renderDimensions,frameDistribution,createFrameHistory,createBackendTransition,RENDER_LIMITS} from './renderer-policy.mjs';

test('renderer requests use a closed set and measured backend is independent',()=>{
  assert.equal(rendererMode('webgpu'),'webgpu');assert.equal(rendererMode('vulkan'),'auto');
  const state=createBackendTransition('auto'),first=state.begin('webgpu'),second=state.begin('webgl');
  assert.equal(state.current(first),false);assert.equal(state.finish(first,'webgpu'),false);assert.equal(state.finish(second,'webgl'),true);
  assert.equal(state.snapshot().requestedBackend,'webgl');assert.equal(state.snapshot().activeBackend,'webgl');
  const unsupported=state.begin('webgpu');state.finish(unsupported,'webgl','No adapter');
  assert.equal(state.snapshot().requestedBackend,'webgpu');assert.equal(state.snapshot().backendStatus,'fallback');assert.equal(state.snapshot().backendReason,'No adapter');
  const late=state.begin('auto');state.dispose();assert.equal(state.current(late),false);assert.equal(state.finish(late,'webgpu'),false);state.begin('webgpu');assert.equal(state.snapshot().backendStatus,'disposed');
});

test('render dimensions bound aspect-preserving allocation for extreme or malformed inputs',()=>{
  assert.deepEqual(renderDimensions(1920,1080,1),{width:1920,height:1080,cssWidth:1920,cssHeight:1080,requestedRatio:1,actualRatio:1,bounded:false});
  for(const input of [[1000000,1000000,4],[Infinity,NaN,Infinity],[-100,0,-2],[3840,2160,4],[1,1,.1]]){
    const d=renderDimensions(...input);assert.ok(d.width>0&&d.height>0);assert.ok(d.width<=RENDER_LIMITS.maxDimension&&d.height<=RENDER_LIMITS.maxDimension);assert.ok(d.width*d.height<=RENDER_LIMITS.maxPixels);
  }
  const d=renderDimensions(16000,9000,2);assert.ok(Math.abs(d.width/d.height-16/9)<.001);assert.equal(d.bounded,true);
});

test('frame distributions retain adverse values, reject invalid samples and stay bounded',()=>{
  assert.deepEqual(frameDistribution([]),{samples:0,p50:null,p95:null,p99:null,worst:null});
  assert.deepEqual(frameDistribution([1,2,3,100,NaN]),{samples:4,p50:2,p95:100,p99:100,worst:100});
  const history=createFrameHistory(16);for(let i=0;i<40;i++)history.record(i);history.record(Infinity);history.record(-1);history.record(101);
  const s=history.snapshot();assert.equal(s.samples,16);assert.equal(s.worst,101);assert.equal(s.longFrames,1);history.reset();assert.equal(history.snapshot().samples,0);
});


test('cached observer reads keep bounded work without altering explicit fresh distributions',()=>{
  const history=createFrameHistory(16);history.record(5);const first=history.snapshot({minimumIntervalMs:100000});history.record(100);
  assert.strictEqual(history.snapshot({minimumIntervalMs:100000}),first);assert.equal(first.worst,5);assert.equal(history.snapshot().worst,100);
  history.reset();assert.equal(history.snapshot({minimumIntervalMs:100000}).samples,0);
});
