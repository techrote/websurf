// One-time provenance tool for the v3 → v4 terminal-boundary correction.
// It refuses to regenerate this historical fixture under another movement model.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {courses,getCourse,compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {createWitnessController,enumerateCourseRoutes} from './witness-controller.mjs';
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
assert.equal(PHYSICS_VERSION,'websurf-surf-renaissance-3','Historical reference capture requires the original v3 solver');
const reference={physicsVersion:PHYSICS_VERSION,captured:new Date().toISOString(),scope:'Frozen ordinary v3 controller inputs and observed states before the v4 terminal-boundary correction. Not an import-compatible replay for another physics version.',sourceSHA256:{},specimens:[]};
for(const path of ['physics.mjs','collision.mjs','simulation.mjs','route-guidance.mjs','tools/witness-controller.mjs'])reference.sourceSHA256[path]=hash(await readFile(path,'utf8'));
function record(document,hz,requestedRoute=null){
  const compiled=compileCourse(document),sim=createSimulation(compiled,{hz,trace:true}),controller=createWitnessController(document,requestedRoute?{route:requestedRoute}:{}),runs=[],checkpoints=[],events=[],inputsHash=createHash('sha256');let lastKey='';
  for(let tick=0;tick<hz*80&&!sim.state.done&&!sim.state.invalid&&!sim.state.falls;tick++) {
    const requested=controller.input(sim.state),input=[requested.forward??0,requested.strafe??0,!!requested.jump,requested.yaw??sim.state.yaw,requested.pitch??sim.state.pitch],key=JSON.stringify(input);inputsHash.update(key+'\n');
    if(key===lastKey)runs.at(-1)[5]++;else{runs.push([...input,1]);lastKey=key;}
    sim.step({forward:input[0],strafe:input[1],jump:input[2],yaw:input[3],pitch:input[4]});controller.observe(sim.state);events.push(...sim.state.events);
    if(sim.state.tick%50===0||sim.state.done||sim.state.events.some(event=>event.type==='teleport')){const {trace,...state}=sim.state;checkpoints.push(structuredClone(state));}
  }
  assert.ok(sim.state.done&&!sim.state.invalid&&!sim.state.falls&&!sim.state.assisted,document.id+' '+hz+' Hz clean reference');
  const result={course:document.id,hz,requestedRoute,route:controller.route,controller:controller.policy,parameters:controller.parameters,documentSHA256:hash(document),compiledGeometrySHA256:hash(compiled),ticks:sim.state.tick,seconds:sim.state.time,inputSHA256:inputsHash.digest('hex'),inputRuns:runs,checkpoints,events};reference.specimens.push(result);return result.route;
}
for(const entry of courses){const document=getCourse(entry.id),routes=enumerateCourseRoutes(document).routes;for(const hz of [66,100]){const primary=record(document,hz);for(const route of routes)if(JSON.stringify(route)!==JSON.stringify(primary))record(document,hz,route);}}
await mkdir('tests/fixtures',{recursive:true});await writeFile('tests/fixtures/movement-v3-reference.json',JSON.stringify(reference)+'\n');console.log('Captured',reference.specimens.length,'frozen v3 witnesses across',courses.length,'courses');
