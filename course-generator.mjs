import {newObject} from './scene-objects.mjs';
import {validateDocument,normalizeDocument,analyzePhysicalConnections} from './map-schema.mjs';
import {makePhysicalLine,recoveryShelf} from './course-construction.mjs';
import {stageGeometry} from './scene-compiler.mjs';

function seedHash(seed) {
  let value=2166136261;
  const text=String(seed);for(let i=0;i<text.length;i++) {value^=text.charCodeAt(i);value=Math.imul(value,16777619);}
  return value>>>0;
}
export function seededRandom(seed) {
  let value=seedHash(seed);
  return ()=>{value+=0x6D2B79F5;let t=value;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const round=v=>Math.round(v*100)/100||0;
const seedId=seed=>String(seed).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,28)+'-'+seedHash(seed).toString(16).padStart(8,'0');

/** A bounded descent/turn/branch/convergence grammar, exported as ordinary editable data. */
export function generateCourse(seed='river-1',{count=6,technical=false,branch=false}={}) {
  count=Math.max(3,Math.min(8,Math.trunc(count)||6));
  const seedText=String(seed);if(seedText.length>128)throw Error('Seed must contain at most 128 characters');
  const random=seededRandom(seed),specifications=[],theme=Math.floor(random()*6),baseLength=Math.min(2200,11200/(count-.5));
  // The ordinary descent has the same geometry with or without the research
  // link. Enabling a skip changes topology and disposition, never its receiver.
  const forkable=count>=5,shortcut=branch&&forkable;let heading=0,grade=.16;
  for(let i=0;i<count;i++) {
    const length=round(baseLength*(.92+random()*.15)),width=round((technical?330:650)+random()*100),slope=round((technical?1.45:1.2)+random()*.2);
    let curve=i===count-1?0:round(clamp((random()-.5)*65-heading*.3,-40,40));
    curve=clamp(curve,-55-heading,55-heading);if(forkable&&i===2)curve=round((random()-.5)*24);heading+=curve;
    let exitGrade=round(.13+random()*.14);if(forkable&&i===1)exitGrade=.12;if(forkable&&i===2)exitGrade=.27;
    let endWidth=round((technical?250:540)+random()*(technical?220:250));if(forkable&&i===2)endWidth=Math.max(technical?520:720,endWidth);
    const specification={length,width,slope,shape:curve?'helix':'ribbon',curve,drop:round(length*(grade+exitGrade)/2),endWidth,endSlope:round((technical?1.4:1.2)+random()*.35),bankStart:i===0?0:undefined,bankEnd:round((random()-.5)*(technical?130:90)),entryGrade:grade,exitGrade,transitionEase:'smooth',split:['Source','Approach',forkable?'Lower descent':'Transfer','Convergence','Release','Return','Last turn','Finish'][i],checkpoint:i>0};
    if(forkable&&i===2)specification.drop=round(length*.42);
    if(technical&&!forkable&&i>1&&i%3===2){specification.gap=round(120+random()*100);specification.height=-round(60+random()*50);}
    specifications.push(specification);grade=exitGrade;
  }
  const line=makePhysicalLine(specifications,{origin:[0,3200,0],theme});
  if(shortcut)line.stages[1][7]=[2,3];
  const objects=!technical&&count>=4?[recoveryShelf(line,theme,{stage:count-2,t:.7,side:random()>.5?'left':'right',id:'generated-recovery',label:'Recovery terrace',width:420,length:650,material:'tile'})]:[];
  const d={
    version:2,id:'generated-v3-'+seedId(seed),name:'Seeded line · '+seedText.slice(0,35)+(shortcut?' · LAB':''),
    description:'A connected descent/turn/transfer grammar. '+(shortcut?'LAB crest-skip research: the alternate route is not qualified across supported rates. ':'')+'Geometry checks and entry-flight estimates do not prove human completion.',
    theme,mode:shortcut?'lab':'standard',launch:technical?720:620,...line,objects,
    generator:{version:3,seed:seedText,technical,branch:shortcut,count,grammar:'physical joins / profile transitions / opt-in LAB crest skip',branchDisposition:shortcut?'lab-unqualified':'disabled'},
    difficulty:{label:shortcut?'LAB crest-skip research':technical?'Generated connected technical':'Generated connected flow',speed:3,precision:technical?3:2,transfers:3,routes:shortcut?3:1,recovery:4},
    design:{family:'connected',routes:[{name:'Follow the descent',stages:Array.from({length:count},(_,i)=>i)},...(shortcut?[{name:'Crest skip · research',stages:[0,1,...Array.from({length:count-3},(_,i)=>i+3)],disposition:'lab-unqualified'}]:[])]}
  };
  const estimate=analyzePhysicalConnections(d).find(connection=>connection.from===1&&connection.to===3)?.ballistic;
  if(shortcut)d.generator.shortcutEntryEstimate=estimate?.available?{speed:round(estimate.entrySpeed),gravity:estimate.gravity,assumption:estimate.assumption}:null;
  validateDocument(d);return d;
}

/** Conservative geometry mutation: routes and interactive machinery retain their meaning. */
export function mutateCourse(document,seed='mutation-1',strength=.2) {
  const d=normalizeDocument(document),random=seededRandom(seed),amount=clamp(Number(strength)||0,0,.5);
  const seedText=String(seed);if(seedText.length>128)throw Error('Seed must contain at most 128 characters');
  const connections=analyzePhysicalConnections(d),joined=connections.filter(connection=>connection.joined),preserveLine=connections.length>0;
  if(amount>0) {
    const widthLimits=[];
    d.stages.forEach((s,i)=>{
      const p=d.stageProperties[i],original=stageGeometry(s,d.theme,p),width=s[5],slope=s[6];
      // Keep the centreline of physical routes fixed: moving machinery and gap
      // positions remain authored. Only cross-sections change along those lines.
      const curved=p.shape==='helix'&&Math.abs(p.curve??90)>1e-6;
      const minimumLength=curved?Math.max(200,Math.ceil(80/.94*Math.abs((p.curve??90)*Math.PI/180)*100)/100):200;
      if(!preserveLine) s[4]=round(clamp(s[4]*(1+(random()-.5)*amount),minimumLength,5000));
      s[5]=round(clamp(width*(1+(random()-.5)*amount),80,1500));
      s[6]=round(clamp(slope+(random()-.5)*amount,.2,4));
      p.endWidth=round(clamp((original.endWidth??width)*(1+(random()-.5)*amount),80,1500));
      p.endSlope=round(clamp((original.endSlope??slope)+(random()-.5)*amount,.2,4));
      p.bankStart=round(clamp((original.bankStart||0)+(random()-.5)*amount*100,-500,500));
      p.bankEnd=round(clamp((original.bankEnd||0)+(random()-.5)*amount*100,-500,500));
      p.transitionEase='smooth';
      if(!preserveLine) {
        p.bend=round(clamp((original.bend||0)+(random()-.5)*amount*700,-1000,1000));
        p.bank=round(clamp((original.bank||0)+(random()-.5)*amount*180,-500,500));
      }
      widthLimits[i]=curved?Math.max(80,Math.min(1500,Math.floor(s[4]/Math.abs((p.curve??90)*Math.PI/180)*.9*100)/100)):1500;
      s[5]=Math.min(s[5],widthLimits[i]);p.endWidth=Math.min(p.endWidth,widthLimits[i]);
    });
    // Endpoints sharing an existing physical seam share one mutated profile.
    // Unioning endpoints handles branches and convergence without stage-order
    // dependence or repositioning any stage or authored interactive object.
    const parent=Array.from({length:d.stages.length*2},(_,i)=>i);
    const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
    for(const {from,to} of joined) parent[find(to*2)]=find(from*2+1);
    const groups=new Map();
    for(const {from,to} of joined) for(const endpoint of [from*2+1,to*2]) {
      const root=find(endpoint);if(!groups.has(root))groups.set(root,new Set());groups.get(root).add(endpoint);
    }
    for(const endpoints of groups.values()) {
      const canonical=[...endpoints].filter(index=>index%2).sort((a,b)=>a-b)[0],source=d.stageProperties[Math.floor(canonical/2)];
      const width=Math.min(source.endWidth,...[...endpoints].map(index=>widthLimits[Math.floor(index/2)]));
      const slope=source.endSlope,bank=source.bankEnd;
      for(const endpoint of endpoints) {
        const index=Math.floor(endpoint/2),p=d.stageProperties[index];
        if(endpoint%2) {p.endWidth=width;p.endSlope=slope;p.bankEnd=bank;}
        else {d.stages[index][5]=width;d.stages[index][6]=slope;p.bankStart=bank;}
      }
    }
    // Entry placement follows changed cross-sections. A zero-strength mutation
    // intentionally retains both exact geometry and explicit reference spawn.
    delete d.spawn;delete d.yaw;
  }
  d.name=(d.name||'Course').slice(0,55)+' · mutation';
  d.id='mutation-v2-'+seedId(seed);
  d.mutation={version:2,seed:seedText,strength:amount,parent:document.id||'workshop',preservedPhysicalSeams:joined.length,mode:preserveLine?'profile changes with fixed physical line':'bounded geometry changes'};
  validateDocument(d);return d;
}

/** Deliberately dense, editable performance specimen at both schema population limits. */
export function generateStressCourse(seed='stress-64') {
  const random=seededRandom(seed),stages=[],stageProperties=[],objects=[];
  for(let i=0;i<64;i++) {
    const x=(i%8-3.5)*1800,y=2800-Math.floor(i/8)*650,z=-Math.floor(i/8)*1500;
    stages.push([x,y,z,0,1800,420,1.5,i<63?[i+1]:[]]);
    stageProperties.push({shape:'ribbon',bend:round((random()-.5)*220),bank:40,drop:220,segments:16,scenery:false,split:'Stress '+(i+1)});
    for(const side of [-1,1]) {
      const o={...newObject('wall'),id:'stress-'+i+'-'+(side<0?'l':'r'),x:x+side*520,y:y-200,z:z-900,w:100,h:400,d:100,material:'metal'};
      if(i%8===0)o.motion={type:'oscillate',axis:[1,0,0],amplitude:100,period:6,phase:i/64,rotation:0};
      objects.push(o);
    }
  }
  const d={version:2,id:'stress-64',name:'64 × 128 · stress specimen',description:'A deliberately dense LAB specimen at the stage and authored-object limits. Profile simulation/render cost; this is not a polished human course.',theme:3,mode:'lab',launch:650,stages,stageProperties,objects,generator:{version:1,type:'stress',seed:String(seed)}};
  validateDocument(d);return d;
}
