import {makePhysicalLine} from './course-construction.mjs';
import {stageFrame} from './scene-compiler.mjs';
import {newObject} from './scene-objects.mjs';

// Winding, descending expeditions in the existing bounded world. Broad turns
// and alternating straight/curved sections are real connected surf geometry.
// Geometry is deterministic, authored through ordinary schema descriptors.
// Every normal route is physical; checkpoint recovery remains assisted.
function expedition({id,name,environment,origin,theme=0,legs=3,radius=3100,grade=.075,launch=650,leg=4000,width=650,slope=1.35,bank=30,gaps={},bends={},chapters,description,challenge,difficulty,accent}) {
  const specifications=[];let i=0;
  function append(length,curve=0) {
    const g=grade*(1+(i%4===1?.1:i%4===3?-.1:0));
    specifications.push({length,shape:curve?'helix':'ribbon',...(curve?{curve}:{}),width,slope,
      drop:length*g,endWidth:width*[1,.94,.85,1.05,.93,1.08][i%6],
      endSlope:slope*[1,.96,1.07,1.02,.94,1][i%6],bankEnd:[bank,-bank,bank,-bank,bank,0][i%6],
      entryGrade:grade,exitGrade:g,split:chapters[i],checkpoint:i>0,
      ...(gaps[i]?{gap:gaps[i][0],height:gaps[i][1]}:{}),...(bends[i]?{bend:bends[i]}:{})});
    i++;
  }
  for(let j=0;j<legs;j++){
    for(let k=0;k<3;k++)append(leg);
    if(j<legs-1){const c=(j%2===0?1:-1)*90;append(radius*Math.PI/2,c);append(radius*Math.PI/2,c);}
  }
  if(chapters.length!==specifications.length)throw Error('Missing expedition chapter');
  specifications[0].bankStart=0;
  const line=makePhysicalLine(specifications,{origin,theme}),objects=[];
  // Outboard strata are real world solids, positioned from stage frames
  // with generous setbacks; distant terrain can remain decorative.
  for(let j=0;j<line.stages.length;j++){
    const stage=line.stages[j],props=line.stageProperties[j],frame=stageFrame(stage,theme,props,.52),a=frame.crossYaw*Math.PI/180;
    for(const sign of [-1,1]){
      const offset=frame.width+1050+(j%3)*90,h=1200+(j%5)*150,depth=props.shape==='helix'?500:Math.min(stage[4]*.58,2200),w=380+(j%3)*70;
      const x=frame.center[0]+sign*Math.cos(a)*offset,z=frame.center[2]-sign*Math.sin(a)*offset,y=frame.center[1]-h*.2;
      if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>12000)continue;
      const side=sign===1?'e':'w';
      objects.push({...newObject('wall'),id:'cliff-'+j+'-'+side,label:'Layered canyon buttress',material:theme===2?'stone':'brick',x,y,z,yaw:frame.crossYaw,w,h,d:depth});
      if(j%3===0){
        const x2=x+sign*Math.cos(a)*350,z2=z-sign*Math.sin(a)*350,y2=y+h*.43;
        if(Math.max(Math.abs(x2),Math.abs(y2),Math.abs(z2))<=12000)objects.push({...newObject('wall'),id:'mesa-'+j+'-'+side,label:'Upper rock stratum',material:theme===2?'gold':'stone',x:x2,y:y2,z:z2,yaw:frame.crossYaw,w:w*.72,h:h*.42,d:depth*.8});
      }
    }
  }
  return {version:2,id,name,environment,theme,mode:'standard',launch,...line,objects,description,challenge,difficulty,accent,featured:true,
    design:{family:'connected',intent:'Long downhill canyon expedition with changing profiles, broad switchbacks, physical landscape and no portals. Recovery remains assisted.',routes:[{name:'Full canyon expedition',stages:line.stages.map((_,j)=>j)}]}};
}
export const canyonExpeditions=[
  expedition({id:'redstone-gorge',name:'Redstone Gorge',environment:'redstone-canyon',origin:[-8500,8000,6000],radius:3100,grade:.075,width:620,leg:4000,
    chapters:['High plateau','Red cliffs','The narrows','Horseshoe upper','Horseshoe lower','Echo corridor','Fossil beds','Sunken mesa','Sandstone bend','The lower horseshoe','Copper walls','Long ravine','Desert horizon'],
    description:'An enormous sandstone gorge. Three long descending traverses are joined by sweeping, banked horseshoe bends, passing layered cliffs from the high plateau to the desert horizon. An uninterrupted, portal-free endurance line.',
    challenge:'Hold one continuous line through the thirteen sections. Read the widening and narrowing faces and retain momentum through both great horseshoes.',
    difficulty:{label:'Canyon expedition',speed:4,precision:3,transfers:3,routes:1,recovery:4},accent:'#d7a16d'}),
  expedition({id:'verdant-watershed',name:'Verdant Watershed',environment:'verdant-canyon',origin:[-9000,8700,6000],radius:3100,grade:.085,width:900,leg:3900,theme:2,
    gaps:{1:[200,-40],6:[280,-65],11:[220,-45]},bends:{0:120,2:-120,5:100,7:-100,10:140,12:-140},
    chapters:['Alpine source','First waterfall flight','Moss terrace','River horseshoe','The green amphitheatre','Upper floodplain','Water gap','Whitewater corridor','Ox-bow entrance','Ox-bow release','Deep forest','Lower waterfall flight','Estuary descent'],
    description:'A broad green watershed with alternating river bends, terraces, two sweeping ox-bows and three open airborne waterfall transfers. Follow the continuous downhill valley from its high source to the lower estuary.',
    challenge:'Carry speed across all three physical gaps and use the broad receiver faces rather than falling into checkpoint recovery.',
    difficulty:{label:'River adventure',speed:4,precision:2,transfers:4,routes:1,recovery:4},accent:'#9fd3ad'}),
  expedition({id:'long-rift',name:'The Long Rift',environment:'twilight-canyon',origin:[-10500,10000,5100],radius:3100,grade:.065,width:700,leg:3400,legs:4,theme:5,
    chapters:['Rift summit','High fault','Obsidian shelf','North bend','North escarpment','Upper chasm','Twilight ledges','Basalt corridor','South bend','South escarpment','The central rift','Pillar forest','Long traverse','Lower bend','The last escarpment','Deep chasm','Last light','Rift outlet'],
    description:'An eighteen-section endurance expedition through a deep twilight fault system. Four traverses and three vast switchbacks descend through basalt walls, strata and spires, with no teleport or gravity gimmick.',
    challenge:'Stay on the line through all three switchbacks and keep your speed over the longest continuous canyon descent.',
    difficulty:{label:'Grand canyon endurance',speed:4,precision:4,transfers:3,routes:1,recovery:4},accent:'#b7a9d9'})
];
