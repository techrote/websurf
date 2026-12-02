import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {rotateY} from './collision.mjs';
import {createTerminalPrototype} from './tools/terminal-broadphase-prototype.mjs';
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const remotes=()=>Array.from({length:32},(_,i)=>box('finish','remote-'+i,[7000+i*20,5000,7000],[20,20,20]));
test('static terminal pruning retains exact v4 grazing, inside, moving and duplicate-ID semantics',async()=>{
  const reference=await createTerminalPrototype({observe:false,minStatic:8});
  try {
    assert.equal(PHYSICS_VERSION,reference.referencePhysicsVersion);
    function check(scene,hz,velocity,label) {
      const a=reference.referenceCreateSimulation(scene,{hz,gravity:0,launch:0,trace:true}),b=createSimulation(scene,{hz,gravity:0,launch:0,trace:true});a.setState({velocity});b.setState({velocity});a.step();b.step();assert.deepEqual(b.state,a.state,label);assert.deepEqual(Object.keys(b.world),Object.keys(a.world));assert.deepEqual(b.world.triggers.map(o=>o.id),a.world.triggers.map(o=>o.id));
    }
    for(const hz of [66,100])for(const yaw of [0,45,89.999999,137,270])for(const offset of [-1e-10,0,1e-10])for(const inside of [false,true]) {
      const angle=yaw*Math.PI/180,center=[12000,100,-12000],local=inside?[0,0,0]:[50+offset,0,20],spawn=rotateY(local,angle).map((v,i)=>v+center[i]);
      check({objects:[...remotes(),box('finish','target',center,[100,100,2],{yaw})],spawn,yaw:0,killY:-20000},hz,rotateY([0,0,-3500],angle),'grazing/inside '+[hz,yaw,offset,inside]);
    }
    for(const hz of [66,100])for(const moving of [false,true]) {
      const objects=Array.from({length:32},(_,i)=>box('teleport',i%3?'same-id':'a-first',[0,100,-8],[100,100,2],{dest:[1000+i*20,100,0],arrival:i,velocityPolicy:'rotate',checkpoint:false,...(moving&&i%2?{motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:2,phase:0,rotation:0}}:{})}));
      check({objects,spawn:[0,100,0],yaw:0,killY:-20000},hz,[0,0,-3500],'coincident mixed/static '+hz+' '+moving);
      const target=box('teleport','moving-target',[0,100,-30],[400,200,2],{dest:[1000,100,0],arrival:90,velocityPolicy:'rotate',checkpoint:false,motion:{type:'rotate',axis:[1,0,0],amplitude:30,period:2,phase:.125,rotation:360}});
      check({objects:[...remotes(),target],spawn:[0,100,0],yaw:0,killY:-20000},hz,[0,0,-3500],'rotating translated terminal '+hz);
      check({objects:[...remotes(),box('finish','huge-pivot',[0,100,-8],[100,100,2],{pivot:[1e15,0,0]})],spawn:[0,100,0],yaw:0,killY:-20000},hz,[0,0,-3500],'unconditional unsupported pivot '+hz);
    }
  }finally{await reference.dispose();}
});
