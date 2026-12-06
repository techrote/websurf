import {makePhysicalLine} from './course-construction.mjs';

// A single authored path, not a repeating simulation loop. Successive
// physical traverses occupy lower vertical strata of the same valley.
export const GRAND_DESCENT_ID='grand-abyssal-descent';
export function makeGrandDescent({legs=13,length=4900,radius=3100,grade=.06,width=920,slope=1.3,bank=18,turnDirection=1,profile='steady',lanes=4}={}){
 if(!Number.isInteger(legs)||legs<9||legs>13||!Number.isFinite(length)||length<3500||length>4900||
 !Number.isFinite(radius)||radius<2900||radius>3100||!Number.isFinite(grade)||grade<.045||grade>.07||
 !Number.isFinite(width)||width<750||width>1050||!Number.isFinite(slope)||slope<1.2||slope>1.5||
 !Number.isFinite(bank)||bank<0||bank>35||![1,-1].includes(turnDirection)||!['steady','shaped'].includes(profile)||![2,4].includes(lanes))throw Error('Invalid Grand Descent specimen');
 const specs=[],chapterNames=['Sky rim','Aster terraces','Fossil galleries','Luminous fault','Cellular gorge','Violet escarpment','Crystal river','Subterranean gardens','Obsidian basin','Prismatic shelf','Deep cathedral','Abyssal coast','Final horizon'];
 function append(d,curve,leg,part){
  const i=specs.length,shaped=profile==='shaped',localGrade=grade*(shaped?[1,1.04,.97,1.02,.98][i%5]:1);
  specs.push({length:d,shape:curve?'helix':'ribbon',...(curve?{curve}:{}),segments:curve?24:16,
   width,slope,endWidth:width*(shaped?[1,.98,1.04,1,.98][i%5]:1),endSlope:slope,
   drop:d*localGrade,entryGrade:grade,exitGrade:localGrade,bankEnd:shaped?[bank,-bank,0,bank,-bank][i%5]:0,
   split:chapterNames[leg]+' / '+part,checkpoint:i>0,scenery:false,linkMode:'physical'});
 }
 for(let leg=0;leg<legs;leg++){
  for(let j=0;j<3;j++)append(length,0,leg,['upper traverse','valley reach','lower traverse'][j]);
  if(leg<legs-1){
   // Zigzag four lanes, then reverse the lateral traversal. A repeated
   // horizontal lane is encountered after more vertical descent than in
   // the previous two-lane racetrack, except at the reversal boundary.
   const travel=lanes===2?1:(Math.floor(leg/3)%2===0?1:-1)*(leg%2===0?1:-1);
   const turn=90*turnDirection*travel;
   append(radius*Math.PI/2,turn,leg,'first bend');append(radius*Math.PI/2,turn,leg,'second bend');
  }
 }
 specs[0].bankStart=0;
 const line=makePhysicalLine(specs,{origin:[-radius*(lanes-1)*turnDirection,11800,1.5*length],theme:1});
 return {version:2,id:GRAND_DESCENT_ID,name:'Grand Abyssal Descent',theme:1,environment:GRAND_DESCENT_ID,mode:'standard',launch:650,
  ...line,objects:[],description:'A continuous, multi-stratum descent through thirteen immense valley traverses and their physical connecting bends.',
  challenge:'Ride the continuous descending line through each distinct lower stratum. No portal shortcut.',
  accent:'#96cfbf',featured:true,difficulty:{label:'Grand expedition',speed:4,precision:3,transfers:2,routes:1,recovery:4},
  design:{family:'connected',intent:'One long physical downhill line; stacked strata are vertically separated. Environmental regions are presentation only.',
   routes:[{name:'Full grand descent',stages:line.stages.map((_,i)=>i)}]}};
}
