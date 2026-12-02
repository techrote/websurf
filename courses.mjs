import {layouts} from './layouts.mjs';
import {newObject} from './scene-objects.mjs';
import {compileScene} from './scene-compiler.mjs';
import {validateDocument} from './map-schema.mjs';
import {connectedCourses} from './connected-courses.mjs';
import {experimentalCourses} from './experimental-courses.mjs';
import {expeditionCourses} from './expedition-courses.mjs';
import {spillwayCourses} from './spillway-courses.mjs';
import {flowCourses} from './flow-courses.mjs';
import {junctionFlowCourses} from './junction-flow-courses.mjs';
import {canyonExpeditions} from './canyon-expeditions.mjs';
import {xenoscapeExpeditions} from './xenoscape-expeditions.mjs';
import {courseFlowSummary} from './course-flow.mjs';

const stage=(x,y,z,yaw,d,w,slope,links)=>[x,y,z,yaw,d,w,slope,links].map(v=>typeof v==='number'&&v===0?0:v);
const obj=(kind,id,values)=>({...newObject(kind),id,...values});
const motion=(axis,amplitude,period,rotation=0,type='oscillate',phase=0)=>({type,axis,amplitude,period,phase,rotation});
const profile=(label,speed,precision,transfers,routes,recovery)=>({label,speed,precision,transfers,routes,recovery});
const docs=[];
function add(id,name,description,theme,launch,stages,stageProperties,objects=[],extra={}) {
  docs.push({version:2,id,name,description,theme,launch,mode:'standard',stages,stageProperties,objects,difficulty:profile('Intermediate',2,2,2,1,3),...extra});
}

// The original nine retain their indices, geometry, gaps and launch speeds.
for(const c of [
  {id:'training-ridge',name:'Training ridge',count:1,length:5000,gap:0,drop:0,width:900,slope:1.15,launch:450},
  {id:'canyon',name:'Canyon',count:8,length:1250,gap:200,drop:240,width:420,slope:1.5,launch:650},
  {id:'velocity',name:'Velocity',count:6,length:2000,gap:350,drop:350,width:600,slope:1.7,launch:950}
]) {
  const stages=Array.from({length:c.count},(_,i)=>stage(0,600-i*c.drop,-i*(c.length+c.gap),0,c.length,c.width,c.slope,i<c.count-1?[i+1]:[]));
  add(c.id,c.name,'Original reference course. Fixed-tick movement, physical gaps and an uninterrupted line.',0,c.launch,stages,stages.map(()=>({scenery:false,bend:0,bank:0,linkMode:'physical',finishDepth:200})),[],{legacy:true,spawn:[-c.width*.2,600-c.width*.2*c.slope+72,-40],yaw:0,killY:-3200,difficulty:profile(c.count===1?'Reference':'Intermediate',c.count===1?1:3,1,2,1,2)});
}
const originals=[['tenfold-junction','Tenfold Junction',650],['river-terraces','River Terraces',600],['garden-descent','Garden Descent',500],['machine-drop','Machine Drop',800],['fruit-chambers','Fruit Chambers',600],['vegetable-foundry','Vegetable Foundry',650]];
originals.forEach(([id,name,launch],theme)=>add(id,name,'Original authored course with linked stages and the established theme.',theme,launch,structuredClone(layouts[theme]),[],[],{legacy:true}));

add('glass-river','Glass River','A generous flowing descent. Four long ribbons, three physical transfers, broad recovery lanes and a clear turquoise line.',1,650,
  [stage(0,1900,0,0,3000,680,1.28,[1]),stage(0,950,-3350,0,3000,650,1.3,[2]),stage(0,0,-6700,0,3000,620,1.35,[3]),stage(0,-950,-10050,0,3000,720,1.2,[])],
  [260,-320,220,-180].map((bend,i)=>({shape:'ribbon',bend,bank:i%2?-65:65,drop:480,scenery:false,split:['The source','Meander','Whitewater','Estuary'][i],checkpoint:i>0,linkMode:'physical',finishDepth:240})),
  [obj('floor','river-recovery',{x:920,y:-1900,z:-11300,w:600,h:60,d:2200,material:'glass',surface:'grip'})],
  {featured:true,difficulty:profile('Flow',3,1,3,1,4),accent:'#78c5cb',challenge:'Preserve momentum across the three unlinked gaps.'});

add('cathedral','Cathedral','Five suspended chambers descend through an enormous stone nave. Read the next arch, settle on the face and commit to the long line.',0,760,
  [stage(0,3400,0,0,3200,780,1.4,[1]),stage(-3300,1900,-3400,35,2800,650,1.55,[2]),stage(3200,500,-5500,-40,3000,720,1.5,[3]),stage(-2500,-900,-8300,25,2600,600,1.6,[4]),stage(0,-2300,-11000,0,2800,800,1.35,[])],
  [{shape:'ribbon',bend:150,drop:350},{shape:'ramp',bank:90,drop:500},{shape:'wave',waveHeight:45,frequency:1,drop:500},{shape:'ribbon',bend:-260,drop:600},{shape:'ribbon',bend:180,drop:300}].map((p,i)=>({...p,split:['Narthex','Vault','Choir','Bellfall','Sanctuary'][i],checkpoint:i>0,ceiling:false})),
  [obj('wall','nave-west',{x:-1250,y:2300,z:-1700,w:150,h:2800,d:150,material:'stone'}),obj('wall','nave-east',{x:1250,y:2300,z:-1700,w:150,h:2800,d:150,material:'stone'}),obj('ceiling','high-arch',{x:0,y:4300,z:-1700,w:2650,h:130,d:180,material:'gold'})],
  {featured:true,difficulty:profile('Expedition',4,2,3,1,4),accent:'#d5ba90',challenge:'Clear the five chambers without checkpoint recovery.'});

add('switchyard','Switchyard','Two branching junctions. Wide outer routes offer room to steer; the central express paths trade width for directional boosts.',3,700,
  [stage(0,1800,0,0,2100,650,1.45,[1,2]),stage(-2200,900,-2600,35,2600,650,1.45,[3]),stage(2000,1000,-2400,-35,1600,230,1.65,[3]),stage(0,100,-5400,0,2300,600,1.5,[4,5]),stage(-2600,-700,-7900,40,2400,520,1.45,[6]),stage(2500,-650,-7800,-45,1400,200,1.7,[6]),stage(0,-1700,-10500,0,2700,720,1.4,[])],
  Array.from({length:7},(_,i)=>({shape:i===1||i===4?'ribbon':'ramp',bend:i===1?300:i===4?-220:0,drop:200,split:['Dispatch','Outer loop','Express','Exchange','Freight','Needle link','Terminus'][i],checkpoint:[1,3,6].includes(i),boosters:[2,5].includes(i),ceiling:false})),[],
  {difficulty:profile('Routes',4,3,3,5,4),accent:'#b8d2db',challenge:'Compare both routes at each junction; split histories follow the route actually taken.'});

add('momentum-garden','Momentum Garden','A terraced route-choice study. Sweeping low lines and sharper upper branches return to the same central garden.',2,600,
  [stage(0,1600,0,0,2200,660,1.45,[1,2]),stage(-2600,800,-2700,35,2700,700,1.4,[3]),stage(2100,1000,-2500,-35,1700,320,1.65,[3]),stage(0,-150,-5500,0,2900,620,1.35,[4]),stage(0,-1200,-8900,0,3100,780,1.25,[])],
  [180,-320,80,270,-220].map((bend,i)=>({shape:i===3?'wave':'ribbon',bend,bank:45,drop:350,waveHeight:45,frequency:1,split:['Seed','Long way','High way','Canopy','Clearing'][i],checkpoint:i>0,scenery:false,linkMode:i===3?'physical':'teleport'})),
  [obj('booster','high-way-impulse',{x:2250,y:700,z:-2900,yaw:-35,w:600,h:650,d:160,strength:1100,material:'gold'}),obj('floor','garden-rest',{x:1000,y:-1000,z:-6900,w:500,h:60,d:800,material:'tile',surface:'grip'})],
  {difficulty:profile('Flow + routes',3,2,3,3,4),accent:'#a6bf83',challenge:'Use geometry and route choice to carry speed into the final physical transfer.'});

add('helix','Helix','Four broad banked arcs wind down an open atrium. Follow the tangent through the curve; each exit aligns you with the next descending turn.',4,760,
  [stage(0,2800,0,0,4400,460,1.5,[1]),stage(-2400,1500,-3000,55,4300,440,1.55,[2]),stage(2200,200,-5800,-50,4500,480,1.45,[3]),stage(0,-1400,-8500,0,4300,520,1.4,[])],
  [155,-160,175,-135].map((curve,i)=>({shape:'helix',curve,drop:850,bank:100,scenery:false,split:['First orbit','Counterturn','The long arc','Release'][i],checkpoint:i>0,finishDepth:260})),[],
  {featured:true,difficulty:profile('Technical',4,3,4,1,3),accent:'#bc9ae2',challenge:'Stay on the curved face through the full arc. This is original WebSurf geometry, not Source conformance.'});

add('needle','Needle','A compact precision chain. Narrow faces, gentle bends and deliberate arrival angles reward controlled air strafing.',0,570,
  [stage(0,1500,0,0,1600,190,1.6,[1]),stage(-1300,850,-2100,25,1700,150,1.7,[2]),stage(1200,150,-4200,-30,1600,125,1.8,[3]),stage(-1000,-550,-6200,20,1800,145,1.65,[4]),stage(0,-1300,-8400,0,2100,200,1.5,[])],
  [0,80,-70,60,0].map((bend,i)=>({shape:'ribbon',bend,drop:180,scenery:false,split:['Thread','Eye','Point','Stitch','Seam'][i],checkpoint:i===2,finishDepth:180})),[],
  {difficulty:profile('Expert precision',3,5,4,1,2),accent:'#e7b68f',challenge:'Complete a clean run; checkpoint recovery is practice and remains assisted.'});

const foundryStages=[stage(0,2200,0,0,2600,580,1.5,[1]),stage(-2400,1200,-3100,30,2500,540,1.5,[2]),stage(2400,100,-6000,-30,2700,580,1.45,[3]),stage(0,-1100,-9000,0,3000,650,1.4,[])];
add('foundry-ii','Foundry II','Moving gates sweep across the surf line. Choose a face, read the cycle and use the static recovery routes between machines.',3,720,foundryStages,
  foundryStages.map((_,i)=>({shape:'ribbon',bend:i%2?150:-150,drop:300,boosters:false,split:['Feed','Press','Rotor','Outflow'][i],checkpoint:i>0,ceiling:false})),
  [obj('wall','sliding-gate',{x:0,y:1860,z:-1250,w:130,h:500,d:100,material:'gold',motion:motion([1,0,0],620,5)}),
   obj('wall','press-head',{x:-2940,y:1000,z:-4300,yaw:30,w:600,h:90,d:120,material:'metal',motion:motion([0,1,0],240,6)}),
   obj('wall','rotor',{x:2820,y:-180,z:-7200,yaw:-30,w:850,h:70,d:85,material:'gold',motion:motion([0,0,0],0,12,360,'rotate')}),
   obj('floor','lift',{x:1000,y:-1850,z:-10200,w:440,h:60,d:500,material:'tile',surface:'grip',motion:motion([0,1,0],200,7)}),
   obj('booster','moving-boost',{x:0,y:-1500,z:-10800,w:500,h:500,d:120,material:'gold',strength:900,motion:motion([1,0,0],300,8)})],
  {featured:true,difficulty:profile('Machinery',4,3,3,2,4),accent:'#e9ad65',challenge:'All machinery is tick-driven. Restarts return every mechanism to its recorded phase.'});

add('tidal-bowl','Tidal Bowl · LAB','Curved cross sections and a low-gravity chamber make a slower experimental descent. Surface experiments are isolated from standard competition.',1,580,
  [stage(0,1800,0,0,3000,650,1.2,[1]),stage(-1800,650,-3600,25,2800,620,1.3,[2]),stage(0,-700,-7200,0,3500,720,1.2,[])],
  [0,1,2].map(i=>({shape:'bowl',drop:420,bend:i===1?-160:120,bank:35,scenery:false,split:['Tide pool','Suspension','Return'][i],checkpoint:i>0})),
  [obj('gravity','low-tide',{x:0,y:1350,z:-1500,w:1600,h:1600,d:1800,gravityScale:.35,material:'violet'}),obj('floor','spring-bank',{x:950,y:500,z:-2100,w:420,h:50,d:700,surface:'bounce',material:'gold'})],
  {mode:'lab',difficulty:profile('LAB',2,2,3,1,4),accent:'#99cae5',challenge:'Inspect the curved normals and gravity-zone transitions in the Physics Laboratory.'});

add('pendulum','Pendulum · LAB','Wave faces, oscillating side ribbons and one rotating transfer form an experimental movement playground with a stable main route.',5,680,
  [stage(0,1900,0,0,2600,640,1.45,[1]),stage(-2300,800,-3200,25,2800,600,1.45,[2]),stage(1800,-400,-6500,-20,3200,680,1.4,[])],
  [0,1,2].map(i=>({shape:'wave',waveHeight:70,frequency:1,drop:350,bend:i%2?-150:150,scenery:false,split:['Pulse','Pendulum','Resolve'][i],checkpoint:i>0})),
  [obj('ribbon','moving-face',{x:-1000,y:1300,z:-500,w:350,d:1600,slope:1.4,bend:120,drop:200,material:'violet',motion:motion([1,0,0],170,7,8)}),
   obj('ramp','turning-face',{x:1100,y:1050,z:-1400,w:360,d:1000,slope:1.5,material:'gold',motion:motion([0,0,0],0,24,360,'rotate')}),
   obj('floor','ice-ledger',{x:1000,y:-1400,z:-7900,w:600,h:50,d:1100,surface:'ice',material:'glass'})],
  {mode:'lab',difficulty:profile('LAB machinery',3,3,4,2,3),accent:'#d09ad2',challenge:'The side structures are experimental. The main surf route remains static.'});

// New portfolios append only; the original eighteen catalog indices are stable.
docs.push(...connectedCourses,...experimentalCourses,...expeditionCourses,...spillwayCourses,...flowCourses,...junctionFlowCourses,...canyonExpeditions,...xenoscapeExpeditions);
// Presentation classification only; never rewrite the archived course documents.
export const courses=docs.map((d,index)=>{const flow=courseFlowSummary(d);return {id:d.id,index,name:d.name,description:d.description,theme:d.theme,launch:d.launch,mode:d.mode,difficulty:structuredClone(d.difficulty),legacy:!!d.legacy,featured:!!d.featured&&flow.portalFree&&d.mode!=='lab',portalArchive:!flow.portalFree,flow,environment:d.environment,accent:d.accent,challenge:d.challenge};});
export function getCourse(idOrIndex=0) {
  const d=typeof idOrIndex==='number'?docs[idOrIndex]:docs.find(d=>d.id===idOrIndex);
  if(!d) throw Error('Unknown course: '+idOrIndex);
  return structuredClone(d);
}
export function compileCourse(idOrDocument=0) {
  const d=typeof idOrDocument==='object'?idOrDocument:getCourse(idOrDocument);
  validateDocument(d);
  return {...compileScene(d.stages,d.theme,d.objects||[],d),id:d.id||'workshop',name:d.name||'Workshop course',launch:d.launch??650,mode:d.mode||'standard',difficulty:d.difficulty,splitPolicy:'route'};
}
