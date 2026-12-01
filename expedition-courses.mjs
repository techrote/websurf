import {makePhysicalLine,recoveryShelf} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';

const arcs=[
  {curve:90,radius:2300,drop:400,width:615,endWidth:540,slope:1.18,endSlope:1.3,bankEnd:45,entryGrade:.06,exitGrade:.11,split:'Dawn gallery'},
  {curve:110,radius:2100,drop:450,endWidth:450,endSlope:1.52,bankEnd:-35,exitGrade:.12,split:'Azimuth'},
  {curve:95,radius:2250,drop:390,endWidth:570,endSlope:1.25,bankEnd:55,exitGrade:.095,split:'The high arc',checkpoint:true},
  {curve:65,radius:2400,drop:310,endWidth:480,endSlope:1.42,bankEnd:0,exitGrade:.105,split:'Upper meridian'},
  {length:2600,shape:'wave',gap:300,height:-70,drop:240,endWidth:637.5,endSlope:1.2,bankEnd:20,exitGrade:.09,waveHeight:35,frequency:1,split:'Sky bridge',checkpoint:true},
  {curve:110,radius:2100,drop:425,endWidth:465,endSlope:1.5,bankEnd:-50,exitGrade:.115,split:'Lens ring'},
  {curve:100,radius:2200,drop:390,endWidth:420,endSlope:1.62,bankEnd:35,exitGrade:.105,split:'The lower nave',checkpoint:true},
  {curve:85,radius:2200,drop:355,endWidth:585,endSlope:1.26,bankEnd:-25,exitGrade:.095,split:'Return bearing'},
  {curve:65,radius:2300,drop:295,endWidth:525,endSlope:1.35,bankEnd:0,exitGrade:.09,split:'Last orbit',checkpoint:true},
  {length:2700,shape:'ribbon',drop:230,endWidth:750,endSlope:1.05,bankEnd:0,exitGrade:.04,split:'Horizon'},
].map(({radius,curve,...spec})=>({...spec,...(curve?{shape:'helix',curve,length:radius*Math.abs(curve)*Math.PI/180}:{}),bankStart:undefined}));
arcs[0].bankStart=0;
const line=makePhysicalLine(arcs,{origin:[0,7600,0],theme:0});

/** Original long-line content, qualified with ordinary inputs at both rates.
 * Its shared vertical space remains an owner readability/feel assessment. */
export const expeditionCourses=[{
  version:2,id:'meridian',name:'Meridian Observatory',theme:0,mode:'standard',launch:680,killY:1800,
  description:'Two immense orbits and a long open bridge descend through an observatory. Ten changing faces share one physical route, with one deliberate airborne transfer and wide recovery galleries.',
  ...line,
  objects:[
    {...newObject('wall'),id:'meridian-axis-upper',label:'Observatory axis',material:'stone',x:2300,y:5700,z:0,w:140,h:4600,d:140},
    recoveryShelf(line,0,{stage:2,t:.68,side:'left',id:'meridian-high-gallery',label:'High recovery gallery',material:'gold',width:600,length:1000}),
    recoveryShelf(line,0,{stage:5,t:.58,side:'right',id:'meridian-lens-gallery',label:'Lens recovery gallery',material:'tile',width:520,length:900}),
    recoveryShelf(line,0,{stage:8,t:.72,side:'left',id:'meridian-last-gallery',label:'Last recovery gallery',material:'stone',width:600,length:1100}),
  ],
  difficulty:{label:'Long-line expedition',speed:4,precision:3,transfers:4,routes:1,recovery:4},featured:true,accent:'#e0c38b',
  challenge:'Keep one line through both orbits, read the sky-bridge transfer, and preserve momentum through the narrowing lower nave. Checkpoint recovery is practice; the broad physical galleries remain part of the world.',
  design:{family:'connected',intent:'Sustained momentum, shared vertical space and evolving profiles over a longer original route. No portal routing.',routes:[{name:'The meridian descent',stages:Array.from({length:10},(_,i)=>i)}]},
}];
