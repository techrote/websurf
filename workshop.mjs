import * as T from './vendor/three.module.js';
import {compileScene,stageGeometry} from './scene-compiler.mjs';
import {courses,getCourse} from './courses.mjs';
import {validateDocument,normalizeDocument,diagnoseCourse,LIMITS} from './map-schema.mjs';
import {kinds,rampKinds,triggerKinds,materials,surfaces,surfaceColors,newObject,validateObjects} from './scene-objects.mjs';
import {generateCourse,mutateCourse,generateStressCourse} from './course-generator.mjs';
import {createWorkshopModel} from './workshop-model.mjs';
import {sampleMotion} from './simulation.mjs';
const $=id=>document.getElementById(id),V=(...a)=>new T.Vector3(...a),rad=Math.PI/180;
const stageFields=['X','Y','Z','Yaw °','Length','Width','Slope'];
const profileKeys=['bend','bank','curve','drop','waveHeight','frequency','segments'];
const objectKeys=['x','y','z','yaw','w','h','d','slope','bend','bank','curve','drop','waveHeight','frequency','dx','dy','dz','arrival','strength','gravityScale'];
const motionKeys=['axisX','axisY','axisZ','amplitude','period','phase','rotation'];
let model=createWorkshopModel(getCourse(3)),stageIndex=0,objectIndex=0,selection=new Set(),preview=null,drag=null,dirty=false,needsDraw=false;
let radius=6000,orbitYaw=.8,orbitPitch=.65,center=V(),lastTime=performance.now(),motionTime=0;
const scene=new T.Scene();scene.background=new T.Color(0x101920);
let camera=new T.PerspectiveCamera(55,1,1,100000);
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','Editable course geometry');$('view').append(canvas);
const group=new T.Group(),gizmo=new T.Group();scene.add(group,gizmo,new T.HemisphereLight(0xcbe7ef,0x47515b,2.1));
const sunlight=new T.DirectionalLight(0xffffff,2);sunlight.position.set(1,3,2);scene.add(sunlight);
const grid=new T.GridHelper(30000,60,0x34505b,0x1d303a);grid.material.transparent=true;grid.material.opacity=.45;scene.add(grid);
let meshes=[],dynamic=[],handles=[],compiled;
const ray=new T.Raycaster(),pointer=new T.Vector2();
const current=()=>preview||model.document;
function status(message){$('status').textContent=message;$('viewportHint').textContent=message;}
function safe(fn){return (...args)=>{try{return fn(...args);}catch(e){status(e.message);return null;}};}
function markDirty(){dirty=true;$('save').textContent='Save draft •';}
function fillOptions(id,values){$(id).replaceChildren(...values.map(v=>new Option(typeof v==='string'?v:v[0],typeof v==='string'?v:v[1])));}
function numericFields(id,keys,prefix){for(const key of keys){const label=document.createElement('label');label.textContent=key==='segments'?'segments (0 = auto)':key;const input=document.createElement('input');input.type='number';input.step='any';input.id=prefix+key;label.append(input);$(id).append(label);}}
fillOptions('template',courses.map(c=>[c.name,String(c.index)]));fillOptions('kind',kinds);fillOptions('material',Object.keys(materials));fillOptions('surface',surfaces);fillOptions('stageSurface',surfaces);fillOptions('stageShape',rampKinds);
numericFields('fields',stageFields.map((_,i)=>i),'f');stageFields.forEach((name,i)=>$('f'+i).parentElement.firstChild.textContent=name);
numericFields('profileFields',profileKeys,'p-');numericFields('objectFields',objectKeys,'o-');numericFields('motionFields',motionKeys,'m-');
function syncInspector(){
  const d=current();stageIndex=Math.max(0,Math.min(stageIndex,d.stages.length-1));objectIndex=Math.max(0,Math.min(objectIndex,d.objects.length-1));selection=new Set([...selection].filter(i=>i<d.objects.length));
  $('courseName').value=d.name||'Workshop course';$('courseMode').value=d.mode||'standard';$('theme').value=d.theme;
  $('stage').replaceChildren(...d.stages.map((s,i)=>new Option('Stage '+(i+1)+(s[7].length?'':' · finish'),i)));$('stage').value=stageIndex;
  const s=d.stages[stageIndex],p=d.stageProperties?.[stageIndex]||{},effective=stageGeometry(s,d.theme,p);
  s.slice(0,7).forEach((value,i)=>$('f'+i).value=value);$('links').value=s[7].map(i=>i+1).join(',');
  $('stageShape').value=p.shape||'ramp';$('stageSurface').value=p.surface||'surf';$('linkMode').value=p.linkMode||'teleport';$('stagePolicy').value=p.velocityPolicy||'align';
  $('splitName').value=typeof p.split==='string'?p.split:p.split?'Stage '+(stageIndex+1):'';$('stageCheckpoint').checked=!!p.checkpoint;$('stageScenery').checked=p.scenery!==false;
  for(const k of profileKeys)$('p-'+k).value=effective[k]??({curve:90,waveHeight:80,frequency:1}[k]||0);
  $('object').replaceChildren(...d.objects.map((o,i)=>new Option((i+1)+' · '+(o.label||o.kind),i)));$('object').value=objectIndex;
  setObjectFields(d.objects[objectIndex]||newObject($('kind').value||'wall'));
  $('multiStatus').textContent=selection.size>1?selection.size+' objects selected. Transforms and duplication affect this group.':'Shift-click objects to create a transform group.';
  $('undo').disabled=!model.canUndo;$('redo').disabled=!model.canRedo;
}
function setObjectFields(o){
  $('kind').value=o.kind;$('material').value=o.material;$('surface').value=o.surface||'surf';$('objectLabel').value=o.label||'';$('velocityPolicy').value=o.velocityPolicy||'align';
  for(const k of objectKeys)$('o-'+k).value=o[k]??({curve:90,waveHeight:80,frequency:1,strength:900,gravityScale:1}[k]||0);
  const m=o.motion||{axis:[1,0,0],amplitude:200,period:6,phase:0,rotation:0};$('motionType').value=o.motion?.type||'none';
  for(const [i,k] of ['axisX','axisY','axisZ'].entries())$('m-'+k).value=m.axis[i];for(const k of ['amplitude','period','phase','rotation'])$('m-'+k).value=m[k];
}
function selectTarget(target){$('target').value=target;$('stagePanel').hidden=target!=='stage';$('objectPanel').hidden=target!=='object';$('stageTab').classList.toggle('active',target==='stage');$('objectTab').classList.toggle('active',target==='object');}
function applyStage(){
  const s=stageFields.map((_,i)=>Number($('f'+i).value));s.push($('links').value.trim()?$('links').value.split(',').map(v=>Number(v.trim())-1):[]);
  const p={...(model.document.stageProperties[stageIndex]||{}),shape:$('stageShape').value,surface:$('stageSurface').value,linkMode:$('linkMode').value,velocityPolicy:$('stagePolicy').value,split:$('splitName').value||false,checkpoint:$('stageCheckpoint').checked,scenery:$('stageScenery').checked};
  for(const k of profileKeys)p[k]=Number($('p-'+k).value);if(!p.segments)delete p.segments;
  if(model.edit(d=>{if(stageIndex===0){const before=stageGeometry(d.stages[0],d.theme,d.stageProperties[0]||{}),after=stageGeometry(s,d.theme,p),keys=['x','y','z','yaw','w','d','slope','bend','bank','drop'];if(keys.some(k=>(before[k]??0)!==(after[k]??0))||(before.shape||'ramp')!==(after.shape||'ramp')||(after.shape==='helix'&&(before.curve??90)!==after.curve)||(after.shape==='wave'&&((before.waveHeight??80)!==after.waveHeight||(before.frequency??1)!==after.frequency))){delete d.spawn;delete d.yaw;}}d.stages[stageIndex]=s;d.stageProperties[stageIndex]=p;}))markDirty();refresh();
}
function readObject(){
  const o={...(model.document.objects[objectIndex]||{}),kind:$('kind').value,material:$('material').value,surface:$('surface').value,label:$('objectLabel').value,velocityPolicy:$('velocityPolicy').value};
  for(const k of objectKeys)o[k]=Number($('o-'+k).value);
  if($('motionType').value==='none')delete o.motion;else o.motion={type:$('motionType').value,axis:['axisX','axisY','axisZ'].map(k=>Number($('m-'+k).value)),...Object.fromEntries(['amplitude','period','phase','rotation'].map(k=>[k,Number($('m-'+k).value)]))};
  validateObjects([o]);return o;
}
function applyCourseMeta(){if(model.edit(d=>{d.name=$('courseName').value;d.mode=$('courseMode').value;d.theme=Number($('theme').value);}))markDirty();}
function applySelected(){const meta={name:$('courseName').value,mode:$('courseMode').value,theme:Number($('theme').value)};if($('target').value==='stage')applyStage();else if(model.document.objects[objectIndex]){const o=readObject();if(model.edit(d=>d.objects[objectIndex]=o))markDirty();}if(model.edit(d=>Object.assign(d,meta)))markDirty();}
function refresh({frame=false}={}){syncInspector();draw();designCheck();if(frame)frameAll();}
function loadDocument(d,message='Course loaded'){model.load(d);stageIndex=objectIndex=0;selection.clear();preview=null;motionTime=0;dirty=false;$('save').textContent='Save draft';selectTarget('stage');refresh({frame:true});status(message);}
function designCheck(){
  const result=diagnoseCourse(current());$('diagnostics').replaceChildren(...[...result.errors,...result.warnings].map(message=>{const li=document.createElement('li');li.textContent=message;return li;}));
  const stats=result.stats||{stages:current().stages.length,objects:current().objects.length,triangles:0,moving:0};
  $('metrics').replaceChildren(...[['stages',stats.stages],['objects',stats.objects],['triangles',stats.triangles],['moving',stats.moving]].map(([key,n])=>{const div=document.createElement('div');div.className='metric';const b=document.createElement('b'),span=document.createElement('span');b.textContent=n;span.textContent=key;div.append(b,span);return div;}));return result;
}
function disposeGroup(g){g.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();});g.clear();}
function isSelected(o){return $('target').value==='object'?o.object!==undefined&&selection.has(o.object):o.stage===stageIndex;}
function selectedMeshes(){return meshes.filter(m=>isSelected(m.userData.source)&&(m.userData.source.kind==='ramp'||m.userData.source.object!==undefined));}
function selectionBox(){const box=new T.Box3();for(const m of selectedMeshes())box.expandByObject(m);return box;}
function draw(){
  const d=current();compiled=compileScene(d.stages,d.theme,d.objects,d);disposeGroup(group);meshes=[];dynamic=[];
  for(const o of compiled.objects){
    if($('cut').checked&&['wall','ceiling'].includes(o.kind))continue;
    const trigger=triggerKinds.includes(o.kind),pivot=o.pivot||o.pos||[0,0,0];let geometry;
    if(o.kind==='ramp'){geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(o.triangles.flat().flatMap(p=>p.map((v,i)=>v-pivot[i])),3));geometry.computeVertexNormals();}else geometry=new T.BoxGeometry(...o.size);
    const color=$('classes').checked&&!trigger?(surfaceColors[o.surface]||surfaceColors.surf):o.color;
    const material=new T.MeshStandardMaterial({color,roughness:.8,metalness:.08,side:T.DoubleSide,transparent:trigger,opacity:trigger?.16:1,depthWrite:!trigger});
    if(isSelected(o)){material.emissive.set(0xa96f29);material.emissiveIntensity=.28;}
    const mesh=new T.Mesh(geometry,material);mesh.userData.source=o;group.add(mesh);meshes.push(mesh);setPose(mesh,o,0);if(o.motion)dynamic.push({mesh,o});
    if(trigger||isSelected(o)){const edge=new T.LineSegments(new T.EdgesGeometry(geometry,10),new T.LineBasicMaterial({color:isSelected(o)?0xf0c079:color,transparent:true,opacity:isSelected(o)?.85:.55}));mesh.add(edge);}
    if(o.kind==='teleport'&&$('routes').checked){const pts=[V(...o.pos),V(...o.pos).lerp(V(...o.dest),.5).add(V(0,350,0)),V(...o.dest)];group.add(new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:0xb89ae3,transparent:true,opacity:.55})));}
  }
  if($('routes').checked)d.stages.forEach((s,i)=>{if(d.stageProperties[i]?.linkMode!=='physical')return;for(const j of s[7]){const line=new T.Line(new T.BufferGeometry().setFromPoints([V(s[0],s[1]+80,s[2]),V(...d.stages[j].slice(0,3)).add(V(0,80,0))]),new T.LineDashedMaterial({color:0x7ebaa6,dashSize:80,gapSize:60}));line.computeLineDistances();group.add(line);}});
  const spawnMarker=new T.Mesh(new T.OctahedronGeometry(35),new T.MeshBasicMaterial({color:0xe8f1b4}));spawnMarker.position.set(...compiled.spawn);group.add(spawnMarker);
  grid.position.y=Math.min(...d.stages.map(s=>s[1]-s[5]*s[6]))-500;group.updateMatrixWorld(true);drawGizmo();needsDraw=false;
}
function setPose(mesh,o,time){const pose=sampleMotion(o,time),pivot=pose.pivot,base=o.kind==='ramp'?pivot:o.pos,local=V(...base).sub(V(...pivot)).applyAxisAngle(V(0,1,0),pose.yaw);mesh.position.copy(local).add(V(...pivot)).add(V(...pose.offset));mesh.rotation.y=(o.kind==='ramp'?0:(o.yaw||0)*rad)+pose.yaw;}
function drawGizmo(){
  disposeGroup(gizmo);handles=[];const box=selectionBox();if(box.isEmpty()||['orbit','link'].includes($('tool').value))return;
  const origin=box.getCenter(V()),length=Math.max(160,Math.min(650,radius*.13));
  for(const [axis,direction,color] of [['x',V(1,0,0),0xee9585],['y',V(0,1,0),0x8cd29b],['z',V(0,0,1),0x88baf4]]){
    const end=origin.clone().addScaledVector(direction,length),line=new T.Line(new T.BufferGeometry().setFromPoints([origin,end]),new T.LineBasicMaterial({color,depthTest:false}));line.renderOrder=10;gizmo.add(line);
    const handle=new T.Mesh(new T.BoxGeometry(length*.13,length*.13,length*.13),new T.MeshBasicMaterial({color,depthTest:false}));handle.position.copy(end);handle.renderOrder=11;handle.userData.axis=axis;gizmo.add(handle);handles.push(handle);
  }
}
function frameAll(){const box=new T.Box3().setFromObject(group);box.getCenter(center);radius=Math.max(700,box.getSize(V()).length()*1.15);drawGizmo();}
function frameSelected(){const box=selectionBox();if(box.isEmpty())return;box.getCenter(center);radius=Math.max(500,box.getSize(V()).length()*1.15);drawGizmo();}
function raycast(e,list=meshes){const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects(list,false)[0];}
function choose(o,add=false){if(o.object!==undefined){objectIndex=o.object;selectTarget('object');if(add){if(selection.has(objectIndex))selection.delete(objectIndex);else selection.add(objectIndex);}else selection=new Set([objectIndex]);}else if(o.stage!==undefined){stageIndex=o.stage;selectTarget('stage');}syncInspector();draw();}
$('stageTab').onclick=()=>{selectTarget('stage');draw();};$('objectTab').onclick=()=>{selectTarget('object');if(model.document.objects.length&&!selection.size)selection.add(objectIndex);draw();};
$('target').onchange=()=>{selectTarget($('target').value);if($('target').value==='object'&&model.document.objects.length&&!selection.size)selection.add(objectIndex);draw();};
$('stage').onchange=()=>{stageIndex=Number($('stage').value);selectTarget('stage');refresh();};
$('object').onchange=()=>{objectIndex=Number($('object').value);selection=new Set([objectIndex]);selectTarget('object');refresh();};
$('kind').onchange=()=>setObjectFields({...newObject($('kind').value),x:Number($('o-x').value),y:Number($('o-y').value),z:Number($('o-z').value)});
$('apply').onclick=safe(()=>{applyStage();status('Stage updated. Playtest the new line.');});
$('objectApply').onclick=safe(()=>{if(!model.document.objects[objectIndex])throw Error('Add an object first');const o=readObject();model.edit(d=>d.objects[objectIndex]=o);markDirty();refresh();status('Object updated');});
$('objectAdd').onclick=safe(()=>{applyCourseMeta();const o=readObject(),ids=new Set(model.document.objects.map(o=>o.id));let n=1;while(ids.has('object-'+n))n++;o.id='object-'+n;model.edit(d=>d.objects.push(o));objectIndex=model.document.objects.length-1;selection=new Set([objectIndex]);markDirty();refresh();status('Object added');});
$('add').onclick=safe(()=>{applyStage();stageIndex=model.duplicateStage(stageIndex);markDirty();refresh();status('Stage duplicated. Connect it with the link tool before playtesting.');});
$('remove').onclick=safe(()=>{model.removeStage(stageIndex);markDirty();refresh();status('Stage deleted; affected link indices were repaired.');});
function duplicate(){if($('target').value==='stage'){$('add').click();return;}const indices=selection.size?[...selection]:model.document.objects[objectIndex]?[objectIndex]:[];if(!indices.length)throw Error('Select an object');selection=new Set(model.duplicateObjects(indices));objectIndex=[...selection][0];markDirty();refresh();status('Selection duplicated');}
function deleteSelection(){if($('target').value==='stage'){$('remove').click();return;}model.deleteObjects(selection.size?[...selection]:[objectIndex]);selection.clear();markDirty();refresh();status('Objects deleted');}
$('objectCopy').onclick=safe(duplicate);$('objectRemove').onclick=safe(deleteSelection);
$('undo').onclick=()=>{if(model.undo()){preview=null;markDirty();refresh();status('Undid edit');}};$('redo').onclick=()=>{if(model.redo()){preview=null;markDirty();refresh();status('Redid edit');}};
function replaceCourse(d,message){model.replace(normalizeDocument(d));stageIndex=objectIndex=0;selection.clear();markDirty();refresh({frame:true});status(message);}
$('template').onchange=safe(()=>replaceCourse(getCourse(Number($('template').value)),'Template loaded. Previous work is available through Undo.'));
for(const id of ['courseName','courseMode','theme'])$(id).onchange=safe(()=>{applyCourseMeta();refresh();});
$('generate').onclick=safe(()=>replaceCourse(generateCourse($('seed').value,{count:Number($('generateCount').value),technical:$('technical').checked}),'Seeded descent generated. Inspect routes, then playtest.'));
$('stress').onclick=safe(()=>replaceCourse(generateStressCourse($('seed').value),'LAB stress specimen: 64 stages, 128 objects. Profile cost in gameplay.'));
$('mutate').onclick=safe(()=>replaceCourse(mutateCourse(model.document,$('seed').value,Number($('mutationAmount').value)),'Course mutated. The seed and parent identity are included in exported JSON.'));
function pack(){applySelected();const d=normalizeDocument(model.document),check=diagnoseCourse(d);if(!check.valid)throw Error(check.errors.join('\n'));return d;}
function save(){const d=pack();localStorage.setItem('websurf-workshop',JSON.stringify(d));dirty=false;$('save').textContent='Save draft';status('Saved locally · '+d.name);return d;}
$('save').onclick=safe(save);$('play').onclick=safe(()=>{save();location.href='index.html?workshop=1';});
$('validate').onclick=safe(()=>{applySelected();const check=designCheck();status(check.valid?'Topology and geometry valid. '+check.warnings.length+' design hint(s). Human completion needs playtesting.':check.errors.join('\n'));});
$('export').onclick=safe(()=>{const d=pack(),url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=(d.name||'websurf-course').replace(/[^a-zA-Z0-9_-]+/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('JSON exported');});
async function importFile(file){try{if(!file)return;if(file.size>LIMITS.bytes)throw Error('File too large: maximum 750 KB');const d=normalizeDocument(JSON.parse(await file.text()));replaceCourse(d,'Imported course. Undo restores the previous map.');}catch(e){status('Import rejected: '+e.message);}}
$('import').onchange=e=>importFile(e.target.files[0]);$('view').ondragover=e=>{e.preventDefault();$('dropOverlay').hidden=false;};$('view').ondragleave=()=>{$('dropOverlay').hidden=true;};$('view').ondrop=e=>{e.preventDefault();$('dropOverlay').hidden=true;importFile(e.dataTransfer.files[0]);};
for(const id of ['routes','classes','cut'])$(id).onchange=draw;$('tool').onchange=drawGizmo;$('frame').onclick=frameAll;$('frameSelected').onclick=frameSelected;
$('cameraMode').onchange=()=>{camera=$('cameraMode').value==='Orbit'?new T.PerspectiveCamera(55,1,1,100000):new T.OrthographicCamera(-1,1,1,-1,1,100000);};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),snap=(v,step)=>step>0?Math.round(v/step)*step:v;
function dragDelta(dx,dy,axis,origin){
  const scale=radius/Math.max(1,canvas.clientHeight),right=V(1,0,0).applyQuaternion(camera.quaternion),up=V(0,1,0).applyQuaternion(camera.quaternion);
  if(axis==='screen')return right.multiplyScalar(dx*scale).addScaledVector(up,-dy*scale);
  const direction=V(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0),a=origin.clone().project(camera),b=origin.clone().addScaledVector(direction,100).project(camera),sx=(b.x-a.x)*canvas.clientWidth/2,sy=-(b.y-a.y)*canvas.clientHeight/2,len=sx*sx+sy*sy;
  return direction.multiplyScalar(len>4?(dx*sx+dy*sy)/len*100:(dx-dy)*scale);
}
function transformDraft(e){
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,step=Math.max(0,Number($('snap').value)||0),angle=Math.max(0,Number($('angleSnap').value)||0),next=structuredClone(drag.document),tool=drag.tool;
  const delta=dragDelta(dx,dy,drag.axis,drag.origin),factor=clamp(Math.exp((dx-dy)*.004),.2,5),rotation=snap(dx*.4,angle);
  if(drag.target==='stage'){
    const s=next.stages[stageIndex],p=next.stageProperties[stageIndex]||{};next.stageProperties[stageIndex]=p;
    if(tool==='move')for(let i=0;i<3;i++)s[i]=clamp(snap(s[i]+delta.getComponent(i),step),-12000,12000);
    if(tool==='rotate')s[3]=clamp(s[3]+rotation,-360,360);
    if(tool==='scale'){s[4]=clamp(s[4]*factor,200,5000);s[5]=clamp(s[5]*factor,80,1500);if(p.drop)p.drop=clamp(p.drop*factor,-1200,4000);}
    if(tool==='width')s[5]=clamp(snap(s[5]+dx*radius/canvas.clientHeight,step),80,1500);
    if(tool==='slope')s[6]=clamp(s[6]-dy*.01,.2,4);
    if(tool==='bend')p.bend=clamp(snap((p.bend||0)+dx*radius/canvas.clientHeight,step),-1000,1000);
    if(tool==='bank')p.bank=clamp(snap((p.bank||0)-dy*radius/canvas.clientHeight,step),-500,500);
    if(stageIndex===0){delete next.spawn;delete next.yaw;}
  }else for(const i of drag.selection){
    const o=next.objects[i];if(!o)continue;
    if(tool==='move')for(const [j,k]of ['x','y','z'].entries())o[k]=clamp(snap(o[k]+delta.getComponent(j),step),-12000,12000);
    if(tool==='rotate'){o.yaw=clamp(o.yaw+rotation,-360,360);if(drag.selection.length>1){const pos=V(o.x,o.y,o.z).sub(drag.origin).applyAxisAngle(V(0,1,0),rotation*rad).add(drag.origin);o.x=clamp(pos.x,-12000,12000);o.z=clamp(pos.z,-12000,12000);}}
    if(tool==='scale'){for(const k of ['w','h','d'])o[k]=clamp(o[k]*factor,16,5000);if(drag.selection.length>1)for(const [j,k]of ['x','y','z'].entries())o[k]=clamp(drag.origin.getComponent(j)+(o[k]-drag.origin.getComponent(j))*factor,-12000,12000);}
    if(tool==='width')o.w=clamp(snap(o.w+dx*radius/canvas.clientHeight,step),16,5000);
    if(tool==='slope')o.slope=clamp(o.slope-dy*.01,.2,4);
    if(tool==='bend')o.bend=clamp(snap(o.bend+dx*radius/canvas.clientHeight,step),-1000,1000);
    if(tool==='bank')o.bank=clamp(snap(o.bank-dy*radius/canvas.clientHeight,step),-500,500);
  }
  try{validateDocument(next,{topology:false});preview=next;needsDraw=true;}catch(error){status(error.message+' · previous valid position retained');}
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
  canvas.focus();canvas.setPointerCapture(e.pointerId);const handle=raycast(e,handles),hit=raycast(e),tool=$('tool').value;
  if(e.button===0&&tool==='link'){
    if(hit?.object.userData.source.stage!==undefined){const destination=hit.object.userData.source.stage;safe(()=>{model.linkStages(stageIndex,destination);markDirty();refresh();status('Linked stage '+(stageIndex+1)+' → '+(destination+1));})();}return;
  }
  if(e.button===0&&tool!=='orbit'){
    if(hit&&!handle&&!isSelected(hit.object.userData.source))choose(hit.object.userData.source,e.shiftKey);
    if($('target').value==='object'&&!selection.size)return;
    $('animate').checked=false;const box=selectionBox();if(box.isEmpty())return;
    drag={mode:'edit',tool,target:$('target').value,axis:handle?.object.userData.axis||$('axis').value,origin:box.getCenter(V()),selection:[...selection],document:structuredClone(model.document),x:e.clientX,y:e.clientY,pointerId:e.pointerId};return;
  }
  drag={mode:e.button===2||e.shiftKey&&!hit?'pan':'orbit',x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,distance:0,pointerId:e.pointerId,shift:e.shiftKey};
};
canvas.onpointermove=e=>{
  if(!drag)return;if(drag.mode==='edit'){transformDraft(e);return;}
  const dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY;drag.distance+=Math.abs(dx)+Math.abs(dy);drag.lastX=e.clientX;drag.lastY=e.clientY;
  if(drag.mode==='pan')center.sub(dragDelta(dx,dy,'screen',center));else{orbitYaw-=dx*.006;orbitPitch=clamp(orbitPitch+dy*.006,.05,1.5);}
};
function endDrag(e,cancel=false){
  if(!drag)return;
  if(drag.mode==='edit'){
    if(!cancel&&preview){if(model.replace(preview))markDirty();status('Transform applied');}else if(cancel)status('Transform cancelled');
    preview=null;drag=null;refresh();
  }else{if(!cancel&&drag.distance<5){const hit=raycast(e);if(hit)choose(hit.object.userData.source,drag.shift);}drag=null;}
  if(e.pointerId!==undefined&&canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
}
canvas.onpointerup=e=>endDrag(e);canvas.onpointercancel=e=>endDrag(e,true);
canvas.onwheel=e=>{e.preventDefault();radius=clamp(radius*Math.exp(e.deltaY*.001),200,60000);drawGizmo();};
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&drag){endDrag({pointerId:drag.pointerId},true);e.preventDefault();return;}
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();$('redo').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();$('save').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyD'){e.preventDefault();safe(duplicate)();return;}
  if(e.code==='Delete'||e.code==='Backspace'){e.preventDefault();safe(deleteSelection)();return;}
  if(e.code==='KeyF'){frameSelected();return;}
  const tools={KeyW:'move',KeyE:'rotate',KeyR:'scale',KeyQ:'orbit'};if(tools[e.code]){$('tool').value=tools[e.code];drawGizmo();}
});
function frame(now){
  requestAnimationFrame(frame);const w=$('view').clientWidth,h=$('view').clientHeight,dpr=renderer.getPixelRatio();
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr))renderer.setSize(w,h);
  const mode=$('cameraMode').value,aspect=w/Math.max(1,h);
  if(camera.isOrthographicCamera){camera.left=-radius*.5*aspect;camera.right=radius*.5*aspect;camera.top=radius*.5;camera.bottom=-radius*.5;}else camera.aspect=aspect;
  camera.updateProjectionMatrix();camera.up.set(0,1,0);
  const direction=mode==='Top'?V(0,1,0):mode==='Front'?V(0,0,1):mode==='Side'?V(1,0,0):V(Math.sin(orbitYaw)*Math.cos(orbitPitch),Math.sin(orbitPitch),Math.cos(orbitYaw)*Math.cos(orbitPitch));
  if(mode==='Top')camera.up.set(0,0,-1);camera.position.copy(center).addScaledVector(direction,radius);camera.lookAt(center);camera.updateMatrixWorld();
  if(needsDraw)draw();
  if($('animate').checked){motionTime+=Math.min(.1,(now-lastTime)/1000);for(const {mesh,o}of dynamic)setPose(mesh,o,motionTime);}else if(motionTime!==0){motionTime=0;for(const {mesh,o}of dynamic)setPose(mesh,o,0);}
  lastTime=now;renderer.render(scene,camera);$('viewBadge').firstChild.textContent=mode.toUpperCase()+' ';
}
$('template').value='3';
try{const saved=localStorage.getItem('websurf-workshop');if(saved)loadDocument(JSON.parse(saved),'Saved draft restored.');else loadDocument(getCourse(3),'Choose a template, then shape the line.');}catch(e){loadDocument(getCourse(3),'Saved draft unavailable: '+e.message);}
if(new URLSearchParams(location.search).has('test'))window.workshopTest={
  document:()=>structuredClone(model.document),validate:()=>diagnoseCourse(model.document),
  selectStage(i){stageIndex=i;selectTarget('stage');refresh();},selectObject(i){objectIndex=i;selection=new Set([i]);selectTarget('object');refresh();},
  import(d){replaceCourse(normalizeDocument(d),'Test import');},stats:()=>({renderCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,selectedStage:stageIndex,selectedObjects:[...selection],canUndo:model.canUndo,canRedo:model.canRedo}),
  projectStage(i){const s=model.document.stages[i];return V(s[0],s[1],s[2]).project(camera).toArray();}
};
requestAnimationFrame(frame);
