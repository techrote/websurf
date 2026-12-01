import {makePhysicalLine,recoveryShelf,surfacePlacement} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';

const approach=makePhysicalLine([
  {length:2400,width:750,slope:1.3,shape:'ribbon',drop:900,endWidth:650,endSlope:1.4,bankStart:0,bankEnd:0,entryGrade:.15,exitGrade:.35,split:'The drop',checkpoint:true},
],{origin:[0,2400,0],theme:4});
const release=makePhysicalLine([
  {length:2800,width:950,slope:1.15,shape:'ribbon',drop:350,endWidth:700,endSlope:1.4,bankStart:0,bankEnd:30,entryGrade:.08,exitGrade:.2,split:'The return',checkpoint:true},
  {length:2200,shape:'helix',curve:35,drop:420,endWidth:650,endSlope:1.5,bankEnd:-35,exitGrade:.2,split:'Spring garden',checkpoint:true},
  {length:2000,shape:'helix',curve:-25,drop:350,endWidth:900,endSlope:1.15,bankEnd:0,exitGrade:.12,split:'Out of the well',checkpoint:true},
],{origin:[0,1200,-6400],theme:4});
const line={
  stages:[approach.stages[0],...release.stages.map(stage=>[...stage.slice(0,7),stage[7].map(index=>index+1)])],
  stageProperties:[approach.stageProperties[0],...release.stageProperties],
};
line.stages[0][7]=[1];
const boost=surfacePlacement(approach.stages[0],approach.stageProperties[0],4,{t:.68,across:.25,above:80});

/** LAB content uses the same schema and renderer as the normal course catalog.
 * Its mechanism witness and geometry-preserving control are separately tested. */
export const experimentalCourses=[{
  version:2,id:'springwell',name:'Springwell · LAB',theme:4,mode:'lab',launch:650,killY:-1800,
  description:'LAB: convert a deep descent into one high return. A broad bounce receiver lifts the line back to an elevated surf entry, followed by two matched physical seams.',
  ...line,objects:[
    {...newObject('booster'),id:'springwell-approach',label:'Approach pulse',material:'gold',x:boost.position[0],y:boost.position[1],z:boost.position[2],w:900,h:650,d:700,strength:650,direction:[0,0,-1]},
    {...newObject('floor'),id:'springwell-bounce',label:'Bounce receiver',material:'violet',surface:'bounce',x:0,y:-50,z:-3500,w:2000,h:100,d:2100},
    {...newObject('floor'),id:'springwell-left-rim',label:'Low settling rim',material:'tile',surface:'grip',x:-1160,y:-70,z:-3500,w:300,h:100,d:2100},
    {...newObject('floor'),id:'springwell-right-rim',label:'Low settling rim',material:'tile',surface:'grip',x:1160,y:-70,z:-3500,w:300,h:100,d:2100},
    recoveryShelf(line,4,{stage:2,t:.65,side:'left',id:'springwell-garden-ledge',label:'Garden recovery ledge',material:'gold',width:450,length:700}),
  ],
  difficulty:{label:'LAB · momentum relay',speed:4,precision:3,transfers:5,routes:1,recovery:3},accent:'#c5a0ef',
  challenge:'Read the deep violet receiver before leaving the approach. Retain horizontal momentum through the bounce and meet the raised return from above. Checkpoint recovery remains assisted.',
  design:{family:'experimental',requiredMechanic:'bounce',intent:'One consequential vertical momentum transfer with a broad receiver and a readable connected release.',routes:[{name:'Spring relay',stages:[0,1,2,3]}],control:'Keep all geometry and inputs fixed, change only the receiver from bounce to grip, and compare the bounded witness. This demonstrates the mechanism in that specimen, not global impossibility.'},
}];
