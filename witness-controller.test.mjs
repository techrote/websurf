import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getCourse} from './courses.mjs';
import {createWitnessController,enumerateCourseRoutes} from './tools/witness-controller.mjs';
import {createRoutePursuit} from './tools/route-pursuit.mjs';
import {connectedCourses} from './connected-courses.mjs';
const stage=links=>[0,0,0,0,1000,400,1.5,links];

test('route inventories terminate on cycles and report truncated branch expansion',()=>{
  const cyclic={stages:[stage([1]),stage([0,2]),stage([])]},result=enumerateCourseRoutes(cyclic);assert.deepEqual(result.routes,[[0,1,2]]);assert.equal(result.cycles,1);assert.equal(result.truncated,false);
  const branching={stages:[stage([1,2]),stage([3,4]),stage([3,4]),stage([]),stage([])]};assert.equal(enumerateCourseRoutes(branching).routes.length,4);assert.equal(enumerateCourseRoutes(branching,{limit:2}).truncated,true);assert.equal(enumerateCourseRoutes(branching,{limit:4}).truncated,false);assert.throws(()=>enumerateCourseRoutes(branching,{limit:0}));
});
test('branch witnesses emit ordinary finite inputs without changing inspected state',()=>{
  const course=getCourse('tenfold-junction'),controller=createWitnessController(course,{route:[0,2,3]}),state=Object.freeze({position:Object.freeze([-84,500,-500]),velocity:Object.freeze([25,-10,-650]),normal:Object.freeze([-.8,.6,0]),contact:'SURF',yaw:0,pitch:0,tick:40,events:Object.freeze([])}),before=structuredClone(state),input=controller.input(state);assert.deepEqual(state,before);assert.equal(input.forward,1);assert.ok(Number.isFinite(input.yaw));assert.ok(Object.keys(input).every(key=>['forward','strafe','jump','yaw','pitch'].includes(key)));assert.throws(()=>createWitnessController(course,{route:[0,3]}));assert.throws(()=>createWitnessController(course,{lookahead:Infinity}));
});
test('observed physical stage progression follows topology and ignores incidental crossings',()=>{
  const course=getCourse('tenfold-junction'),controller=createWitnessController(course,{route:[0,2,3]});controller.observe({trace:{contacts:[{id:'stage:3:ramp:1'}]},events:[]});assert.deepEqual(controller.route,[0]);controller.observe({trace:{contacts:[{id:'stage:0:ramp:1'}]},events:[{type:'teleport',targetStage:2}]});assert.deepEqual(controller.route,[0,2]);controller.observe({trace:{contacts:[{id:'stage:3:ramp:1'},{id:'stage:2:ramp:1'}]},events:[]});assert.deepEqual(controller.route,[0,2,3]);const copy=controller.route;copy.push(99);assert.deepEqual(controller.route,[0,2,3]);
});
test('physical pursuit keeps view along momentum and only emits ordinary immutable-state inputs',()=>{
  const document=connectedCourses.find(c=>c.id==='spiral-atrium'),route=document.design.routes[0].stages,controller=createWitnessController(document),state=Object.freeze({position:Object.freeze([-104,3800,-40]),velocity:Object.freeze([120,-80,-750]),normal:Object.freeze([-.8,.6,0]),contact:'SURF',yaw:0,pitch:0,tick:40,events:Object.freeze([])}),before=structuredClone(state),input=controller.input(state);
  assert.deepEqual(state,before);assert.equal(controller.policy,'physical-route-air-strafe');assert.equal(controller.parameters.lookahead,800);assert.equal(input.yaw,Math.atan2(-120,750));assert.ok([-1,0,1].includes(input.strafe));assert.deepEqual(Object.keys(input).sort(),['strafe','yaw']);assert.throws(()=>createRoutePursuit(document,[0,3]));assert.throws(()=>createRoutePursuit(document,route,{side:0}));assert.throws(()=>createRoutePursuit(document,route,{lookaheadTime:Infinity}));
});
