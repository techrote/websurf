import test from 'node:test';
import assert from 'node:assert/strict';
import {WGSL_CLOUD_NOISE,CLOUD_DENSITY_WGSL,SKY_MIP_WGSL} from './xenofx-shaders.mjs';
import {GLSL_CLOUD_NOISE,CLOUD_CACHE_GLSL} from './xenofx-glsl.mjs';

// Independent double-precision reference for the donor's exact 81-cell
// search. The GPU parity test separately checks actual half-float output.
function pcg(v){v=(Math.imul(v,747796405)+2891336453)>>>0;v=Math.imul(((v>>>((v>>>28)+4))^v)>>>0,277803737)>>>0;return ((v>>>22)^v)>>>0;}
function hv(p){let h=pcg((p[0]+0x9e3779b9)>>>0);for(let i=1;i<4;i++)h=pcg((h^p[i])>>>0);return [0,0x68bc21eb,0x02e5be93,0xa511e9b3].map(x=>(pcg((h^x)>>>0)&0xffffff)/16777215);}
const norm=v=>Math.sqrt(v.reduce((s,x)=>s+x*x,0));
function compare(p){
 const cell=p.map(Math.floor),local=p.map((v,i)=>v-cell[i]);
 const distance=o=>norm(hv(o.map((v,i)=>cell[i]+v)).map((v,i)=>v+o[i]-local[i]));
 let reference=Infinity;
 for(let w=-1;w<=1;w++)for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)reference=Math.min(reference,distance([x,y,z,w]));
 const lower=[local.map(v=>v*v),[0,0,0,0],local.map(v=>(1-v)**2)];
 let best=distance([0,0,0,0]),evaluated=1;
 for(let w=0;w<3;w++){const bw=lower[w][3];if(bw>best*best+1e-5)continue;
 for(let z=0;z<3;z++){const bz=bw+lower[z][2];if(bz>best*best+1e-5)continue;
 for(let y=0;y<3;y++){const by=bz+lower[y][1];if(by>best*best+1e-5)continue;
 for(let x=0;x<3;x++){if(x===1&&y===1&&z===1&&w===1)continue;if(by+lower[x][0]>best*best+1e-5)continue;
 best=Math.min(best,distance([x-1,y-1,z-1,w-1]));evaluated++;
 }}}}
 return {reference,best,evaluated};
}
test('conservative 4D cell bounds preserve every nearest-feature distance',()=>{
 let seed=19381;const rand=()=>{seed=pcg(seed);return seed/4294967296;};
 let examined=0,worst=0;const count=4096;
 for(let i=0;i<count;i++){
  const p=Array.from({length:4},(_,k)=>Math.floor(rand()*200)-100+(i%7===0?[0,1e-8,.99999999,.5][k]:rand()));
  const row=compare(p);assert.equal(row.best,row.reference,'point '+i);examined+=row.evaluated;worst=Math.max(worst,row.evaluated);
 }
 assert.ok(examined<count*81*.4);
 assert.ok(worst<=81);
 console.log(JSON.stringify({points:count,fullSearch:count*81,evaluated:examined,reduction:1-examined/(count*81),worst}));
 for(const shader of [WGSL_CLOUD_NOISE,GLSL_CLOUD_NOISE]){
  assert.match(shader,/best\*best\+1e-5/);
  assert.match(shader,/lower\[x\]\.x/);
 }
});
test('zero-density and fully cut off cells short-circuit before expensive noise',()=>{
 for(const shader of [CLOUD_DENSITY_WGSL,CLOUD_CACHE_GLSL]){
  const body=shader.slice(shader.indexOf('cloudDensity('));
  assert.ok(body.indexOf('densityParam<=0.0||cutoff>=1.0||falloff<=0.0')>=0);
  assert.ok(body.indexOf('densityParam<=0.0||cutoff>=1.0||falloff<=0.0')<body.indexOf('noise4Fbm('));
 }
});
test('power-of-two sky mip centres equal the original four texel box average',()=>{
 const clamp=(v,n)=>Math.max(0,Math.min(n-1,v));
 for(const [w,h] of [[8,4],[4,2],[2,1],[1,1]]){
  const values=Array.from({length:w*h},(_,i)=>Math.sin(i*11+.2)*3+5);
  const at=(x,y)=>values[clamp(y,h)*w+clamp(x,w)];
  const sample=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v;};
  const dw=Math.max(1,w/2),dh=Math.max(1,h/2);
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
   const cx=(x+.5)*w/dw-.5,cy=(y+.5)*h/dh-.5;
   const old=(sample(cx-.5,cy-.5)+sample(cx+.5,cy-.5)+sample(cx-.5,cy+.5)+sample(cx+.5,cy+.5))*.25;
   assert.ok(Math.abs(old-sample(cx,cy))<1e-12);
  }
 }
 assert.equal((SKY_MIP_WGSL.match(/textureSampleLevel\(source,/g)||[]).length,1);
});
