import test from 'node:test';
import assert from 'node:assert/strict';
import {assessPerformancePair} from './tools/xeno-paired-performance.mjs';
function fixture(){
 const report={status:'INCOMPLETE',sourceChanged:false,sourceBefore:{runtimeDigest:'exact'},sourceAfter:{runtimeDigest:'exact'},externalRequests:[],errors:[],fixedClock:true,browserHarnessSha256:'same',frames:120,warmup:24,maxMs:240000};
 const row={spec:{id:'clouds',backend:'webgpu'},status:'MEASURED',simulationUnchanged:true,initial:{stats:{activeBackend:'webgpu'},profile:{quality:'performance'},trace:[1,2,3]},summary:{},measurement:{clock:'accepted-frame-60Hz',stopReason:'complete',accepted:120},warmup:{stopReason:'complete',accepted:24}};
 return {before:structuredClone(report),after:structuredClone(report),a:structuredClone(row),b:structuredClone(row)};
}
const assess=({before,after,a,b})=>assessPerformancePair(before,after,'clouds',a,b);
test('completed pairs survive unrelated incomplete specimens',()=>{const f=fixture();assert.equal(assess(f).comparable,true);f.after.errors.push({case:'expedition',type:'console'});f.after.status='MEASURED_WITH_ERRORS';assert.equal(assess(f).comparable,true);});
test('a timed-out or short specimen is never compared',()=>{const f=fixture();f.b.status='INCOMPLETE';assert.equal(assess(f).comparable,false);f.b.status='MEASURED';f.b.measurement.accepted=119;assert.match(assess(f).reason,/incomplete/);});
test('source, camera, profile, browser errors and workload drift remain hard failures',()=>{
 for(const change of [f=>f.after.sourceAfter.runtimeDigest='drift',f=>f.after.sourceChanged=true,f=>f.after.errors.push({case:'clouds'}),f=>f.after.externalRequests.push('external'),f=>f.b.initial.trace=[4],f=>f.b.initial.profile={quality:'balanced'},f=>f.b.initial.stats.activeBackend='webgl',f=>f.after.maxMs=90000,f=>f.b.warmup.accepted=23]){
  const f=fixture();change(f);assert.equal(assess(f).comparable,false);
 }
});
