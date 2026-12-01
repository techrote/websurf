import {accelerate,optimalAngle} from './physics.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';
import {createLabExperiment,experimentDefinitions,compareTickRates} from './lab-experiments.mjs';
const $=id=>document.getElementById(id),rad=Math.PI/180;
const params={hz:66,initial:650,angle:90,accel:150,wish:250,cap:30,slope:55,bend:280,bank:130};
for(const d of experimentDefinitions)$('mode').add(new Option(d.name,d.id));
const rateLabel=document.createElement('label');rateLabel.textContent='Tick rate';const rate=document.createElement('select');rate.id='hz';for(const hz of [66,100])rate.add(new Option(hz+' Hz',hz));rate.onchange=()=>{params.hz=Number(rate.value);reset()};rateLabel.append(rate);$('controls').append(rateLabel);
const specs=[['initial','Initial speed',0,3500,10],['angle','Wish angle / degrees',-180,180,1],['accel','Air acceleration',0,200,1],['wish','Uncapped wish speed',0,500,5],['cap','Projected speed cap',0,100,1],['slope','Ramp angle / degrees',10,75,1],['bend','Ribbon bend',-1000,1000,20],['bank','Ribbon bank',-400,400,10]];
const controlLabels={};for(const [id,name,min,max,step] of specs){const label=document.createElement('label');label.textContent=name;const out=document.createElement('output');out.textContent=params[id];label.append(out);const input=document.createElement('input');Object.assign(input,{type:'range',min,max,step,value:params[id],id:'parameter-'+id});input.oninput=()=>{params[id]=Number(input.value);out.textContent=input.value;reset()};label.append(input);$('controls').append(label);controlLabels[id]=label;}
let fixture=null,v=[0,0,0],p=[0,0,0],normal=[0,0,0],tick=0,history=[],running=false,last=0,acc=0,w=[0,0,0],before=[0,0,0],gain=0,projection=0,contact='AIR',events=[];
function sample(){return {tick,time:tick/params.hz,p:[...p],v:[...v],normal:[...normal],speed:Math.hypot(v[0],v[2]),projection,gain,contact,events:events.map(e=>e.type).join('|'),candidates:fixture?.sim.state.metrics.candidates??0,contacts:fixture?.sim.state.metrics.contacts??0};}
function reset(){
 running=false;acc=0;$('run').textContent='Run';tick=0;w=[0,0,0];normal=[0,0,0];events=[];gain=projection=0;contact='AIR';
 const mode=$('mode').value,air=mode==='air';fixture=air?null:createLabExperiment(mode,{...params,teleportPolicy:$('teleportPolicy').value});v=air?[params.initial,0,0]:[...fixture.sim.state.velocity];p=air?[0,0,0]:[...fixture.sim.state.position];before=[...v];history=[sample()];
 $('description').textContent=air?'The explicit air-acceleration primitive. Wish direction adds only its remaining projected speed budget; existing perpendicular velocity is preserved.':fixture.definition.description;
 $('identity').textContent=PHYSICS_VERSION+' / '+params.hz+' Hz / '+(air?'primitive experiment':'gameplay simulation');
 for(const k of ['accel','wish','cap'])controlLabels[k].hidden=!air;controlLabels.slope.hidden=air;controlLabels.bend.hidden=mode!=='curve';controlLabels.bank.hidden=mode!=='bank';$('teleportPolicy').parentElement.hidden=mode!=='teleport';$('comparison').textContent='Choose a geometry experiment and compare.';draw();
}
function direction(policy){const base=Math.atan2(v[2],v[0]);let a=params.angle*rad;if(policy==='relative')a+=base;if(policy==='optimal')a=base+optimalAngle(Math.hypot(v[0],v[2]),fixture?30:params.cap,(fixture?150*250:params.accel*params.wish)/params.hz);return [Math.cos(a),0,Math.sin(a)];}
function step(){
 if(tick>=params.hz*30||fixture?.sim.state.done){running=false;$('run').textContent='Run';return;}
 before=[...v];const policy=$('policy').value;
 if(fixture){let input;if(policy==='course'){input=fixture.script(tick+1,fixture.sim.state);const yaw=input.yaw??fixture.sim.state.yaw,forward=input.forward||0,strafe=input.strafe||0;xwish(-Math.sin(yaw)*forward+Math.cos(yaw)*strafe,-Math.cos(yaw)*forward-Math.sin(yaw)*strafe);}else{w=direction(policy);input={forward:1,yaw:Math.atan2(-w[0],-w[2])};}projection=v[0]*w[0]+v[2]*w[2];const s=fixture.sim.step(input);v=[...s.velocity];p=[...s.position];normal=[...s.normal];contact=s.contact;events=[...s.events];tick=s.tick;}
 else{w=direction(policy==='course'?'fixed':policy);projection=v[0]*w[0]+v[2]*w[2];v=accelerate(v,w,params.cap,params.accel*params.wish/params.hz);v=v.map(x=>Math.max(-3500,Math.min(3500,x)));p=p.map((x,i)=>x+v[i]/params.hz);tick++;}
 gain=Math.hypot(v[0],v[2])-Math.hypot(before[0],before[2]);history.push(sample());
}
function xwish(x,z){const n=Math.hypot(x,z);w=n?[x/n,0,z/n]:[0,0,0];}
function canvas(id){const c=$(id),d=Math.min(devicePixelRatio||1,2),width=Math.max(1,c.clientWidth),height=Math.max(1,c.clientHeight);c.width=Math.round(width*d);c.height=Math.round(height*d);const g=c.getContext('2d');g.scale(d,d);return [g,width,height];}
function line(g,points,color,width=1.5){g.beginPath();g.strokeStyle=color;g.lineWidth=width;points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();}
function plot(id,data,xlabel,ylabel){
 const [g,W,H]=canvas(id),xs=data.map(q=>q[0]),ys=data.map(q=>q[1]),xmin=Math.min(...xs),xmax=Math.max(xmin+1,...xs),ymin=Math.min(...ys,0),ymax=Math.max(ymin+1,...ys);
 const x=a=>48+(a-xmin)/(xmax-xmin)*(W-64),y=a=>H-32-(a-ymin)/(ymax-ymin)*(H-54);g.fillStyle='#8ca4b0';g.font='10px monospace';
 for(let i=0;i<=4;i++){const value=ymin+(ymax-ymin)*i/4;line(g,[[48,y(value)],[W-16,y(value)]],'#213743',1);g.fillText(value.toFixed(Math.abs(value)>100?0:1),3,y(value)+4);}
 line(g,data.map(q=>[x(q[0]),y(q[1])]),'#7ac9ca',2);g.fillText(xlabel+' / '+xmin.toFixed(1)+' … '+xmax.toFixed(1),48,H-10);g.fillText(ylabel,48,13);
}
function trajectory(){
 const [g,W,H]=canvas('trajectory'),points=history.map(q=>[q.p[0],q.p[2]]);let geometry=[];
 if(fixture)for(const o of fixture.scene.objects)if(o.triangles)for(let i=0;i<o.triangles.length;i+=Math.max(1,Math.floor(o.triangles.length/120)))geometry.push(o.triangles[i].map(p=>[p[0],p[2]]));
 const all=[...points,...geometry.flat()],minX=Math.min(...all.map(q=>q[0]))-50,maxX=Math.max(...all.map(q=>q[0]))+50,minZ=Math.min(...all.map(q=>q[1]))-50,maxZ=Math.max(...all.map(q=>q[1]))+50,scale=Math.min((W-40)/Math.max(1,maxX-minX),(H-36)/Math.max(1,maxZ-minZ));
 const project=q=>[W/2+(q[0]-(minX+maxX)/2)*scale,H/2+(q[1]-(minZ+maxZ)/2)*scale];
 for(const t of geometry)line(g,[...t,t[0]].map(project),'#263e4b',.7);line(g,points.map(project),'#7ac9ca',2);const q=project(points.at(-1));g.fillStyle='#ecc08c';g.beginPath();g.arc(q[0],q[1],4,0,Math.PI*2);g.fill();g.fillStyle='#8ca4b0';g.font='10px monospace';g.fillText('X →  /  −Z ↑  /  position dot',12,H-10);
}
function draw(){
 const [g,W,H]=canvas('vectors'),cx=W/2,cy=H/2,scale=Math.min(W,H)*.37/Math.max(30,Math.hypot(v[0],v[2]),Math.hypot(before[0],before[2]));line(g,[[0,cy],[W,cy]],'#263e4b');line(g,[[cx,0],[cx,H]],'#263e4b');g.font='10px monospace';
 function arrow(a,k,color,label){const x=cx+a[0]*k,y=cy-a[2]*k,ang=Math.atan2(cy-y,x-cx);line(g,[[cx,cy],[x,y],[x-8*Math.cos(ang-.5),y+8*Math.sin(ang-.5)]],color);line(g,[[x,y],[x-8*Math.cos(ang+.5),y+8*Math.sin(ang+.5)]],color);g.fillStyle=color;if(label)g.fillText(label,Math.min(W-70,Math.max(5,x+5)),Math.max(12,y-5));}
 arrow(before,scale,'#75909d','');g.fillStyle='#75909d';g.fillText('gray / previous velocity',10,H-10);arrow(v,scale,'#7ac9ca','velocity');arrow(w,Math.min(W,H)*.27,'#ecc08c','wish');
 const s=fixture?.sim.state,projected=Math.sqrt(Math.max(0,v.reduce((sum,n)=>sum+n*n,0)-v.reduce((sum,n,i)=>sum+n*normal[i],0)**2));
 $('stats').textContent='Tick '+tick+' | t '+(tick/params.hz).toFixed(3)+' s | '+params.hz+' Hz\nVelocity '+v.map(x=>x.toFixed(2)).join(', ')+' u/s\nNormal   '+normal.map(x=>x.toFixed(3)).join(', ')+' | '+contact+'\nWish projection '+projection.toFixed(2)+' | Δ speed '+gain.toFixed(4)+' u/s\nSurface-projected speed '+(contact==='AIR'?'—':projected.toFixed(2))+' u/s'+(s?'\nCandidates '+s.metrics.candidates+' | contacts '+s.metrics.contacts+' | slices '+s.metrics.motionSlices+'\nFalls '+s.falls+' | '+(s.invalid?'INVALID: '+s.invalid:s.assisted?'ASSISTED':'CLEAN'):'')+(events.length?'\nEvents '+events.map(e=>e.type).join(', '):'');
 $('badge').textContent=s?.invalid?'INVALID':running?'RUNNING':tick?'PAUSED':'READY';trajectory();plot('speed',history.map(q=>[q.time,q.speed]),'Time / s','Speed / u/s');
 const speed=Math.hypot(v[0],v[2]),cap=fixture?30:params.cap,budget=(fixture?150*250:params.accel*params.wish)/params.hz;
 plot('gain',Array.from({length:181},(_,i)=>{const a=i*rad,q=accelerate([speed,0,0],[Math.cos(a),0,Math.sin(a)],cap,budget);return [i,Math.hypot(q[0],q[2])-speed];}),'Wish angle / degrees','Gain / u/s');$('threshold').textContent='Optimal horizontal one-tick angle '+(optimalAngle(speed,cap,budget)/rad).toFixed(2)+'°. This primitive prediction excludes collision and gravity.';
}
$('run').onclick=()=>{running=!running;acc=0;$('run').textContent=running?'Pause':'Run';draw();};$('step').onclick=()=>{running=false;$('run').textContent='Run';step();draw();};$('reset').onclick=reset;$('mode').onchange=reset;$('policy').onchange=reset;$('teleportPolicy').onchange=reset;
$('export').onclick=()=>{const rows=history.map(q=>[PHYSICS_VERSION,params.hz,$('mode').value,q.tick,q.time,...q.p,...q.v,...q.normal,q.speed,q.projection,q.gain,q.contact,q.events,q.candidates,q.contacts].join(','));const text='physics_version,hz,experiment,tick,time,x,y,z,vx,vy,vz,nx,ny,nz,horizontal_speed,wish_projection,speed_gain,contact,events,candidates,contacts\n'+rows.join('\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='websurf-'+$('mode').value+'-'+params.hz+'hz.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('compare').onclick=()=>{if(!fixture){$('comparison').textContent='Choose a finite-geometry experiment to compare both gameplay tick rates.';return;}const rows=compareTickRates($('mode').value,{...params,teleportPolicy:$('teleportPolicy').value});const table=document.createElement('table');const head=document.createElement('tr');for(const title of ['Hz','Position X / Y / Z','Speed','Peak','Contacts','Falls','Status']){const th=document.createElement('th');th.textContent=title;head.append(th);}table.append(head);for(const r of rows){const tr=document.createElement('tr');for(const value of [r.hz,r.position.map(x=>x.toFixed(1)).join(' / '),r.horizontalSpeed.toFixed(1),r.peak.toFixed(1),r.contacts,r.falls,r.invalid||'measured']){const td=document.createElement('td');td.textContent=value;tr.append(td);}table.append(tr);}$('comparison').replaceChildren(table);};
window.addEventListener('resize',draw);function loop(now){if(running){acc+=Math.min(.1,(now-last)/1000);while(acc>=1/params.hz&&running){step();acc-=1/params.hz;}draw();}last=now;requestAnimationFrame(loop);}reset();requestAnimationFrame(loop);
