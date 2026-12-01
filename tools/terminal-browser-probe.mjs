// GPU-independent exact comparison within each browser's numerical runtime.
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {rotateY} from '../collision.mjs';
import {compileCourse,getCourse} from '../courses.mjs';
import {generateStressCourse} from '../course-generator.mjs';
import {createWitnessController,enumerateCourseRoutes} from './witness-controller.mjs';
import {KINEMATIC_SPECIMENS,kinematicSpecimen} from './kinematic-specimens.mjs';
const box=(kind,id,pos,size,extra={})=>({kind,id,pos,size,yaw:0,...extra});
const remotes=()=>Array.from({length:32},(_,i)=>box('finish','remote-'+i,[7000+i*20,5000,7000],[20,20,20]));
function exact(a,b,path='state') {
  if(Object.is(a,b))return;
  if(typeof a!==typeof b||a===null||b===null||typeof a!=='object')throw Error('Exact mismatch at '+path+': '+String(a)+' versus '+String(b));
  if(Array.isArray(a)!==Array.isArray(b))throw Error('Array mismatch at '+path);
  const keys=Object.keys(a),other=Object.keys(b);if(keys.length!==other.length||keys.some((key,i)=>key!==other[i]))throw Error('Keys mismatch at '+path);for(const key of keys)exact(a[key],b[key],path+'.'+key);
}
const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(n=>n.toString(16).padStart(2,'0')).join('');
export async function runTerminalBrowserProbe({referenceURL,inspectionURL,group,specimenFilter=null}) {
  const reference=await import(referenceURL),inspection=await import(inspectionURL);if(reference.PHYSICS_VERSION!==PHYSICS_VERSION)throw Error('Physics identity changed');
  const yieldTurn=()=>new Promise(resolve=>setTimeout(resolve,0)),report={group,specimenFilter,physicsVersion:PHYSICS_VERSION,boundaries:[],kinematics:[],courses:[],stress:[],directQueries:{queries:0,hits:0,omissions:0},comparedTicks:0};
  function pair(scene,options,initial) {
    const a=reference.createSimulation(scene,{...options,trace:true}),b=createSimulation(scene,{...options,trace:true});if(initial){a.setState(initial);b.setState(initial);}exact(b.state,a.state);
    const shape=w=>({keys:Object.keys(w),records:w.records.length,staticRecords:w.staticRecords.length,dynamicRecords:w.dynamicRecords.length,triggers:w.triggers.map(o=>o.id),triangles:w.triangles});exact(shape(b.world),shape(a.world),'world');
    return {a,b,step(input,label){a.step(input);b.step(input);exact(b.state,a.state,label+' tick '+a.state.tick);if(!b.state.position.every(Number.isFinite)||!b.state.velocity.every(Number.isFinite))throw Error('Non-finite state');report.comparedTicks++;}};
  }
  const result=async(label,p)=>({label,ticks:p.a.state.tick,done:p.a.state.done,falls:p.a.state.falls,invalid:p.a.state.invalid,exact:true,finalStateAndTraceSHA256:await digest(p.a.state)});
  if(group==='boundaries') {
    for(const hz of [66,100])for(const center of [[0,100,0],[12000,100,-12000],[900000,100,-900000]])for(const yaw of [0,.000001,45,89.999999,90,137,270,360])for(const offset of [-1e-10,0,1e-10])for(const mode of ['grazing','parallel','inside']) {
      const angle=yaw*Math.PI/180,local=mode==='inside'?[0,0,0]:mode==='parallel'?[50+offset,0,2]:[50+offset,0,20],velocity=rotateY(mode==='parallel'?[0,0,-1e-10*hz]:[0,0,-3500],angle),spawn=rotateY(local,angle).map((v,i)=>v+center[i]);
      const p=pair({objects:[...remotes(),box('finish','target',center,[100,100,2],{yaw})],spawn,yaw:0,killY:-20000},{hz,gravity:0,launch:0},{velocity}),label=[mode,hz,center[0],yaw,offset].join(':');p.step({},label);report.boundaries.push(await result(label,p));
    }
    for(const hz of [66,100])for(const moving of [false,true]) {
      const objects=Array.from({length:64},(_,i)=>box('teleport',i%3?'same-id':'a-first',[0,100,-8],[100,100,2],{dest:[1000+i*20,100,0],arrival:i,velocityPolicy:'rotate',checkpoint:false,...(moving&&i%2?{motion:{type:'rotate',axis:[0,0,0],amplitude:0,period:2,phase:0,rotation:0}}:{})})),p=pair({objects,spawn:[0,100,0],yaw:0,killY:-10000},{hz,gravity:0,launch:3500}),label='coincident:'+hz+':'+moving;p.step({},label);report.boundaries.push(await result(label,p));
    }
  }
  if(group==='kinematics') {
    if(!KINEMATIC_SPECIMENS.includes(specimenFilter))throw Error('Unknown kinematic phase group');
    for(const hz of [66,100])for(const phase of [0,.125,.25,.375,.5,.625,.75,.875])for(const speed of [0,650,1800,3500]) {
      const s=kinematicSpecimen(specimenFilter,{hz,phase,speed}),p=pair({...s.scene,objects:[...s.scene.objects,...remotes()]},s.options,s.initial),label=[specimenFilter,hz,phase,speed].join(':');for(let tick=1;tick<=hz&&!p.a.state.done;tick++)p.step(s.input(tick),label);report.kinematics.push(await result(label,p));if(report.kinematics.length%8===0)await yieldTurn();
    }
  }
  if(group==='courses') {
    const document=getCourse('switchyard');for(const hz of [66,100])for(const route of enumerateCourseRoutes(document).routes) {
      const p=pair(compileCourse(document),{hz}),controller=createWitnessController(document,{route}),label='switchyard:'+hz+':'+route.join('>');
      while(!p.a.state.done&&!p.a.state.falls&&!p.a.state.invalid&&p.a.state.tick<hz*40){const input=controller.input(p.a.state);p.step(input,label);controller.observe(p.a.state);if(p.a.state.tick%128===0)await yieldTurn();}
      if(!p.a.state.done||p.a.state.falls||p.a.state.invalid)throw Error(label+' did not complete clean');report.courses.push(await result(label,p));
    }
  }
  if(group==='stress') {const stress=compileCourse(generateStressCourse('surf-renaissance-001'));for(const hz of [66,100]){const p=pair(stress,{hz}),label='stress:'+hz;for(let tick=0;tick<1000;tick++){const s=p.a.state;p.step({strafe:1,yaw:s.contact==='SURF'?Math.atan2(s.normal[2],-s.normal[0]):s.yaw},label);if(tick%128===127)await yieldTurn();}report.stress.push(await result(label,p));}}
  if(group==='direct') {
    let seed=0x5eaf004;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const terminals=Array.from({length:64},(_,i)=>box('finish','random-'+i,[(random()-.5)*24000,(random()-.5)*24000,(random()-.5)*24000],[i%7===0?1e-8:20+random()*2000,10+random()*1200,1+random()*1500],{yaw:(random()-.5)*720}));
    terminals.push(box('finish','large-bounded',[990000,100,-990000],[1000,1000,1000],{yaw:45}),box('finish','huge-pivot',[0,0,0],[100,100,100],{pivot:[1e15,0,0]}));
    for(let i=0;i<4;i++)terminals.push(box('finish','moving-'+i,[i*200,100,-i*300],[700,400,2],{motion:{type:i%2?'rotate':'oscillate',axis:[1,0,0],amplitude:100,period:1.2,phase:i/8,rotation:360}}));
    const direct=inspection.createSimulation({objects:terminals,spawn:[0,0,0],yaw:0,killY:-20000},{hz:66,gravity:0,launch:0});
    function query(a,b,t0=0,t1=1/66){const candidates=new Set(direct.probeTerminalCandidates(a,b)),hits=direct.probeTerminalSweeps(a,b,t0,t1);report.directQueries.queries++;report.directQueries.hits+=hits.length;for(const o of hits)if(!candidates.has(o))throw Error('Culled exact sweep hit '+o.id);}
    for(let i=0;i<12000;i++) {
      if(i%512===511)await yieldTurn();
      if(i<6000)query([0,1,2].map(()=>(random()-.5)*50000),[0,1,2].map(()=>(random()-.5)*50000));
      else{const o=terminals[i%65],angle=o.yaw*Math.PI/180,sign=i%2?1:-1,p=[o.size[0]/2+((i%3)-1)*1e-10,o.size[1]*(random()-.5),sign*o.size[2]/2],a=rotateY(p,angle).map((v,j)=>v+o.pos[j]),b=rotateY([p[0],p[1],p[2]+(i%5===0?1e-10:-sign*10000)],angle).map((v,j)=>v+o.pos[j]);query(a,b);}
    }
    query([2e6,0,0],[-2e6,0,0]);query([990000,100,-995000],[990000,100,-985000]);report.directQueries.note='Current-source inspection copy adds read-only private query hooks only. Normal production is used for all per-tick comparisons.';
  }
  report.status='PASS';return report;
}
