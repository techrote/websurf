import test from 'node:test';
import assert from 'node:assert/strict';
import {createXenoBindingCache} from './xenofx-bindings.mjs';
test('reuses only identical ordered resources on the same pipeline',()=>{
  const cache=createXenoBindingCache(),p={},q={},a={},b={};let calls=0;
  const get=(pipeline,resources)=>cache.get(pipeline,resources,()=>({id:++calls}));
  const first=get(p,[a,null,b]);assert.equal(get(p,[a,null,b]),first);
  assert.notEqual(get(p,[b,null,a]),first);assert.notEqual(get(q,[a,null,b]),first);
  assert.notEqual(get(p,[a,b]),first);assert.equal(calls,4);
  cache.clear();assert.notEqual(get(p,[a,null,b]),first);
  assert.deepEqual(cache.stats(),{hits:1,misses:5,evictions:0,clears:1,entries:1,limitPerPipeline:24});
});
test('bounded LRU under changing external views and stable cache rotations',()=>{
  const cache=createXenoBindingCache({limit:3}),p={},a={},b={},c={},d={};let calls=0;
  const get=v=>cache.get(p,[v],()=>++calls);
  const first=get(a);get(b);get(c);assert.equal(get(a),first);get(d);assert.equal(get(a),first);assert.equal(get(b),5);
  assert.equal(cache.stats().entries,3);assert.equal(cache.stats().evictions,2);
  assert.throws(()=>cache.get(p,[{}],()=>{throw Error('allocation failure');}),/allocation failure/);assert.equal(cache.stats().entries,3);
});
test('steady two-generation workload reduces mock creation count without changing results',()=>{
  const cache=createXenoBindingCache(),p={},uniform={},sampler={},a={},b={};let created=0;
  for(let i=0;i<10000;i++){
    const resources=[uniform,sampler,i%2?a:b,i%2?b:a];
    const group=cache.get(p,resources,()=>{created++;return resources.slice();});assert.deepEqual(group,resources);
  }
  assert.equal(created,2);assert.equal(cache.stats().hits,9998);
});
