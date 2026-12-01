import {makePhysicalLine,recoveryShelf,surfacePlacement} from './course-construction.mjs';
import {newObject} from './scene-objects.mjs';
import {stageFrame} from './scene-compiler.mjs';

// Two independent physical forks. The shallow Exchange permits cross-yard
// steering rather than forcing a player to stay on the initial side.
const ribbon=(split,drop,endWidth,endSlope=1.35,bankStart=0,bankEnd=0,entryGrade=.2,exitGrade=.2)=>({shape:'ribbon',bend:0,bank:0,drop,endWidth,endSlope,bankStart,bankEnd,entryGrade,exitGrade,split,checkpoint:true,scenery:false,linkMode:'physical',finishDepth:220});
const wall=(id,label,x,y,z,w,h,d,material='metal')=>({...newObject('wall'),id,label,x,y,z,w,h,d,material});
const switchyard={
  stages:[[0,3100,0,0,2100,900,1.25,[1,2]],[-420,2010,-2250,0,2450,500,1.4,[3]],[420,2010,-2250,0,2200,240,1.65,[3]],[0,1240,-4900,0,2200,980,.9,[4,5]],[-420,180,-7250,0,2250,500,1.4,[6]],[420,180,-7250,0,2000,240,1.65,[6]],[0,-650,-9750,0,2200,1050,1.15,[]]],
  stageProperties:[
    ribbon('Dispatch',500,880,1.3,0,0,.18,.27),
    {...ribbon('Outer freight',490,560,1.3,0,-20,.25,.2),bend:-240},
    ribbon('Express',490,220,1.7,0,0,.25,.22),
    ribbon('Exchange',500,980,.9,0,0,.2,.24),
    {...ribbon('High freight',440,560,1.3,0,20,.25,.2),bend:-220},
    ribbon('Needle track',440,200,1.7,0,0,.25,.22),
    ribbon('Terminus',380,1050,1.2,0,0,.2,.1)
  ],
  objects:[
    wall('dispatch-mast-west','Dispatch signal mast',-1750,2300,-1650,120,1800,120,'metal'),
    wall('dispatch-mast-east','Dispatch signal mast',1750,2300,-1650,120,1800,120,'gold'),
    wall('exchange-mast-west','Exchange signal mast',-1750,1100,-5700,150,1900,150,'gold'),
    wall('exchange-mast-east','Exchange signal mast',1750,1100,-5700,150,1900,150,'metal'),
    wall('terminus-mast-west','Terminus support',-1800,-650,-10200,180,1800,180,'stone'),
    wall('terminus-mast-east','Terminus support',1800,-650,-10200,180,1800,180,'stone')
  ]
};

// Ten stages in all, with two joined viaducts and a five-stage common descent.
// Different branch length/width and the open receiver provide a meaningful
// route decision without discontinuous movement.
const approach=makePhysicalLine([{length:2300,width:900,slope:1.25,shape:'ribbon',drop:600,endWidth:880,endSlope:1.3,bankStart:0,bankEnd:0,entryGrade:.18,exitGrade:.28,split:'Junction tower'}],{origin:[0,3400,0],theme:0});
const left=makePhysicalLine([
  {length:1900,width:560,slope:1.4,shape:'ribbon',bend:-120,drop:310,endWidth:600,endSlope:1.35,bankStart:0,bankEnd:-20,entryGrade:.28,exitGrade:.22,split:'Outer viaduct',checkpoint:true},
  {length:1900,shape:'ribbon',bend:0,drop:310,endWidth:640,endSlope:1.3,bankEnd:-25,exitGrade:.2,split:'Lower gallery',checkpoint:true}
],{origin:[-420,2230,-2440],theme:0});
const right=makePhysicalLine([
  {length:1650,width:210,slope:1.7,shape:'ribbon',drop:310,endWidth:200,endSlope:1.72,bankStart:0,bankEnd:0,entryGrade:.28,exitGrade:.22,split:'Express viaduct',checkpoint:true},
  {length:1650,shape:'ribbon',drop:310,endWidth:180,endSlope:1.75,bankEnd:0,exitGrade:.22,split:'Upper gallery',checkpoint:true}
],{origin:[420,2230,-2440],theme:0});
const descent=makePhysicalLine([
  {length:1650,width:1050,slope:1.18,shape:'ribbon',drop:370,endWidth:840,endSlope:1.3,bankStart:0,bankEnd:25,entryGrade:.2,exitGrade:.24,split:'Confluence',checkpoint:true},
  {length:1250,shape:'helix',curve:20,drop:270,endWidth:650,endSlope:1.48,bankEnd:40,exitGrade:.2,split:'Turntable',checkpoint:true},
  {length:1250,shape:'helix',curve:-22,drop:270,endWidth:720,endSlope:1.36,bankEnd:-25,exitGrade:.2,split:'Return arc',checkpoint:true},
  {length:1000,shape:'ribbon',drop:190,endWidth:800,endSlope:1.3,bankEnd:20,exitGrade:.16,split:'Gatehouse',checkpoint:true},
  {length:1200,shape:'ribbon',drop:190,endWidth:980,endSlope:1.15,bankEnd:0,exitGrade:.1,split:'Horizon',checkpoint:true}
],{origin:[0,1450,-6440],theme:0});
const tenfold={
  stages:[...approach.stages,left.stages[0],right.stages[0],left.stages[1],right.stages[1],...descent.stages].map(s=>[...s]),
  stageProperties:[...approach.stageProperties,left.stageProperties[0],right.stageProperties[0],left.stageProperties[1],right.stageProperties[1],...descent.stageProperties],
  objects:[
    wall('viaduct-west-upper','Viaduct tower',-1700,2200,-3300,210,2800,190,'stone'),
    wall('viaduct-east-upper','Viaduct tower',1700,2200,-3300,210,2800,190,'stone'),
    wall('viaduct-west-lower','Gallery tower',-1700,1500,-5300,210,2800,190,'stone'),
    wall('viaduct-east-lower','Gallery tower',1700,1500,-5300,210,2800,190,'stone'),
    wall('receiver-west','Confluence pier',-1650,1400,-6900,200,2600,200,'stone'),
    wall('receiver-east','Confluence pier',1650,1400,-6900,200,2600,200,'stone'),
    {...newObject('ceiling'),id:'receiver-arch',label:'Confluence arch',material:'gold',x:0,y:2700,z:-6900,w:3300,h:100,d:180}
  ]
};
[[1,2],[3],[4],[5],[5],[6],[7],[8],[9],[]].forEach((links,i)=>tenfold.stages[i][7]=links);

// Machinery remains deterministic kinematic geometry in the actual world.
// The moving hazards occupy one side of the line; the opposite face provides
// a physically readable choice, not a reset or scripted invulnerability.
const foundry=makePhysicalLine([
  {length:2050,width:800,slope:1.33,shape:'helix',curve:15,drop:420,endWidth:700,endSlope:1.45,bankStart:0,bankEnd:30,entryGrade:.16,exitGrade:.22,split:'Intake'},
  {length:1800,shape:'ribbon',drop:360,endWidth:690,endSlope:1.42,bankEnd:0,exitGrade:.2,split:'Press hall',checkpoint:true},
  {length:2200,shape:'helix',curve:-25,gap:210,height:-80,drop:460,endWidth:590,endSlope:1.52,bankEnd:-35,exitGrade:.22,split:'Transfer bridge',checkpoint:true},
  {length:2100,shape:'helix',curve:25,drop:430,endWidth:760,endSlope:1.32,bankEnd:40,exitGrade:.2,split:'Rotor hall',checkpoint:true},
  {length:2200,shape:'ribbon',drop:360,endWidth:900,endSlope:1.2,bankEnd:0,exitGrade:.12,split:'Outflow',checkpoint:true}
],{origin:[0,3500,0],theme:3});
const motion=(axis,amplitude,period,rotation=0,type='oscillate',phase=0)=>({type,axis,amplitude,period,rotation,phase});
function onFoundryFace(kind,id,stage,t,across,side,above,extra) {
  const {position,yaw}=surfacePlacement(foundry.stages[stage],foundry.stageProperties[stage],3,{t,across,side,above});
  return {...newObject(kind),id,x:position[0],y:position[1],z:position[2],yaw,...extra};
}
const gateYaw=stageFrame(foundry.stages[0],3,foundry.stageProperties[0],.65).crossYaw*Math.PI/180;
const foundryObjects=[
  onFoundryFace('wall','feed-gate',0,.65,.60,-1,160,{label:'Feed gate',material:'gold',w:115,h:480,d:120,motion:motion([Math.cos(gateYaw),0,-Math.sin(gateYaw)],260,5.8,0,'oscillate',.2)}),
  onFoundryFace('wall','press-head',1,.58,.55,-1,200,{label:'Vertical press',material:'metal',w:520,h:100,d:180,motion:motion([0,1,0],210,6.4,0,'oscillate',.1)}),
  onFoundryFace('wall','rotor',3,.5,.62,-1,70,{label:'Rotor sweep',material:'gold',w:780,h:65,d:100,motion:motion([0,0,0],0,10,360,'rotate',.2)}),
  {...recoveryShelf(foundry,3,{stage:1,t:.78,side:'right',id:'press-lift',label:'Press recovery lift',width:460,length:700,material:'metal'}),motion:motion([0,1,0],100,7)},
  recoveryShelf(foundry,3,{stage:3,t:.76,side:'left',id:'rotor-gallery',label:'Recovery gallery',width:420,length:720,material:'tile'})
];
const route=(name,stages)=>({name,stages});
export const junctionFlowCourses=[
  {version:2,id:'switchyard-flow',name:'Switchyard · Flow',theme:3,launch:700,mode:'standard',...switchyard,
    description:'Two physical rail-yard forks connected by a broad, shallower exchange. Choose freight or express at dispatch, change sides if desired, and choose a second line before a shared terminus.',
    difficulty:{label:'Physical junctions',speed:3,precision:4,transfers:4,routes:5,recovery:4},featured:true,accent:'#b8d2db',
    challenge:'Try all four combinations. A change of side in the exchange is a real steering manoeuvre, not a teleport.',
    design:{family:'connected',archiveId:'switchyard',intent:'Two independent physical decisions; a lower-slope central exchange makes cross-yard steering possible.',routes:[
      route('Freight → high freight',[0,1,3,4,6]),route('Freight → needle',[0,1,3,5,6]),route('Express → high freight',[0,2,3,4,6]),route('Express → needle',[0,2,3,5,6])
    ]}},
  {version:2,id:'tenfold-junction-flow',name:'Tenfold Junction · Flow',theme:0,launch:650,mode:'standard',...tenfold,
    description:'Ten architectural sections span parallel viaducts, a long open convergence and a banked lower descent. The broad outer route and narrow express route each contain two physically connected faces.',
    difficulty:{label:'Architectural branching',speed:4,precision:4,transfers:4,routes:4,recovery:3},featured:true,accent:'#d5ba90',
    challenge:'Compare the two viaducts and their different landing distances into the shared confluence. Retain speed through the lower turning galleries.',
    design:{family:'connected',archiveId:'tenfold-junction',intent:'Ten sections with two multi-section physical viaducts, architectural supports and a five-section shared release.',routes:[
      route('Outer viaduct',[0,1,3,5,6,7,8,9]),route('Express viaduct',[0,2,4,5,6,7,8,9])
    ]}},
  {version:2,id:'foundry-ii-flow',name:'Foundry II · Flow',theme:3,launch:720,mode:'standard',...foundry,objects:foundryObjects,
    description:'A single industrial line moves through the feed gate, reciprocating press, physical transfer, rotor hall and outflow. Four actual moving colliders offer timing choices and a recovery lift.',
    difficulty:{label:'Continuous machinery',speed:4,precision:3,transfers:3,routes:2,recovery:4},featured:true,accent:'#e9ad65',
    challenge:'Read the machine cycle and choose a clear face. Use the open transfer rather than stopping between machine halls.',
    design:{family:'connected',archiveId:'foundry-ii',intent:'Continuous physical flow through machinery with a static alternative face and a real airborne transfer.',routes:[route('Industrial descent',[0,1,2,3,4])]}}
];
