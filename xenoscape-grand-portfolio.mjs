import {makePhysicalLine} from './course-construction.mjs';
import {stageFrame} from './scene-compiler.mjs';
import {LIMITS,diagnoseCourse} from './map-schema.mjs';

// Authored, non-stacked valley lines. Each leg has its own terminal reach,
// turning radius, grade, width and lateral profile. These are separate
// physical documents, not recoloured copies of Open Valley.
const designs=[
 {id:'amber-switchbacks',name:'Amber Switchbacks',theme:1,accent:'#d6b37d',description:'Nine uneven valley reaches, broad amber terraces and increasingly tight descending switchbacks. Carry momentum into the wider bends, then shape your approach to the narrow lower reaches.',
  challenge:'Anticipate the changing radius and grade; the next valley can end sooner than the previous one.',launch:650,
  ends:[9500,-8800,9250,-9400,8750,-9100,9500,-8900,9300,-9250],
  radii:[1260,1180,1320,1140,1250,1220,1190,1310],widths:[700,660,720,640,710,690,630,680,620],grades:[.041,.037,.048,.042,.035,.049,.038,.044,.039],slope:1.3,
  names:['Amber rim','Weathered terraces','Upper river','Long escarpment','Fossil basin','Hidden channel','Narrow fault','Sunlit banks','Far outlet']},
 {id:'prismatic-longwater',name:'Prismatic Longwater',theme:5,accent:'#a5b9ee',description:'Eleven long mineral-water valleys below a spectral horizon, with uneven channel lengths, progressively different bank widths and fine-grained descending bends.',
  challenge:'Follow the low mineral spine into each bend. Read the next reflective face rather than aiming across the neighbouring lane.',launch:650,
  ends:[9250,-9100,9400,-8800,9150,-9300,9050,-9450,9200,-8900,9350,-9250],
  radii:[1020,990,1050,970,1030,1000,980,1060,990,1010],widths:[570,610,550,630,580,540,610,570,620,560,590],grades:[.034,.038,.032,.042,.036,.03,.039,.034,.041,.032,.038],slope:1.24,
  names:['Prismatic rim','Cold tributary','Mirror terraces','Chromatic channel','Frozen shelf','Living delta','Crystal narrows','Longwater basin','Obsidian bank','Spectral flood','The luminous coast']},
 {id:'celestial-escarpment',name:'Celestial Escarpment',theme:2,accent:'#bed7a7',description:'Eight sweeping wide-radius canyons under cellular skies, descending from exposed pale ridges through dark organic terraces and a luminous garden outlet.',
  challenge:'Maintain a clean line through the alternating broad canyon bends and changing surf-face pitch.',launch:680,
  ends:[9400,-9300,8800,-9550,9150,-8850,9500,-9200,9350],
  radii:[1430,1370,1480,1310,1450,1390,1420],widths:[790,740,820,750,800,730,770,720],grades:[.047,.041,.051,.043,.037,.048,.04,.046],slope:1.34,
  names:['Cloud rim','Hollow valley','Pale escarpment','Living terraces','The cellular basin','Golden aperture','Ancient garden','Light beyond the clouds']}
];
export const GRAND_PORTFOLIO_IDS=Object.freeze(designs.map(d=>d.id));
export const GRAND_PORTFOLIO_GUIDES=Object.freeze({
 'amber-switchbacks':Object.freeze({straightSpeed:1750,turnSpeed:1100,lookahead:350,side:1,faceFraction:.12}),
 'prismatic-longwater':Object.freeze({straightSpeed:1750,turnSpeed:1050,lookahead:350,side:1,faceFraction:.12}),
 'celestial-escarpment':Object.freeze({straightSpeed:1650,turnSpeed:1150,lookahead:380,side:1,faceFraction:.12})
});
const partWeights=[
 [.245,.25,.255,.25],[.25,.24,.255,.255],[.255,.245,.25,.25],[.24,.255,.25,.255]
];
export function makeGrandPortfolioCourse(id){
 const d=designs.find(row=>row.id===id);if(!d)throw Error('Unknown grand portfolio course '+id);
 const specs=[],legs=d.widths.length;
 const halfX=d.radii.reduce((sum,r)=>sum+r,0),footprint=halfX+Math.max(...d.widths)+32;
 if(footprint>LIMITS.coordinate)throw Error('Grand route width exceeds world bound');
 function append(length,curve,leg,part,width,endWidth,grade){
  const profile={length,shape:curve?'helix':'ribbon',...(curve?{curve}:{}),segments:curve?32:12,
    width,slope:d.slope,endWidth,endSlope:d.slope,drop:length*grade,entryGrade:grade,exitGrade:grade,bankEnd:0,
    scenery:false,split:d.names[leg]+' / '+part,checkpoint:specs.length>0,linkMode:'physical'};
  specs.push(profile);
 }
 for(let leg=0;leg<legs;leg++){
  const length=Math.abs(d.ends[leg+1]-d.ends[leg]),weights=partWeights[leg%partWeights.length],width=d.widths[leg],grade=d.grades[leg];
  for(let j=0;j<4;j++)append(length*weights[j],0,leg,['approach','valley','terraces','bend approach'][j],width,width*(j===1?1.025:j===2?.985:1),grade);
  if(leg<legs-1){
   const turn=leg%2===0?90:-90,r=d.radii[leg],next=d.widths[leg+1],transitionGrade=(grade+d.grades[leg+1])*.5;
   append(r*Math.PI/2,turn,leg,'bend entry',width,(width+next)*.5,transitionGrade);
   append(r*Math.PI/2,turn,leg,'bend exit',(width+next)*.5,next,transitionGrade);
  }
 }
 const totalDrop=specs.reduce((a,s)=>a+s.drop,0);specs[0].bankStart=0;
 const line=makePhysicalLine(specs,{origin:[-halfX,totalDrop*.5+400,d.ends[0]],theme:d.theme});
 const document={version:2,id:d.id,name:d.name,theme:d.theme,environment:d.id,mode:'standard',launch:d.launch,...line,objects:[],
  description:d.description,challenge:d.challenge,accent:d.accent,featured:true,
  difficulty:{label:'Grand expedition',speed:3,precision:id==='prismatic-longwater'?4:3,transfers:2,routes:1,recovery:4},
  design:{family:'connected',intent:'One continuous non-stacked route through individually shaped valley reaches. No portals, physics changes or decorative collision objects.',routes:[{name:'Full '+d.name.toLowerCase(),stages:line.stages.map((_,i)=>i)}]}};
 // Inspect actual authored geometry, including face extrema.
 const bounds=[0,0,0];for(const [i,s] of document.stages.entries())for(let k=0;k<=32;k++){
  const f=stageFrame(s,document.theme,document.stageProperties[i],k/32);
  for(const p of [f.center,f.left,f.right])for(let a=0;a<3;a++)bounds[a]=Math.max(bounds[a],Math.abs(p[a]));
 }
 if(bounds.some(v=>v>LIMITS.coordinate))throw Error('Grand route surface exceeds world bounds: '+id+' '+bounds);
 return document;
}
export function inspectGrandPortfolio(document){const d=diagnoseCourse(document);return {valid:d.valid,errors:d.errors,warnings:d.warnings,stats:d.stats,length:document.stages.reduce((a,s)=>a+s[4],0),portals:d.flow?.compiledPortalCount};}
