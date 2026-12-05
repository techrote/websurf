import {makePhysicalLine} from './course-construction.mjs';
import {makeOpenValley} from './xenoscape-open-valley.mjs';
import {GRAND_PORTFOLIO_IDS,makeGrandPortfolioCourse} from './xenoscape-grand-portfolio.mjs';

// Ordinary version-2 course documents. Atmospheres and monumental landmarks live
// in visual sidecars, outside collision/run identity. Recovery stays assisted.
function descent({id,name,theme=0,origin,legs=3,radius=3000,leg=3600,width=700,
  slope=1.35,grade=.085,launch=650,bank=35,chapters,gaps={},bends={},widths=[],
  grades=[],description,challenge,accent,label='Xenoscape expedition'}) {
  const specifications=[];
  function append(length,curve=0) {
    const index=specifications.length,localGrade=grades[index]??grade*[1,1.06,.94,1.03,.97][index%5];
    specifications.push({length,shape:curve?'helix':'ribbon',...(curve?{curve}:{}),
      width,slope,drop:length*localGrade,endWidth:width*(widths[index]??[1,.94,1.08,.98,.88,1.04][index%6]),
      endSlope:slope*[1,.98,1.04,1.02,.96][index%5],bankEnd:[bank,-bank,bank*.5,-bank*.7,0][index%5],
      entryGrade:grade,exitGrade:localGrade,split:chapters[index],checkpoint:index>0,
      ...(gaps[index]?{gap:gaps[index][0],height:gaps[index][1]}:{}),
      ...(bends[index]?{bend:bends[index]}:{})});
  }
  for(let traverse=0;traverse<legs;traverse++) {
    for(let part=0;part<3;part++)append(Array.isArray(leg)?leg[traverse]:leg);
    if(traverse<legs-1) {
      const turn=traverse%2===0?90:-90;
      append(radius*Math.PI/2,turn);append(radius*Math.PI/2,turn);
    }
  }
  if(chapters.length!==specifications.length)throw Error('Every Xenoscape section needs a chapter: '+id);
  specifications[0].bankStart=0;
  const line=makePhysicalLine(specifications,{origin,theme});
  return {version:2,id,name,theme,environment:id,mode:'standard',launch,...line,objects:[],
    description,challenge,accent,featured:true,
    difficulty:{label,speed:4,precision:width<700?4:3,transfers:Object.keys(gaps).length?4:2,routes:1,recovery:4},
    design:{family:'connected',intent:'Long physical downhill expedition. Monumental scenery and regional atmospheres are noncolliding visual sidecars; every route section is ordinary authored surf geometry.',
      routes:[{name:'Full expedition',stages:line.stages.map((_,index)=>index)}]}};
}

export const xenoscapeExpeditions=[
  descent({id:'cellular-descent',name:'Cellular Descent',theme:2,origin:[-10600,9700,5250],legs:4,radius:3100,leg:3500,width:800,slope:1.3,grade:.065,
    chapters:['Membrane rim','The perforated sky','Hollow towers','First cellular bend','Scalloped horizon','Through the chambers','Porcelain walls','Open alveoli','The membrane horseshoe','Deep cellular field','Suspended terraces','Below the canopy','The hollow mile','Last cellular turn','The lower vault','Light through the pores','The cloud floor','Beyond the cells'],
    description:'An eighteen-section continuous descent under perforated cloud membranes, between hollow atmospheric towers and through enormous pale cellular chambers. Four long traverses and three sweeping horseshoes retain one physical line.',
    challenge:'Keep a continuous line through all eighteen sections. Read the illuminated surf edges below the monumental cloud membranes.',accent:'#b9ddbf'}),
  descent({id:'planetfall',name:'Planetfall',theme:5,origin:[-10600,11200,5600],legs:4,radius:3100,leg:[3700,3500,3600,3300],width:900,slope:1.35,grade:.065,bank:35,
    grades:[.055,.06,.065,.065,.065,.065,.07,.065,.065,.065,.065,.07,.065,.065,.065,.085,.09,.095],
    chapters:['Orbital rim','Black sky','First atmosphere','The limb','Planetary horizon','Upper ion veil','Entry clouds','Storm bands','The great storm bend','Through the cloud deck','Violet mountains','High canyon','Into the geology','The lower atmosphere','The warm horizon','Canyon descent','Below the haze','Planetary ground'],
    description:'A long continuous planetary descent from a star-filled rim through ion curtains and immense cloud bands into a spectral geological canyon. Eighteen physical sections descend more than four thousand world units without a portal.',
    challenge:'Manage sustained speed during atmospheric entry and stay on the broad faces through three planetary horseshoes.',accent:'#e6b887',label:'Planetary descent'}),
  descent({id:'nebular-gorge',name:'Nebular Gorge',theme:5,origin:[-8500,9000,6100],radius:3150,leg:3900,width:680,slope:1.45,grade:.095,bank:40,
    gaps:{2:[180,-55],7:[240,-65],11:[180,-55]},bends:{0:130,1:-120,5:130,6:-130,10:120,12:-110},
    chapters:['Rift mouth','The luminous river','First void crossing','Nebula bend','Suspended meander','Iridescent gorge','The bright tributary','Across the empty reach','The lower rift bend','Deep emission','Spectral ledges','Last river crossing','The nebula outlet'],
    description:'A winding thirteen-section rift beside suspended luminous rivers, crystalline landmarks and spectral canyon walls. Three short airborne transfers break the long physical descent without teleporting the rider.',
    challenge:'Carry momentum over three open crossings and keep the next illuminated landing face in view.',accent:'#c0a7f2',label:'Nebular gorge adventure'}),
  descent({id:'infinite-cathedral',name:'Infinite Cathedral',theme:0,origin:[-10600,10300,5100],legs:4,radius:3100,leg:3400,width:780,slope:1.35,grade:.065,bank:25,
    widths:[1,.95,1.05,1,1,.8,1.15,.95,1,1,.85,1.1,1,1,1,.9,1.15,1],
    chapters:['The outer nave','First colonnade','Vault of morning','West transept bend','The high transept','The immense aisle','Golden organ','Between the piers','East transept bend','The dark transept','Lower colonnade','Vault of echoes','The long choir','Sanctuary bend','Below the bells','Final gallery','Phase windows','The horizon apse'],
    description:'An eighteen-section descent through colossal noncolliding columns, suspended vaults and distant arches. Repeated architecture establishes enormous scale while the light changes from porcelain dawn to a deep spectral sanctuary.',
    challenge:'Hold the line through the long aisles and read the route markings beneath the colossal overhead architecture.',accent:'#d7c2a0',label:'Monumental architecture'}),
  descent({id:'spectral-watershed',name:'Spectral Watershed',theme:1,origin:[-9000,9400,5950],radius:3050,leg:3800,width:980,slope:1.25,grade:.105,bank:30,
    gaps:{1:[220,-60],6:[300,-80],11:[240,-65]},bends:{0:130,2:-130,5:130,7:-130,10:130,12:-110},
    chapters:['Chromatic source','First mist flight','High spectral valley','Ocean overlook','The upper watershed bend','Bioluminescent terrace','Across the luminous falls','Crystal floodplain','The ocean bend','Low spectral valley','The estuary ridge','Last airborne fall','The spectral coast'],
    description:'A broad thirteen-section watershed of spectral mineral valleys, luminous mist, ocean horizons and three airborne waterfall transfers. The route opens outward as it descends from an alien source to the chromatic coast.',
    challenge:'Use the broad receiver faces after each waterfall transfer and keep the physical surf line through the wide valley bends.',accent:'#88d9da',label:'Spectral valley adventure'}),
  descent({"legs":4,"id":"abyssal-river","name":"Abyssal River","theme":1,"origin":[-11000,10400,5700],"radius":3100,"leg":[3650,3500,3900,3550],"width":950,"grade":0.068,"slope":1.28,"bank":30,"chapters":["The river source","Amber tributary","The deepening cut","First meander","Under the bank","Luminous confluence","Terraced cliffs","The dark watercourse","The deep horseshoe","The long river bend","Mineral floodplain","Bioluminescent shallows","The lower ravine","Estuary bend","The widening valley","The delta","Blue lowland","The open abyss"],"description":"A long river-like descent through broad mineral floodplains, terraced canyon walls and luminous lowland mist, ending in an open spectral abyss.","challenge":"Follow the continuous receiver faces through the three wide river meanders.","accent":"#87c8bf"}),
  descent({"legs":4,"id":"cellular-scar","name":"Cellular Scar","theme":2,"origin":[-10400,10100,5400],"radius":3100,"leg":[3450,3650,3500,3600],"width":850,"grade":0.065,"slope":1.3,"bank":28,"chapters":["The fractured rim","Perforated walls","The first alveolus","Cellular bend","The membrane flank","Living galleries","Porous ridge","The organic passage","The hollow turn","The second membrane","The descending chambers","Pale spires","The deep scar","The lower meander","The opening vault","The last organic wall","Luminous aperture","The scar outlet"],"description":"A descending geological scar with repeating but evolving organic cellular towers, membranes and hollow passages, opening into a luminous lowland.","challenge":"Keep the illuminated physical faces in view underneath the suspended formations.","accent":"#b3d8a2"}),
  descent({"legs":4,"id":"prism-watershed","name":"Prism Watershed","theme":5,"origin":[-11100,10800,5600],"radius":3100,"leg":[3550,3700,3650,3500],"width":960,"grade":0.067,"slope":1.28,"bank":26,"chapters":["Prismatic rim","Cold mineral ledges","The first spectral valley","Crystal bend","The reflecting ridge","Iridescent terraces","Spectral falls","Luminous tributary","The watershed horseshoe","Mineral turn","Green fissures","Glass spires","The deep prism","Lower valley bend","Chromatic horizon","The broad delta","The final crystals","The spectral basin"],"description":"Connected mineral valleys with faceted spires, spectral skies and luminous mist-like falls, ending in a wide reflective basin.","challenge":"Carry speed through broad continuous mineral faces and read the next bend.","accent":"#96b9eb"}),
  descent({"legs":4,"id":"terminal-cathedral","name":"Terminal Cathedral","theme":0,"origin":[-10800,10600,5500],"radius":3100,"leg":[3400,3650,3550,3700],"width":900,"grade":0.065,"slope":1.32,"bank":24,"chapters":["The outer ruins","Distant colonnade","First vault","West ambulatory","The outer transept","The long arcade","Pillars of dusk","The organ gallery","The dark transept","The lower arcade","Massive buttresses","The spectral choir","The central nave","Sanctuary bend","The horizon gate","The monumental apse","Final columns","Terminal light"],"description":"Distant architecture emerges gradually into colossal vaults and a broad descending sanctuary, culminating in a terminal horizon gate.","challenge":"Read the ramp edges through the monumental nave and continuous turns.","accent":"#d8bea2"}),
  descent({"legs":4,"id":"cloudfall-expanse","name":"Cloudfall Expanse","theme":5,"origin":[-10800,11900,5500],"radius":3100,"leg":[3600,3550,3650,3450],"width":980,"grade":0.065,"slope":1.3,"bank":25,"grades":[0.06,0.065,0.065,0.065,0.065,0.065,0.068,0.065,0.065,0.065,0.065,0.068,0.065,0.065,0.065,0.08,0.085,0.09],"chapters":["Above the cloud sea","The planetary rim","High stellar ridge","First atmospheric bend","The ion horizon","Upper cloud deck","The long descent","The storm edge","The great cloud bend","Below the deck","Canyon emergence","The mineral passage","The deep canyon","The final storm turn","Low atmosphere","The widening gorge","Clear ground","Cloudfall outlet"],"description":"A continuous descent from high open atmosphere past ion curtains and cloud layers into enormous mineral canyons and a clear lowland outlet.","challenge":"Retain momentum from the open sky into the lower canyon without a portal or interruption.","accent":"#c5d6e8"})
  ,makeOpenValley({legs:10,radius:1100,width:650,grade:.04}),
  ...GRAND_PORTFOLIO_IDS.map(makeGrandPortfolioCourse)
];

export const XENOSCAPE_EXPEDITION_IDS=Object.freeze(xenoscapeExpeditions.map(course=>course.id));
