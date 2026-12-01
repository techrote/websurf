import {makePhysicalLine,recoveryShelf,surfacePlacement} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';
import {stageFrame} from './scene-compiler.mjs';

const loom=makePhysicalLine([
  {length:2300,width:760,slope:1.2,shape:'helix',curve:25,drop:420,endWidth:680,endSlope:1.3,bankStart:0,bankEnd:55,entryGrade:.1,exitGrade:.18,split:'Warp'},
  {length:2400,shape:'helix',curve:-45,drop:500,endWidth:520,endSlope:1.5,bankEnd:-55,exitGrade:.22,split:'The shuttle',checkpoint:true},
  {length:2200,shape:'helix',curve:35,drop:450,endWidth:820,endSlope:1.22,bankEnd:25,exitGrade:.16,split:'Open weave',checkpoint:true},
  {length:2300,shape:'helix',curve:-15,drop:470,endWidth:600,endSlope:1.42,bankEnd:-30,exitGrade:.19,split:'Selvedge',checkpoint:true},
  {length:2600,shape:'ribbon',drop:420,endWidth:900,endSlope:1.12,bankEnd:0,exitGrade:.1,split:'Release',checkpoint:true},
],{origin:[0,3100,0],theme:1});

const arcLength=1700*110*Math.PI/180;
const atrium=makePhysicalLine([
  {length:arcLength,width:520,slope:1.45,shape:'helix',curve:110,drop:650,endWidth:460,endSlope:1.6,bankStart:0,bankEnd:80,entryGrade:.16,exitGrade:.2,split:'Upper gallery'},
  {length:arcLength,shape:'helix',curve:110,drop:650,endWidth:430,endSlope:1.65,bankEnd:-40,exitGrade:.22,split:'The crossing',checkpoint:true},
  {length:arcLength,shape:'helix',curve:110,drop:650,endWidth:560,endSlope:1.4,bankEnd:60,exitGrade:.18,split:'Lower gallery',checkpoint:true},
  {length:arcLength,shape:'helix',curve:110,drop:650,endWidth:500,endSlope:1.5,bankEnd:0,exitGrade:.19,split:'Underpass',checkpoint:true},
  {length:2300,shape:'ribbon',drop:420,endWidth:850,endSlope:1.2,bankEnd:0,exitGrade:.1,split:'Daylight',checkpoint:true},
],{origin:[0,3900,0],theme:4});

const braidApproach=makePhysicalLine([{length:2300,width:900,slope:1.25,shape:'ribbon',drop:600,endWidth:880,endSlope:1.3,bankStart:0,bankEnd:0,entryGrade:.18,exitGrade:.28,split:'Choose a face'}],{origin:[0,3000,0],theme:2});
const braidFinish=makePhysicalLine([
  {length:1800,width:950,slope:1.18,shape:'ribbon',drop:400,endWidth:780,endSlope:1.3,bankStart:0,bankEnd:25,entryGrade:.2,exitGrade:.24,split:'The braid',checkpoint:true},
  {length:2200,shape:'helix',curve:25,drop:450,endWidth:900,endSlope:1.15,bankEnd:0,exitGrade:.13,split:'Common ground',checkpoint:true},
],{origin:[0,1050,-6440],theme:2});
const braid={
  stages:[braidApproach.stages[0],[-420,1830,-2440,0,3800,560,1.4,[3]],[420,1830,-2440,0,3300,210,1.7,[3]],...braidFinish.stages.map(stage=>[...stage.slice(0,7),stage[7].map(index=>index+3)])],
  stageProperties:[braidApproach.stageProperties[0],
    {shape:'ribbon',bend:-400,bank:0,drop:620,endWidth:640,endSlope:1.3,bankStart:0,bankEnd:-25,entryGrade:.28,exitGrade:.2,scenery:false,linkMode:'physical',split:'The outer braid',checkpoint:true},
    {shape:'ribbon',bend:0,bank:0,drop:620,endWidth:180,endSlope:1.75,bankStart:0,bankEnd:0,entryGrade:.28,exitGrade:.22,scenery:false,linkMode:'physical',split:'Express thread',checkpoint:true},...braidFinish.stageProperties],
};
braid.stages[0][7]=[1,2];

const counterweight=makePhysicalLine([
  {length:2000,width:700,slope:1.35,shape:'helix',curve:-20,drop:380,endWidth:620,endSlope:1.45,bankStart:0,bankEnd:40,entryGrade:.16,exitGrade:.22,split:'Feed'},
  {length:2400,shape:'helix',curve:35,drop:480,endWidth:560,endSlope:1.55,bankEnd:-30,exitGrade:.2,split:'Counterweight',checkpoint:true},
  {length:1600,shape:'ribbon',gap:260,height:-100,drop:320,endWidth:460,endSlope:1.7,bankEnd:20,exitGrade:.22,split:'The moving bridge',checkpoint:true},
  {length:2400,shape:'helix',curve:-25,drop:500,endWidth:700,endSlope:1.35,bankEnd:0,exitGrade:.19,split:'Flywheel',checkpoint:true},
  {length:2200,shape:'ribbon',drop:400,endWidth:850,endSlope:1.2,bankEnd:0,exitGrade:.12,split:'Outflow',checkpoint:true},
],{origin:[0,3200,0],theme:3});
const machineryMotion=(axis,amplitude,period,rotation=0,type='oscillate',phase=0)=>({type,axis,amplitude,period,phase,rotation});
const gateFrame=stageFrame(counterweight.stages[1],3,counterweight.stageProperties[1],.45),gateAngle=gateFrame.crossYaw*Math.PI/180;
const rotor=surfacePlacement(counterweight.stages[3],counterweight.stageProperties[3],3,{t:.52,across:0,above:-220});
const bridgeExit=stageFrame(counterweight.stages[1],3,counterweight.stageProperties[1],1),bridgeEntry=stageFrame(counterweight.stages[2],3,counterweight.stageProperties[2],0);
const lift=recoveryShelf(counterweight,3,{stage:1,t:.82,side:'left',id:'counterweight-lift',label:'Counterweight recovery lift',width:420,length:650,material:'tile'});
lift.motion=machineryMotion([0,1,0],95,7,0,'oscillate',.2);
const boost=surfacePlacement(counterweight.stages[4],counterweight.stageProperties[4],3,{t:.4,across:.3,above:90}),boostAngle=boost.yaw*Math.PI/180;
const counterweightObjects=[
  {...newObject('wall'),id:'counterweight-slide',label:'Sliding counterweight',material:'gold',x:gateFrame.center[0],y:gateFrame.center[1]-250,z:gateFrame.center[2],yaw:gateFrame.crossYaw,w:100,h:640,d:90,motion:machineryMotion([Math.cos(gateAngle),0,-Math.sin(gateAngle)],520,5.5,0,'oscillate',.15)},
  lift,
  {...newObject('ribbon'),id:'counterweight-bridge',label:'Oscillating transfer face',material:'metal',x:bridgeExit.center[0],y:bridgeExit.center[1],z:bridgeExit.center[2],yaw:bridgeExit.crossYaw,w:bridgeExit.width,d:260,slope:bridgeExit.slope,endWidth:bridgeEntry.width,endSlope:bridgeEntry.slope,bankStart:bridgeExit.bank,bankEnd:bridgeEntry.bank,drop:bridgeExit.center[1]-bridgeEntry.center[1],entryGrade:bridgeExit.grade,exitGrade:bridgeEntry.grade,motion:machineryMotion([0,1,0],35,6,0,'oscillate',.125)},
  {...newObject('wall'),id:'counterweight-flywheel',label:'Flywheel sweep',material:'gold',x:rotor.position[0],y:rotor.position[1],z:rotor.position[2],yaw:rotor.yaw,w:1100,h:70,d:90,motion:machineryMotion([0,0,0],0,12,360,'rotate')},
  {...newObject('booster'),id:'counterweight-pulse',label:'Outflow pulse',material:'gold',x:boost.position[0],y:boost.position[1],z:boost.position[2],yaw:boost.yaw,w:450,h:450,d:160,strength:650,motion:machineryMotion([Math.cos(boostAngle),0,-Math.sin(boostAngle)],250,8)},
  recoveryShelf(counterweight,3,{stage:3,t:.75,side:'right',id:'counterweight-static-ledge',label:'Static recovery ledge',width:460,length:850,material:'stone'}),
];

export const connectedCourses=[{
  version:2,id:'loom',name:'Loom',description:'Five broad ribbons weave through gentle turns as width, slope and banking change continuously. Four matched physical seams preserve one uninterrupted descent.',theme:1,launch:640,mode:'standard',
  ...loom,objects:[recoveryShelf(loom,1,{stage:1,t:.78,side:'right',id:'loom-shuttle-ledger',label:'Shuttle recovery'}),recoveryShelf(loom,1,{stage:3,t:.72,side:'left',id:'loom-selvedge-ledger',label:'Selvedge recovery'})],
  difficulty:{label:'Connected flow',speed:3,precision:2,transfers:2,routes:1,recovery:4},featured:true,accent:'#81d5d8',
  challenge:'Carry a clean line through all four matched seams. The broad recovery ledges are physical geometry; checkpoint recovery remains assisted.',
  design:{family:'connected',intent:'Width, cross-slope, bank and downhill grade evolve along a single physical line.',routes:[{name:'The continuous weave',stages:[0,1,2,3,4]}]},
},{
  version:2,id:'spiral-atrium',name:'Spiral Atrium',description:'A continuous 440-degree descent circles one open atrium, crossing beneath its earlier line before releasing into daylight. Width and bank change while every section meets physically.',theme:4,launch:750,mode:'standard',
  ...atrium,objects:[{...newObject('wall'),id:'atrium-axis',label:'Atrium axis',material:'gold',x:1700,y:2200,z:0,w:140,h:4200,d:140},recoveryShelf(atrium,4,{stage:1,t:.6,side:'left',id:'atrium-inner-ledger',label:'Inner gallery ledge',material:'gold'}),recoveryShelf(atrium,4,{stage:3,t:.65,side:'right',id:'atrium-outer-ledger',label:'Outer gallery ledge',material:'tile'})],
  difficulty:{label:'Continuous technical',speed:4,precision:3,transfers:4,routes:2,recovery:3},featured:true,accent:'#c7acee',
  challenge:'Hold a coherent tangent through the full coil and exit under the opening line without using checkpoint recovery.',
  design:{family:'connected',intent:'Shared vertical space and sustained turning, with four exact profile joins and a broad release.',routes:[{name:'Gallery spiral',stages:[0,1,2,3,4]}]},
},{
  version:2,id:'braid-junction',name:'Braid Junction',description:'Choose a broad meandering outer face or a narrow boosted express line. Both routes fly into a generous shared receiver and leave through one continuous turning release.',theme:2,launch:700,mode:'standard',
  ...braid,objects:[recoveryShelf(braid,2,{stage:1,t:.72,side:'left',id:'braid-outer-terrace',label:'Outer recovery terrace',width:500,length:900,material:'tile'}),{...newObject('booster'),id:'braid-express-boost',label:'Express momentum',material:'gold',x:420,y:1300,z:-4590,w:460,h:700,d:280,strength:1150,direction:[0,.04,-1]},{...newObject('floor'),id:'braid-low-deck',label:'Low recovery deck',material:'stone',surface:'grip',x:0,y:200,z:-6600,w:2300,h:60,d:1800}],
  difficulty:{label:'Physical route choice',speed:4,precision:4,transfers:4,routes:4,recovery:4},featured:true,accent:'#a9ce83',
  challenge:'Compare the broad outer braid with the narrow express thread. The express receiver needs retained speed; a lower deck gives misses room to recover physically.',
  design:{family:'connected',intent:'A visible physical fork and convergence: width and flight distance provide the risk/reward, with no portal routing.',routes:[{name:'Outer braid',stages:[0,1,3,4]},{name:'Express thread',stages:[0,2,3,4]}]},
},{
  version:2,id:'counterweight',name:'Counterweight',description:'A connected industrial descent with a sliding counterweight, an oscillating transfer face and a flywheel sweep. Read the cycle, choose a face, and carry momentum through the one open transfer.',theme:3,launch:720,mode:'standard',
  ...counterweight,objects:counterweightObjects,difficulty:{label:'Connected machinery',speed:4,precision:3,transfers:4,routes:2,recovery:4},featured:true,accent:'#edbc76',
  challenge:'Clear the machine line cleanly. The moving transfer face occupies the left side of the gap; the open flight and static main ramps remain readable alternatives.',
  design:{family:'connected',intent:'Deterministic moving machinery intersects meaningful surf lines, with a low lift and static ledge for physical recovery.',routes:[{name:'Machine line',stages:[0,1,2,3,4]}]},
}];
