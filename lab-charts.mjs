import {sampleMotion,transformPoint} from './simulation.mjs';
import {rotateY} from './collision.mjs';
import {contactTimeline} from './lab-analysis.mjs';
export const contactColors={AIR:'#748da1',SURF:'#7ac9ca',GROUND:'#a6c995',WALL:'#e3b472'};
const TAU=Math.PI*2;
function canvas(element) {
  const d=Math.min(globalThis.devicePixelRatio||1,2),width=Math.max(1,element.clientWidth),height=Math.max(1,element.clientHeight);element.width=Math.round(width*d);element.height=Math.round(height*d);const g=element.getContext('2d');g.scale(d,d);return {g,width,height};
}
function line(g,points,color,width=1.5) {if(!points.length)return;g.beginPath();g.strokeStyle=color;g.lineWidth=width;points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();}
function dot(g,point,color,radius=3) {g.fillStyle=color;g.beginPath();g.arc(point[0],point[1],radius,0,TAU);g.fill();}
function arrow(g,from,to,color,width=2) {line(g,[from,to],color,width);const a=Math.atan2(to[1]-from[1],to[0]-from[0]);line(g,[[to[0]-7*Math.cos(a-.5),to[1]-7*Math.sin(a-.5)],to,[to[0]-7*Math.cos(a+.5),to[1]-7*Math.sin(a+.5)]],color,width);}
export function viewPoint(point,view='top') {
  const [x,y,z]=point;if(view==='side')return [z,-y];if(view==='front')return [x,-y];if(view==='isometric')return [(x-z)*Math.SQRT1_2,(x+z)/Math.sqrt(6)-y*Math.sqrt(2/3)];return [x,z];
}
function geometry(scene,time) {
  const polygons=[],edges=[];
  for(const object of scene?.objects||[]) {
    const pose=sampleMotion(object,time),moving=!!object.motion;
    if(object.triangles)for(const triangle of object.triangles)polygons.push({id:object.id,points:triangle.map(point=>moving?transformPoint(point,pose):point),moving});
    else if(object.pos&&object.size) {
      const points=[];for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]) {const local=rotateY([x*object.size[0]/2,y*object.size[1]/2,z*object.size[2]/2],(object.yaw||0)*Math.PI/180),point=object.pos.map((n,i)=>n+local[i]);points.push(moving?transformPoint(point,pose):point);}
      for(let i=0;i<8;i++)for(const bit of [1,2,4])if((i^bit)>i)edges.push({id:object.id,points:[points[i],points[i^bit]],moving,kind:object.kind});
    }
  }
  return {polygons,edges};
}

export function drawTrajectory(element,scene,history,record,view,selectedContact,otherHistory=null) {
  const {g,width:W,height:H}=canvas(element),mesh=geometry(scene,record.time),raw=point=>viewPoint(point,view.kind),path=history.map(r=>raw(r.position)),all=[...path,...mesh.polygons.flatMap(p=>p.points.map(raw)),...mesh.edges.flatMap(p=>p.points.map(raw)),...(otherHistory?.map(r=>raw(r.position))||[])];
  const min=[0,1].map(i=>Math.min(...all.map(p=>p[i]))-40),max=[0,1].map(i=>Math.max(...all.map(p=>p[i]))+40),fit=Math.min((W-50)/Math.max(1,max[0]-min[0]),(H-50)/Math.max(1,max[1]-min[1])),scale=fit*view.zoom;
  const center=view.follow?raw(record.position):view.center||min.map((v,i)=>(v+max[i])/2),projectRaw=point=>[W/2+(point[0]-center[0])*scale,H/2+(point[1]-center[1])*scale],project=point=>projectRaw(raw(point));
  const ideal=85/scale,power=10**Math.floor(Math.log10(ideal)),spacing=[1,2,5,10].map(v=>v*power).find(v=>v>=ideal)||power;
  g.font='10px monospace';g.fillStyle='#698694';
  for(let axis=0;axis<2;axis++) {const extent=(axis===0?W:H)/2/scale,lo=center[axis]-extent,hi=center[axis]+extent;for(let v=Math.ceil(lo/spacing)*spacing;v<=hi;v+=spacing) {const pixel=(axis===0?W:H)/2+(v-center[axis])*scale;line(g,axis===0?[[pixel,0],[pixel,H]]:[[0,pixel],[W,pixel]],'#1b303c',1);}}
  for(const polygon of mesh.polygons) {const points=polygon.points.map(project),selected=polygon.id===selectedContact?.id;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=selected?'#3b697933':'#27455422';g.fill();line(g,[...points,points[0]],selected?'#547f8d':polygon.moving?'#6f614b':'#2b4654',.7);}
  for(const edge of mesh.edges)line(g,edge.points.map(project),edge.id===selectedContact?.id?'#82bfc6':edge.moving?'#8b7550':['teleport','checkpoint','void','booster'].includes(edge.kind)?'#67587b':'#37505c',.9);
  function pathLine(records,override=null) {for(let i=1;i<records.length;i++) {const r=records[i];if(r.events.some(e=>e.type==='teleport'||e.type==='recover')){dot(g,project(r.position),override||'#d6acec',2.5);continue;}line(g,[project(records[i-1].position),project(r.position)],override||contactColors[r.contact]||'#7ac9ca',override?1:2);}}
  if(otherHistory){g.globalAlpha=.6;pathLine(otherHistory,'#c5a1e6');g.globalAlpha=1;}pathLine(history);
  for(let i=1;i<history.length;i++)if(history[i].contacts.length&&history[i].contacts[0]?.id!==history[i-1].contacts[0]?.id)dot(g,project(history[i].position),'#e1bb89',2);
  const current=project(record.position);dot(g,current,'#f1d1a1',5);g.strokeStyle='#15232b';g.lineWidth=2;g.stroke();
  if(selectedContact) {const end=selectedContact.position.map((v,i)=>v+selectedContact.normal[i]*Math.max(60,70/scale));arrow(g,project(selectedContact.position),project(end),'#e3b472',2);}
  const scaleWidth=spacing*scale;line(g,[[16,H-23],[16+scaleWidth,H-23]],'#829aa7',2);g.fillStyle='#9db2bd';g.fillText(spacing.toLocaleString(undefined,{maximumFractionDigits:2})+' units',16,H-8);g.fillStyle='#a8c0cb';g.fillText('t '+record.time.toFixed(4)+' s  /  tick '+record.tick,13,20);
  if(otherHistory){g.fillStyle='#c5a1e6';g.fillText('Purple / other tick rate',Math.max(12,W-175),20);}
  return {project,projectRaw,raw,scale,center:[...center],pathPixels:history.map(r=>project(r.position)),width:W,height:H};
}

export function drawTimeline(element,history,record) {
  const {g,width:W,height:H}=canvas(element),duration=Math.max(history.at(-1).time,.01),x=time=>14+time/duration*(W-28);g.font='10px monospace';
  for(const span of contactTimeline(history)){g.fillStyle=contactColors[span.contact]||'#748da1';g.globalAlpha=.7;g.fillRect(x(span.start),25,Math.max(1,x(span.end)-x(span.start)),19);g.globalAlpha=1;}
  for(const r of history) {if(r.contacts.length)line(g,[[x(r.time),47],[x(r.time),51]],'#aa895f',1);if(r.events.length)line(g,[[x(r.time),12],[x(r.time),55]],'#d6acec',1.2);}
  for(let i=0;i<=4;i++){const time=duration*i/4;g.fillStyle='#8da7b4';g.fillText(time.toFixed(2)+'s',Math.min(W-44,Math.max(2,x(time)-10)),H-8);}
  line(g,[[x(record.time),7],[x(record.time),58]],'#f0d0a1',2);dot(g,[x(record.time),8],'#f0d0a1',3);return {duration,width:W};
}

export function drawPlot(element,series,{xlabel='Time / s',ylabel='',cursor=null,markers=false}={}) {
  const {g,width:W,height:H}=canvas(element),all=series.flatMap(s=>s.data),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),xmin=Math.min(0,...xs),xmax=Math.max(xmin+1,...xs),ymin=Math.min(0,...ys),ymax=Math.max(ymin+1,...ys);
  const x=value=>48+(value-xmin)/(xmax-xmin)*(W-64),y=value=>H-32-(value-ymin)/(ymax-ymin)*(H-62);g.font='10px monospace';g.fillStyle='#91aab7';
  for(let i=0;i<=4;i++){const value=ymin+(ymax-ymin)*i/4;line(g,[[48,y(value)],[W-16,y(value)]],'#213743',1);g.fillText(value.toFixed(Math.abs(value)>100?0:1),3,y(value)+4);}
  for(const [i,s] of series.entries()){line(g,s.data.map(p=>[x(p[0]),y(p[1])]),s.color||'#7ac9ca',2);if(markers)for(const point of s.data)dot(g,[x(point[0]),y(point[1])],s.color||'#7ac9ca',2.5);if(s.label){g.fillStyle=s.color||'#7ac9ca';g.fillText(s.label,48+i*110,15);}}
  if(cursor!==null){line(g,[[x(cursor),25],[x(cursor),H-30]],'#e3b472',1);}
  g.fillStyle='#91aab7';g.fillText(xlabel+' / '+xmin.toFixed(1)+' … '+xmax.toFixed(1),48,H-10);if(ylabel)g.fillText(ylabel,48,series.some(s=>s.label)?29:14);
}

export function drawVectors(element,record,previous,contact=null) {
  const {g,width:W,height:H}=canvas(element),cx=W/2,cy=H/2,velocity=record.velocity,old=previous.velocity,scale=Math.min(W,H)*.35/Math.max(30,Math.hypot(velocity[0],velocity[2]),Math.hypot(old[0],old[2]),contact?Math.hypot(contact.bodyVelocity[0],contact.bodyVelocity[2]):0),to=(v,k)=>[cx+v[0]*k,cy-v[2]*k];
  line(g,[[0,cy],[W,cy]],'#263e4b');line(g,[[cx,0],[cx,H]],'#263e4b');arrow(g,[cx,cy],to(old,scale),'#718b99',1);arrow(g,[cx,cy],to(velocity,scale),'#7ac9ca',2);arrow(g,[cx,cy],to(record.wish,Math.min(W,H)*.25),'#e7bf86',1.5);if(contact&&Math.hypot(contact.bodyVelocity[0],contact.bodyVelocity[2])>1)arrow(g,[cx,cy],to(contact.bodyVelocity,scale),'#c5a1e6',1.5);
  g.font='10px monospace';for(const [i,[color,label]] of [['#7ac9ca','Velocity'],['#e7bf86','Wish'],['#718b99','Previous']].entries()){g.fillStyle=color;g.fillText(label,10+i*80,H-10);}g.fillStyle='#8ea6b2';g.fillText('X →  /  Z ↑',10,15);if(contact){g.fillStyle='#c5a1e6';g.fillText('Purple / surface velocity',10,31);}
}
