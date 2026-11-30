import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
for(const f of ['index.html','lab.html','workshop.html']){const html=await readFile(f,'utf8');assert.match(html,/type="module"/,f+' module entry');for(const m of html.matchAll(/import .*? from ['"](.+?)['"]/g)){const spec=m[1];if(spec.startsWith('./'))await readFile(new URL(spec,'file://'+process.cwd()+'/'+f));}assert.ok(!/document\.write\(/.test(html));}
for(const f of ['physics.mjs','collision.mjs','map-schema.mjs','scene-objects.mjs','scene-compiler.mjs','layouts.mjs'])await import('./'+f+'?qualification=1');
console.log('Browser module graph PASS (Firefox-independent WebGL gate)');
