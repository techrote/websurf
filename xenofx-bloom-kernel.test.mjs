import test from 'node:test';
import assert from 'node:assert/strict';
import {bloomBlurWGSL} from './xenofx-shaders.mjs';
import {bloomBlurGLSL} from './xenofx-glsl.mjs';
test('paired Gaussian linear taps reproduce nine integer taps including clamped edges',()=>{
  const weights=Array.from({length:5},(_,i)=>Math.exp(-i*i/4.5)),total=1+2*weights.slice(1).reduce((a,b)=>a+b,0);
  const pairs=[[1,2],[3,4]].map(([a,b])=>({offset:(a*weights[a]+b*weights[b])/(weights[a]+weights[b]),weight:weights[a]+weights[b]}));
  for(const n of [1,2,3,9,33])for(let seed=0;seed<16;seed++){
    const values=Array.from({length:n},(_,i)=>Math.sin(i*11+seed)*3+5);
    const get=i=>values[Math.max(0,Math.min(n-1,i))];
    const sample=x=>{const i=Math.floor(x),t=x-i;return get(i)*(1-t)+get(i+1)*t;};
    for(let i=0;i<n;i++){
      const old=(get(i)+weights.slice(1).reduce((s,w,k)=>s+w*(get(i-k-1)+get(i+k+1)),0))/total;
      const next=(get(i)+pairs.reduce((s,p)=>s+p.weight*(sample(i-p.offset)+sample(i+p.offset)),0))/total;
      assert.ok(Math.abs(old-next)<1e-12);
    }
  }
  for(const vertical of [true,false]){
    const wgsl=bloomBlurWGSL(vertical),glsl=bloomBlurGLSL(vertical);
    assert.equal((wgsl.match(/textureSampleLevel\(source,/g)||[]).length,5);
    assert.equal((glsl.match(/texture\(source,/g)||[]).length,5);
    for(const p of pairs){assert.ok(wgsl.includes(p.offset.toFixed(12)));assert.ok(glsl.includes(p.weight.toFixed(12)));}
  }
});
