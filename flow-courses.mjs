import {makePhysicalLine,recoveryShelf} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';
import {stageFrame} from './scene-compiler.mjs';

// Distinct course IDs preserve all historical geometry and recording keys.
// Every authored exit in this new wave is physical. Checkpoints are recovery,
// never normal transitions; all routes must be demonstrated with zero portals.
const river=makePhysicalLine([
  {length:2550,width:780,slope:1.25,shape:'helix',curve:-18,drop:490,endWidth:680,endSlope:1.35,bankStart:0,bankEnd:55,entryGrade:.14,exitGrade:.21,split:'Upper terrace'},
  {length:2350,shape:'helix',curve:30,drop:480,endWidth:730,endSlope:1.28,bankEnd:-40,exitGrade:.19,split:'Water garden',checkpoint:true},
  {length:2150,shape:'ribbon',gap:180,height:-65,drop:420,endWidth:590,endSlope:1.48,bankEnd:45,exitGrade:.22,split:'The terrace flight',checkpoint:true},
  {length:2450,shape:'helix',curve:-22,drop:470,endWidth:850,endSlope:1.15,bankEnd:0,exitGrade:.13,split:'Delta',checkpoint:true}
],{origin:[0,3100,0],theme:1});

const cathedral=makePhysicalLine([
  {length:2100,width:820,slope:1.28,shape:'ribbon',drop:370,endWidth:720,endSlope:1.38,bankStart:0,bankEnd:20,entryGrade:.12,exitGrade:.2,split:'Narthex'},
  {length:2200,shape:'helix',curve:22,drop:460,endWidth:650,endSlope:1.5,bankEnd:65,exitGrade:.21,split:'Vault',checkpoint:true},
  {length:1750,shape:'ribbon',gap:220,height:-85,drop:360,endWidth:760,endSlope:1.33,bankEnd:-20,exitGrade:.18,split:'Transept flight',checkpoint:true},
  {length:2200,shape:'helix',curve:-32,drop:430,endWidth:590,endSlope:1.48,bankEnd:-45,exitGrade:.2,split:'Choir',checkpoint:true},
  {length:2200,shape:'ribbon',drop:350,endWidth:940,endSlope:1.14,bankEnd:0,exitGrade:.1,split:'Sanctuary',checkpoint:true}
],{origin:[0,3400,0],theme:0});

const needle=makePhysicalLine([
  {length:1800,width:400,slope:1.45,shape:'helix',curve:-12,drop:330,endWidth:340,endSlope:1.55,bankStart:0,bankEnd:25,entryGrade:.15,exitGrade:.2,split:'Thread'},
  {length:1850,shape:'helix',curve:20,drop:370,endWidth:280,endSlope:1.7,bankEnd:-30,exitGrade:.21,split:'Eye',checkpoint:true},
  {length:1650,shape:'ribbon',drop:350,endWidth:420,endSlope:1.45,bankEnd:30,exitGrade:.19,split:'Stitch',checkpoint:true},
  {length:1900,shape:'helix',curve:-22,drop:370,endWidth:310,endSlope:1.6,bankEnd:-20,exitGrade:.2,split:'Point',checkpoint:true},
  {length:1800,shape:'ribbon',drop:300,endWidth:520,endSlope:1.3,bankEnd:0,exitGrade:.1,split:'Seam',checkpoint:true}
],{origin:[0,2700,0],theme:0});

function buttress(line,index,side,id) {
  const frame=stageFrame(line.stages[index],0,line.stageProperties[index],.65),a=frame.crossYaw*Math.PI/180;
  const edge=side===1?frame.right:frame.left;
  return {...newObject('wall'),id,label:'Nave buttress',material:'stone',x:edge[0]+side*Math.cos(a)*350,y:edge[1]+250,z:edge[2]-side*Math.sin(a)*350,yaw:frame.crossYaw,w:110,h:1800,d:140};
}
const design=(archiveId,intent,count)=>({family:'connected',archiveId,intent,routes:[{name:'Continuous physical line',stages:Array.from({length:count},(_,i)=>i)}]});
export const flowCourses=[
  {version:2,id:'river-terraces-flow',name:'River Terraces · Flow',description:'A connected river valley with two broad banked turns, a terrace-to-terrace flight and a widening downstream release. The whole descent shares one world.',theme:1,launch:640,mode:'standard',...river,
    objects:[recoveryShelf(river,1,{stage:1,t:.75,side:'left',id:'river-terrace-ledge',label:'Terrace recovery'})],
    difficulty:{label:'Flow',speed:3,precision:2,transfers:3,routes:1,recovery:4},featured:true,accent:'#78c5cb',
    challenge:'Carry speed through the terrace flight and widen your line into the delta.',design:design('river-terraces','Physical reinterpretation of the original terrace theme, with an airborne transfer and continuously changing cross-sections.',4)},
  {version:2,id:'cathedral-flow',name:'Cathedral · Flow',description:'One descending cathedral nave: broad entrance, banked vault, open transept flight, turning choir and a wide sanctuary. Read the visible next face instead of relying on a portal.',theme:0,launch:710,mode:'standard',...cathedral,
    objects:[buttress(cathedral,1,-1,'vault-buttress-west'),buttress(cathedral,1,1,'vault-buttress-east'),buttress(cathedral,3,-1,'choir-buttress-west'),buttress(cathedral,3,1,'choir-buttress-east'),recoveryShelf(cathedral,0,{stage:2,t:.72,side:'right',id:'cathedral-gallery',label:'Transept recovery',material:'stone'})],
    difficulty:{label:'Architectural flow',speed:4,precision:2,transfers:3,routes:1,recovery:4},featured:true,accent:'#d5ba90',
    challenge:'Keep the same line through the nave and commit to the visible transept transfer.',design:design('cathedral','Replaces chamber-by-chamber portals with coherent architecture, sweeping turns and a physical gap.',5)},
  {version:2,id:'needle-flow',name:'Needle · Flow',description:'A narrow continuous ribbon that alternates bank and curvature, tightens through the eye and opens briefly before the final precision turn. No reset of momentum between sections.',theme:0,launch:600,mode:'standard',...needle,objects:[],
    difficulty:{label:'Continuous precision',speed:3,precision:4,transfers:2,routes:1,recovery:2},featured:true,accent:'#e7b68f',
    challenge:'Hold a controlled line on changing cross-slopes; the narrowest section is an actual seam, not a portal.',design:design('needle','Reimagines precision as sustained steering and changing width along one uninterrupted descent.',5)}
];
