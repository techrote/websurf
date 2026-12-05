import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {getCourse,courses,compileCourse} from './courses.mjs';
import {GRAND_PORTFOLIO_IDS,GRAND_PORTFOLIO_GUIDES,makeGrandPortfolioCourse,inspectGrandPortfolio} from './xenoscape-grand-portfolio.mjs';
import {getXenoscapeCourseVisuals,grandLandmarkClearance,grandLandscapeEnvelope,validateXenoscapeVisuals} from './xenoscape-course-visuals.mjs';
import {courseGuidanceOptions} from './route-guidance.mjs';
const expected={
 'amber-switchbacks':['c79036d7350dafbc8af563065ae2d9f36ac061105d2bbb036edc36e26c2743be',52,195757.51949093124],
 'prismatic-longwater':['fee7afca22aea49b9e9fd3c1f2864d6b071f2322ba94f580fdcc4f790ac647e9',64,233630.08580125685],
 'celestial-escarpment':['bc905b31f0a9f582f1250ee88742c96f3953f9612390e2b5d2f0ffc5d088ce08',46,178394.68763785943]
};
test('new courses retain the exact qualified research geometry and guide',()=>{
 assert.equal(courses.length,48);
 for(const id of GRAND_PORTFOLIO_IDS){
  const doc=getCourse(id),[sha,stages,length]=expected[id],facts=inspectGrandPortfolio(doc);
  assert.deepEqual(doc,makeGrandPortfolioCourse(id));assert.equal(createHash('sha256').update(JSON.stringify(doc)).digest('hex'),sha);
  assert.equal(doc.stages.length,stages);assert.equal(facts.length,length);assert.equal(facts.valid,true);assert.deepEqual(facts.warnings,[]);assert.equal(facts.portals,0);
  assert.deepEqual(courseGuidanceOptions(doc,doc.design.routes[0].stages),GRAND_PORTFOLIO_GUIDES[id]);
 }
});
test('new landmarks have conservative 64-unit horizontal clearance from every actual surf face',()=>{
 for(const id of GRAND_PORTFOLIO_IDS){
  const doc=getCourse(id),sidecar=validateXenoscapeVisuals(getXenoscapeCourseVisuals(id)),clear=grandLandmarkClearance(doc);
  assert.ok(sidecar.landmarks.length>=50&&sidecar.landmarks.length<=160,id+' count '+sidecar.landmarks.length);
  const envelope=grandLandscapeEnvelope(doc);
  assert.ok(sidecar.landmarks.every(l=>l.type==='fractured-basin'?l.position[1]+l.size[1]*.5<=envelope.killY-950:clear(l)),id+' visual-only exclusion');
  assert.ok(sidecar.landmarks.every(l=>l.colliding===false));
  assert.ok(new Set(sidecar.landmarks.map(l=>l.type)).size>=3);
  assert.ok(!clear({position:doc.stages[0].slice(0,3),size:[100,100,100],yaw:0}));
  assert.ok(!compileCourse(doc).objects.some(o=>o.id.includes('landmark')));
  console.log(JSON.stringify({id,landmarks:sidecar.landmarks.length,types:[...new Set(sidecar.landmarks.map(l=>l.type))],margin:64}));
 }
});
