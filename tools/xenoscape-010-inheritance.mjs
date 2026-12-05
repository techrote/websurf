import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {courses,getCourse} from '../courses.mjs';
import {XENOSCAPE_PRESETS} from '../xenoscape-catalogue.mjs';
import {XENOSCAPE_COURSE_VISUALS,GRAND_LANDSCAPE_TYPES} from '../xenoscape-course-visuals.mjs';
const root=path.resolve(process.argv[2]),baseline=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(baseline,'f7fc0dfd80d52cf03594c5a06cc86ae1bd74426c');
const oldCourses=await import(pathToFileURL(path.join(root,'courses.mjs')).href),oldCatalogue=await import(pathToFileURL(path.join(root,'xenoscape-catalogue.mjs')).href),oldVisuals=await import(pathToFileURL(path.join(root,'xenoscape-course-visuals.mjs')).href);
const docs=courses.map(c=>getCourse(c.id));assert.equal(docs.length,48);assert.deepEqual(docs,oldCourses.courses.map(c=>oldCourses.getCourse(c.id)));
assert.equal(XENOSCAPE_PRESETS.length,30);assert.deepEqual(XENOSCAPE_PRESETS,oldCatalogue.XENOSCAPE_PRESETS);
const ids=['open-valley-descent','amber-switchbacks','prismatic-longwater','celestial-escarpment'];let unchanged=0;const changed=[];
for(const [id,before] of Object.entries(oldVisuals.XENOSCAPE_COURSE_VISUALS)){
 const after=XENOSCAPE_COURSE_VISUALS[id];
 if(!ids.includes(id)){assert.deepEqual(after,before);unchanged++;continue;}
 assert.deepEqual({...after,landmarks:after.landmarks.slice(0,before.landmarks.length)},before);
 const added=after.landmarks.slice(before.landmarks.length);assert.equal(added.length,15);assert.ok(added.every(l=>GRAND_LANDSCAPE_TYPES.includes(l.type)&&l.colliding===false));changed.push({id,retainedLandmarks:before.landmarks.length,addedLandmarks:added.length});
}
assert.equal(unchanged,10);assert.equal(changed.length,4);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const evidence={status:'PASS',baseline,candidate,courses:48,presets:30,unchangedSidecars:unchanged,changed,courseSHA256:hash(docs),presetSHA256:hash(XENOSCAPE_PRESETS)};
await mkdir('artifacts/xenoscape-010-landscape',{recursive:true});await writeFile('artifacts/xenoscape-010-landscape/inheritance.json',JSON.stringify(evidence,null,2)+'\n');console.log('LANDSCAPE_INHERITANCE',JSON.stringify(evidence));
