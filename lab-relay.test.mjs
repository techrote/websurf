import assert from 'node:assert/strict';
import {experimentalCourses} from './experimental-courses.mjs';
import {diagnoseCourse,validateDocument} from './map-schema.mjs';
import {compileCourse} from './courses.mjs';
import {qualifySpringwell} from './tools/lab-relay-witness.mjs';

const document=experimentalCourses.find(course=>course.id==='springwell');
validateDocument(document);assert.equal(document.mode,'lab');assert.equal(document.design.requiredMechanic,'bounce');
const check=diagnoseCourse(document);assert.equal(check.valid,true);assert.equal(check.stats.joinedSeams,2);assert.equal(check.stats.moving,0);assert.equal(check.stats.triangles,448);
assert.deepEqual(compileCourse(document),compileCourse(JSON.parse(JSON.stringify(document))),'normal schema serialization keeps the relay intact');
for(const hz of [66,100])qualifySpringwell(document,hz);
console.log('LAB relay PASS: single bounce, above-surface elevated entry, every stage/split, exact input replay, and unchanged-geometry grip control at both tick rates.');
