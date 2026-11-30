import {accelerate,clip,optimalAngle} from './physics.mjs';
import assert from 'node:assert/strict';
assert.deepEqual(accelerate([250,0,0],[0,0,1],30,100),[250,0,30]);
assert.deepEqual(accelerate([250,0,0],[1,0,0],30,100),[250,0,0]);
assert.deepEqual(clip([20,-10,0],[0,1,0]),[20,0,0]);
assert.deepEqual(clip([20,10,0],[0,1,0]),[20,10,0]);
for(const speed of [1,30,250,1000])for(const budget of [1,10,30,90]){const a=optimalAngle(speed,30,budget);const gain=t=>Math.hypot(...accelerate([speed,0,0],[Math.cos(t),0,Math.sin(t)],30,budget));for(let i=0;i<=180;i++)assert.ok(gain(a)+1e-8>=gain(i*Math.PI/180));}
console.log('Physics checks passed');
