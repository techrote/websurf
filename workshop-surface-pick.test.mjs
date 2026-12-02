import assert from 'node:assert/strict';
import {courses,compileCourse,getCourse} from './courses.mjs';
import {newObject} from './scene-objects.mjs';
import {stageAttachmentFromHit,MAX_PICK_DEVIATION} from './workshop-surface-pick.mjs';

const weighted=(triangle,weights)=>[0,1,2].map(axis=>triangle.reduce((sum,point,i)=>sum+point[axis]*weights[i],0));
let specimens=0,boundedRejections=0,maximumDeviation=0;
for(const course of courses) {
  const document=getCourse(course.id),before=JSON.stringify(document);
  for(const source of compileCourse(document).objects.filter(object=>object.stage!==undefined&&object.kind==='ramp')) {
    for(const index of new Set([0,Math.floor(source.triangles.length/2),source.triangles.length-1])) {
      for(const weights of [[1,0,0],[0,1,0],[0,0,1],[.2,.3,.5]]) {
        const point=weighted(source.triangles[index],weights);let pick;
        try{pick=stageAttachmentFromHit(document,source,index,point,{height:185,yawOffset:-17});}
        catch(error){if(/12000-unit/.test(error.message)&&point.some((value,axis)=>Math.abs(value+(axis===1?185:0))>=12000-MAX_PICK_DEVIATION)){boundedRejections++;continue;}throw error;}
        assert.equal(pick.anchor.stage,source.stage);assert.equal(pick.anchor.side,Number(source.id.split(':').at(-1)));
        assert.ok(pick.anchor.t>=0&&pick.anchor.t<=1&&pick.anchor.across>=0&&pick.anchor.across<=1);
        assert.equal(pick.anchor.height,185);assert.equal(pick.anchor.yawOffset,-17);assert.ok(pick.deviation<=MAX_PICK_DEVIATION);
        if(weights.includes(1))assert.ok(pick.deviation<1e-7,'actual triangle vertices resolve to the exact profile');
        else {
          const rendered=source.triangles[index].map(vertex=>vertex.map((value,axis)=>source.pivot[axis]+Math.fround(value-source.pivot[axis])));
          const floatPick=stageAttachmentFromHit(document,source,index,weighted(rendered,weights),{height:185,yawOffset:-17});
          assert.ok(Math.abs(floatPick.anchor.t-pick.anchor.t)<1e-5&&Math.abs(floatPick.anchor.across-pick.anchor.across)<1e-5,'Float32 render-buffer hits retain the intended profile coordinates');
        }
        maximumDeviation=Math.max(maximumDeviation,pick.deviation);specimens++;
      }
    }
  }
  assert.equal(JSON.stringify(document),before,'picking changes no document or history');
}

const document=getCourse('loom'),source=compileCourse(document).objects.find(object=>object.id==='stage:0:ramp:1'),index=12,point=weighted(source.triangles[index],[.2,.3,.5]);
assert.throws(()=>stageAttachmentFromHit(document,{...source,kind:'wall'},index,point),/stage face/);
assert.throws(()=>stageAttachmentFromHit(document,{...source,object:0},index,point),/stage face/);
assert.throws(()=>stageAttachmentFromHit(document,source,source.triangles.length,point),/triangle/);
assert.throws(()=>stageAttachmentFromHit(document,source,index,[point[0],point[1]+100,point[2]]),/visible stage triangle/);
assert.throws(()=>stageAttachmentFromHit(document,source,index,[NaN,0,0]),/point/);
assert.throws(()=>stageAttachmentFromHit(document,source,index,point,{height:2001}),/height/);
const changed=structuredClone(document);changed.stages[0][0]+=50;
assert.throws(()=>stageAttachmentFromHit(changed,source,index,point),/changed during placement/);
const coarse={version:2,theme:0,stages:[[0,2000,0,0,2600,450,1.2,[]]],stageProperties:[{shape:'helix',curve:120,segments:1,scenery:false}],objects:[newObject('wall')]};
const coarseSource=compileCourse(coarse).objects.find(object=>object.id==='stage:0:ramp:1');
assert.throws(()=>stageAttachmentFromHit(coarse,coarseSource,0,weighted(coarseSource.triangles[0],[.3,.3,.4])),/coarsely segmented/);
console.log(`Surface picking PASS: ${specimens} actual compiled triangle specimens, ${boundedRejections} coordinate-bound rejections, exact vertices, bounded inverse coordinates, stale/nonstage rejection and coarse-mesh guard. Maximum sampled profile deviation ${maximumDeviation.toFixed(3)} units.`);
