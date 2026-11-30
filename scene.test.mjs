import assert from 'node:assert/strict';
import {layouts} from './layouts.mjs';
import {validate} from './map-schema.mjs';
import {newObject,validateObjects} from './scene-objects.mjs';
import {compileScene} from './scene-compiler.mjs';
for(const [i,stages] of layouts.entries()){validate(stages);const scene=compileScene(stages,i);assert.equal(scene.objects.filter(o=>o.kind==='finish').length,1);assert.equal(scene.objects.filter(o=>o.kind==='teleport').length,stages.reduce((n,s)=>n+s[7].length,0));assert.equal(scene.objects.filter(o=>o.kind==='ramp').length,stages.length*2);for(const o of scene.objects){if(o.triangles)for(const t of o.triangles)assert.ok(t.flat().every(Number.isFinite));else assert.ok(o.pos.every(Number.isFinite)&&o.size.every(n=>n>0));}assert.deepEqual(scene,compileScene(JSON.parse(JSON.stringify(stages)),i));}
const o=newObject('ramp');o.bend=100;validateObjects([o]);assert.equal(compileScene(layouts[0],0,[o]).objects.at(-1).triangles.length,32);
assert.throws(()=>validateObjects([{...o,w:-1}]));assert.throws(()=>validate([[0,0,0,0,1000,400,1.5,[0]]]));
console.log('Scene compiler checks passed');
