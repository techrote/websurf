import {makePhysicalLine,recoveryShelf} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';
import {stageFrame} from './scene-compiler.mjs';

// Original channel line with cloud input/replay witnesses and renderer review
// at 66/100 Hz. Owner movement feel remains pending. The ridge/channel handoff
// is deliberately airborne: those cross sections do not share a complete seam.
const line=makePhysicalLine([
  {length:2200,width:680,slope:1.35,shape:'ribbon',drop:580,endWidth:620,endSlope:1.5,bankStart:0,bankEnd:0,entryGrade:.16,exitGrade:.28,split:'Headwater ridge'},
  {length:2200,width:840,slope:1.7,shape:'bowl',bend:154,gap:240,height:-712.8,matchProfile:false,matchGrade:false,drop:460,endWidth:760,endSlope:1.8,bankStart:0,bankEnd:45,entryGrade:.2,exitGrade:.22,split:'The spill',checkpoint:true},
  {length:2200,shape:'bowl',bend:-154,drop:500,endWidth:650,endSlope:1.9,bankEnd:-45,exitGrade:.23,split:'High water',checkpoint:true},
  {length:2200,shape:'bowl',bend:154,drop:500,endWidth:850,endSlope:1.65,bankEnd:30,exitGrade:.2,split:'The raceway',checkpoint:true},
  {length:1800,shape:'bowl',bend:-126,drop:330,endWidth:960,endSlope:1.55,bankEnd:0,exitGrade:.14,split:'Low basin',checkpoint:true},
],{origin:[0,3500,0],theme:1});
const end=stageFrame(line.stages.at(-1),1,line.stageProperties.at(-1),1);
const basin={...newObject('floor'),id:'spillway-terminal-basin',label:'Terminal basin',material:'tile',surface:'grip',x:end.center[0],y:end.center[1]-50,z:end.center[2]-350,yaw:end.crossYaw,w:2200,h:60,d:900};

export const spillwayCourse={
  version:2,id:'spillway',name:'Spillway',theme:1,mode:'standard',launch:860,
  description:'A descending ridge spills into a broad U-channel. Three matched channel seams carry alternating bends and tapered walls into the low basin. The steeper walls preserve surf contact; the shallow trough provides grounded recovery and a short slowing catch before the finish.',
  ...line,
  objects:[
    recoveryShelf(line,1,{stage:2,t:.74,side:'right',width:400,length:720,id:'spillway-high-water-ledge',label:'High-water recovery ledge',material:'stone'}),
    recoveryShelf(line,1,{stage:3,t:.65,side:'left',width:380,length:680,id:'spillway-raceway-ledge',label:'Raceway recovery ledge',material:'stone'}),
    basin,
  ],
  difficulty:{label:'Channel wall transfer',speed:4,precision:3,transfers:3,routes:1,recovery:4},accent:'#80d0df',
  challenge:'Enter the channel from above and carry a line on its steeper wall. The trough and outer grip ledges offer physical recovery at a time cost; checkpoint resets remain assisted.',
  design:{family:'channel',disposition:'promote',qualification:'Ordinary-input physical-route, split and exact-replay witnesses plus actual Chromium rendering at 66/100 Hz. Owner movement feel and device performance remain pending.',intent:'Standard surf physics in a concave cross section: one deliberate ridge-to-channel flight and three matched U-profile seams. No portals, altered gravity, boosters or moving obstacles.',routes:[{name:'The spillway',stages:[0,1,2,3,4]}]},
};

export const spillwayCourses=[spillwayCourse];
