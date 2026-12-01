import {newObject} from './scene-objects.mjs';
import {validateDocument,normalizeDocument} from './map-schema.mjs';

export function seededRandom(seed) {
  let value=2166136261;
  for(const c of String(seed)) {value^=c.charCodeAt(0);value=Math.imul(value,16777619);}
  return ()=>{value+=0x6D2B79F5;let t=value;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const round=v=>Math.round(v*100)/100||0;

/** A bounded descent/turn/branch/convergence grammar, exported as ordinary editable data. */
export function generateCourse(seed='river-1',{count=6,technical=false,branch=true}={}) {
  count=Math.max(3,Math.min(8,Math.trunc(count)||6));
  const random=seededRandom(seed),stages=[],stageProperties=[];
  for(let i=0;i<count;i++) {
    const length=round(1900+random()*950),width=round((technical?250:520)+random()*180),slope=round((technical?1.5:1.25)+random()*.3);
    const yaw=i===0?0:round((random()-.5)*60),x=i===0?0:round(Math.sin(i*1.8)*2100),y=round(2300-i*730),z=-Math.round(i*1450)||0;
    stages.push([x,y,z,yaw,length,width,slope,i===count-1?[]:[i+1]]);
    const shape=['ribbon','ribbon','wave','helix'][Math.floor(random()*4)];
    stageProperties.push({shape,bend:round((random()-.5)*360),bank:round((random()-.5)*90),curve:round((random()>.5?1:-1)*(50+random()*40)),drop:round(200+random()*180),waveHeight:round(25+random()*35),frequency:1,scenery:false,split:['Descent','Turn','Transfer','Convergence','Release','Return','Approach','Finish'][i],checkpoint:i>0});
  }
  if(branch&&count>=5) {stages[0][7]=[1,2];stages[1][7]=[3];stages[2][7]=[3];stageProperties[1].split='Outer branch';stageProperties[2].split='Inner branch';}
  const d={version:2,id:'generated-'+String(seed).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,40),name:'Seeded descent · '+String(seed).slice(0,35),description:'Generated descent/turn/transfer grammar. Every stage is editable; geometry validity does not establish human completion.',theme:Math.floor(random()*6),mode:'standard',launch:technical?720:620,stages,stageProperties,objects:[],generator:{version:1,seed:String(seed),technical,branch,count},difficulty:{label:technical?'Generated technical':'Generated flow',speed:3,precision:technical?3:2,transfers:3,routes:branch?3:1,recovery:4}};
  validateDocument(d);return d;
}

/** Conservative geometry mutation: routes and interactive machinery retain their meaning. */
export function mutateCourse(document,seed='mutation-1',strength=.2) {
  const d=normalizeDocument(document),random=seededRandom(seed),amount=clamp(Number(strength)||0,0,.5);
  d.stages.forEach((s,i)=>{
    s[4]=round(clamp(s[4]*(1+(random()-.5)*amount),200,5000));
    s[5]=round(clamp(s[5]*(1+(random()-.5)*amount),80,1500));
    s[6]=round(clamp(s[6]+(random()-.5)*amount,.2,4));
    const p=d.stageProperties[i]||{};d.stageProperties[i]=p;
    p.bend=round(clamp((p.bend||0)+(random()-.5)*amount*700,-1000,1000));
    p.bank=round(clamp((p.bank||0)+(random()-.5)*amount*180,-500,500));
    if(p.shape==='helix') s[5]=Math.min(s[5],round(s[4]/Math.abs((p.curve??90)*Math.PI/180)*.85));
  });
  // Let stage-entry compilation follow changed geometry rather than keeping a stale reference spawn.
  delete d.spawn;delete d.yaw;
  d.name=(d.name||'Course').slice(0,55)+' · mutation';
  d.id='mutation-'+String(seed).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,40);
  d.mutation={version:1,seed:String(seed),strength:amount,parent:document.id||'workshop'};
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
