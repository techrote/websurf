import {makePhysicalLine} from './course-construction.mjs';
import {stageFrame} from './scene-compiler.mjs';
import {LIMITS} from './map-schema.mjs';

/** Non-stacked serpentine authoring. Every lane is spatially disjoint from
 * earlier/later traverses; no lowered underpass or portal shortcut. */
export const OPEN_VALLEY_ID='open-valley-descent';
export function makeOpenValley({legs=10,parts=4,length=4900,radius=1100,width=620,grade=.045,slope=1.3,bank=0,launch=650}={}){
 if(!Number.isInteger(legs)||legs<7||legs>11||parts!==4||!Number.isFinite(length)||length<4000||length>4900||
 !Number.isFinite(radius)||radius<900||radius>1550||!Number.isFinite(width)||width<350||width>850||
 width>=radius*.85||!Number.isFinite(grade)||grade<.02||grade>.075||!Number.isFinite(slope)||slope<1.1||slope>1.6||
 !Number.isFinite(bank)||Math.abs(bank)>40||!Number.isFinite(launch)||launch<400||launch>900)throw Error('Invalid Open Valley specimen');
 const halfX=(legs-1)*radius,halfZ=parts*length*.5;
 if(halfX+width+32>LIMITS.coordinate||halfZ+radius+width+32>LIMITS.coordinate)throw Error('Open Valley footprint exceeds bounded world');
 const specs=[];
 const names=['Aster rim','Fossil shelves','Living fault','Prismatic banks','Amber watershed','Cellular horizon','Ancient channel','Obsidian cliffs','Luminous river','Deep basin','Far coast'];
 function append(d,curve,leg,label){
  specs.push({length:d,shape:curve?'helix':'ribbon',...(curve?{curve}:{}),segments:curve?32:12,
   width,slope,endWidth:width,endSlope:slope,drop:d*grade,entryGrade:grade,exitGrade:grade,
   bankEnd:curve?bank*Math.sign(curve):0,scenery:false,split:names[leg]+' / '+label,checkpoint:specs.length>0,linkMode:'physical'});
 }
 for(let leg=0;leg<legs;leg++){
  for(let j=0;j<parts;j++)append(length,0,leg,['approach','long valley','terraces','bend approach'][j]);
  if(leg<legs-1){const turn=leg%2===0?90:-90;append(radius*Math.PI/2,turn,leg,'bend entry');append(radius*Math.PI/2,turn,leg,'bend exit');}
 }
 const total=specs.reduce((a,s)=>a+s.length,0),origin=[-halfX,total*grade*.5+400,halfZ];
 if(origin[1]>LIMITS.coordinate||origin[1]-total*grade-width*slope<-LIMITS.coordinate)throw Error('Open Valley vertical footprint exceeds bounded world');
 specs[0].bankStart=0;
 const line=makePhysicalLine(specs,{origin,theme:1});
 const route=line.stages.map((_,i)=>i);
 const document={version:2,id:OPEN_VALLEY_ID,name:'Open Valley Descent',theme:1,environment:OPEN_VALLEY_ID,mode:'standard',launch,...line,objects:[],
  description:'A single long downhill valley serpent with horizontally separated traverses and ordinary connected bends. Every lane is distinct; there are no overlapping lower strata.',
  challenge:'Read the bends early, manage speed and follow every valley traverse to the distant coast.',accent:'#b4c7b3',featured:true,
  difficulty:{label:'Grand expedition',speed:3,precision:4,transfers:2,routes:1,recovery:4},
  design:{family:'connected',intent:'Non-stacked serpentine descent with physical seams; geometry and movement stay inside the original schema.',routes:[{name:'Full open valley descent',stages:route}]}};
 // Independently inspect actual centreline/end faces, not just nominal layout.
 let bound=[0,0,0];
 for(const [i,s] of document.stages.entries())for(let k=0;k<=32;k++){
  const f=stageFrame(s,document.theme,document.stageProperties[i],k/32);
  for(const p of [f.center,f.left,f.right])for(let a=0;a<3;a++)bound[a]=Math.max(bound[a],Math.abs(p[a]));
 }
 if(bound.some(v=>v>LIMITS.coordinate))throw Error('Actual sampled surface exceeds world bounds: '+bound.join(','));
 return document;
}
