import * as T from './vendor/three.module.js';
import {compileScene,stageGeometry,stageFaceGeometry,stageFrame,stageConnection,resolveObjectAnchor} from './scene-compiler.mjs';
import {courses,getCourse} from './courses.mjs';
import {validateDocument,normalizeDocument,diagnoseCourse,LIMITS} from './map-schema.mjs';
import {kinds,rampKinds,triggerKinds,materials,surfaces,surfaceColors,newObject,validateObjects,validateAnchor,transitionKeys,rampTriangles,rampPoint} from './scene-objects.mjs';
import {generateCourse,mutateCourse,generateStressCourse} from './course-generator.mjs';
import {createWorkshopModel,transformSelection} from './workshop-model.mjs';
import {sampleMotion} from './simulation.mjs';
import {hashData} from './replay.mjs';
import {createXenoSession} from './xenofx-session.mjs';
import {createXenoPreview} from './xenofx-preview.mjs';
import {createXenoscapeLandmarks} from './xenoscape-landmarks.mjs';
import {XENOSCAPE_PRESETS, getXenoscapePreset} from './xenoscape-catalogue.mjs';
import {getXenoscapeCourseVisuals, sampleXenoscapeRegion} from './xenoscape-course-visuals.mjs';
import {openCourseCollection} from './course-collection.mjs';
import {makeCourseLink} from './course-sharing.mjs';
import {profileTools,profileHandle,projectedProfileDelta,applyProfileDelta} from './workshop-handles.mjs';
import {stageAttachmentFromHit} from './workshop-surface-pick.mjs';
import {makeStagePractice} from './stage-practice.mjs';
import {practicePreviewPose} from './workshop-practice-preview.mjs';
const $=id=>document.getElementById(id),V=(...a)=>new T.Vector3(...a),rad=Math.PI/180;
const stageFields=['X','Y','Z','Yaw °','Length','Width','Slope'];
const profileKeys=['bend','bank','curve','drop','waveHeight','frequency','segments'];
const transitionFields=transitionKeys.filter(key=>key!=='transitionEase');
const fieldLabels={endWidth:'End width',endSlope:'End slope',bankStart:'Entry bank · units',bankEnd:'Exit bank · units',entryGrade:'Entry grade',exitGrade:'Exit grade'};
const objectKeys=['x','y','z','yaw','w','h','d','slope','bend','bank','curve','drop','waveHeight','frequency','dx','dy','dz','arrival','strength','gravityScale'];
const motionKeys=['axisX','axisY','axisZ','amplitude','period','phase','rotation'];
const worldPoseKeys=['x','y','z','yaw'];
const anchorFormIds=['anchorStage','anchorT','anchorSide','anchorAcross','anchorHeight','anchorYaw'];
let model=createWorkshopModel(getCourse(3)),stageIndex=0,objectIndex=0,selection=new Set(),stageSelection=new Set([0]),preview=null,connectionPreview=null,clipboard=null,drag=null,dirty=false,needsDraw=false;
let saveTimer=null,collectionPromise=null,importGeneration=0;
let stageSnapshot=null,objectSnapshot=null;
let attachmentPick=null,attachmentPreview=null,attachmentGroup=null;
let entryPreview=null;
let radius=6000,orbitYaw=.8,orbitPitch=.65,center=V(),lastTime=performance.now(),motionTime=0;
const scene=new T.Scene();scene.background=new T.Color(0x101920);
let camera=new T.PerspectiveCamera(55,1,1,100000);
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','Editable course geometry');$('view').append(canvas);
const group=new T.Group(),gizmo=new T.Group();scene.add(group,gizmo,new T.HemisphereLight(0xcbe7ef,0x47515b,2.1));
const entryGroup=new T.Group();entryGroup.visible=false;scene.add(entryGroup);
const sunlight=new T.DirectionalLight(0xffffff,2);sunlight.position.set(1,3,2);scene.add(sunlight);
const grid=new T.GridHelper(30000,60,0x34505b,0x1d303a);grid.material.transparent=true;grid.material.opacity=.45;scene.add(grid);
const xenoPreview=createXenoPreview({renderer,scene,camera:()=>camera}), xenoDecorations=createXenoscapeLandmarks(scene);
const xeno=createXenoSession({container:$('xenofx-editor'),world:xenoPreview,presets:XENOSCAPE_PRESETS,getPreset:getXenoscapePreset,getCourseVisuals:getXenoscapeCourseVisuals,sampleRegion:sampleXenoscapeRegion,backend:'webgl',onDecorations:items=>xenoDecorations.load(items)});
let xenoCourseHash='';
let meshes=[],dynamic=[],handles=[],compiled;
const ray=new T.Raycaster(),pointer=new T.Vector2();
const current=()=>preview||model.document;
function status(message){$('status').textContent=message;$('viewportHint').textContent=message;}
function safe(fn){return (...args)=>{try{const result=fn(...args);return result?.catch?result.catch(error=>{status(error.message);return null;}):result;}catch(e){status(e.message);return null;}};}
function markDirty(){if(attachmentPick&&attachmentPick.document!==model.document)cancelAttachmentPick('Surface pick cancelled because the course changed.');connectionPreview=null;dirty=true;$('save').textContent='Save draft •';clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{persistDraft(normalizeDocument(model.document,{topology:false}));}catch(error){status('Draft could not be saved: '+error.message+' Export JSON to keep a file copy.');}},400);}
function fillOptions(id,values){$(id).replaceChildren(...values.map(v=>new Option(typeof v==='string'?v:v[0],typeof v==='string'?v:v[1])));}
function numericFields(id,keys,prefix){for(const key of keys){const label=document.createElement('label');label.textContent=fieldLabels[key]||(key==='segments'?'segments (0 = auto)':key);const input=document.createElement('input');input.type='number';input.step='any';input.id=prefix+key;label.append(input);$(id).append(label);}}
function formState(ids){return JSON.stringify(ids.map(id=>$(id).type==='checkbox'?$(id).checked:$(id).value));}
const stageFormIds=[...stageFields.map((_,i)=>'f'+i),...profileKeys.map(key=>'p-'+key),...transitionFields.map(key=>'p-'+key),'links','stageShape','stageSurface','linkMode','stagePolicy','splitName','stageCheckpoint','stageScenery','transitionEase'];
const objectFormIds=[...objectKeys.map(key=>'o-'+key),...transitionFields.map(key=>'o-'+key),...motionKeys.map(key=>'m-'+key),...anchorFormIds,'kind','material','surface','objectLabel','velocityPolicy','motionType','objectTransitionEase'];
fillOptions('template',[['Load a template…',''],...courses.map(c=>[c.name,String(c.index)])]);fillOptions('kind',kinds);fillOptions('material',Object.keys(materials));fillOptions('surface',surfaces);fillOptions('stageSurface',surfaces);fillOptions('stageShape',rampKinds);
numericFields('fields',stageFields.map((_,i)=>i),'f');stageFields.forEach((name,i)=>$('f'+i).parentElement.firstChild.textContent=name);
numericFields('profileFields',profileKeys,'p-');numericFields('objectFields',objectKeys,'o-');numericFields('motionFields',motionKeys,'m-');
numericFields('transitionFields',transitionFields,'p-');numericFields('objectTransitionFields',transitionFields,'o-');
function syncInspector(){
  const d=current();stageIndex=Math.max(0,Math.min(stageIndex,d.stages.length-1));objectIndex=Math.max(0,Math.min(objectIndex,d.objects.length-1));selection=new Set([...selection].filter(i=>i<d.objects.length));stageSelection=new Set([...stageSelection].filter(i=>i<d.stages.length));
  $('template').value='';
  if($('target').value==='stage'&&!stageSelection.size)stageSelection.add(stageIndex);
  $('courseName').value=d.name||'Workshop course';$('courseMode').value=d.mode||'standard';$('theme').value=d.theme;
  $('stage').replaceChildren(...d.stages.map((s,i)=>new Option('Stage '+(i+1)+(s[7].length?'':' · finish'),i)));$('stage').value=stageIndex;
  const destination=Number($('connectTarget').value);$('connectTarget').replaceChildren(...d.stages.flatMap((_,i)=>i===stageIndex?[]:[new Option('Stage '+(i+1),i)]));
  $('connectTarget').value=String(d.stages[destination]&&destination!==stageIndex?destination:d.stages[stageIndex][7][0]??(stageIndex===0?1:0));
  $('previewConnection').disabled=$('applyConnection').disabled=d.stages.length<2;
  $('stageMultiStatus').textContent=stageSelection.size>1?stageSelection.size+' stages selected. Drag transforms act on the group; numerical fields edit Stage '+(stageIndex+1)+'.':'Shift-click ramps for a stage group. Numerical fields edit the active stage.';
  $('practiceHeading').textContent='Practice stage '+(stageIndex+1);$('practiceSelected').textContent='Practice stage '+(stageIndex+1)+' ↗';
  const s=d.stages[stageIndex],p=d.stageProperties?.[stageIndex]||{},effective=stageGeometry(s,d.theme,p);
  s.slice(0,7).forEach((value,i)=>$('f'+i).value=value);$('links').value=s[7].map(i=>i+1).join(',');
  $('stageShape').value=p.shape||'ramp';$('stageSurface').value=p.surface||'surf';$('linkMode').value=p.linkMode||(s[7].length?'teleport':'physical');$('stagePolicy').value=p.velocityPolicy||'align';
  $('splitName').value=typeof p.split==='string'?p.split:p.split?'Stage '+(stageIndex+1):'';$('stageCheckpoint').checked=!!p.checkpoint;$('stageScenery').checked=p.scenery!==false;
  for(const k of profileKeys)$('p-'+k).value=effective[k]??({curve:90,waveHeight:80,frequency:1}[k]||0);
  for(const k of transitionFields)$('p-'+k).value=p[k]??'';$('transitionEase').value=p.transitionEase||'';
  $('object').replaceChildren(...d.objects.map((o,i)=>new Option((i+1)+' · '+(o.label||o.kind),i)));$('object').value=objectIndex;
  setObjectFields(d.objects[objectIndex]||newObject($('kind').value||'wall'));
  const attachedCount=selectedAttachedObjects().length;
  $('multiStatus').textContent=attachedCount?attachedCount+' selected object(s) are attached. Edit their attachment fields, or detach before world transforms.':selection.size>1?selection.size+' objects selected. Transforms and duplication affect this group.':'Shift-click objects to create a transform group.';
  $('undo').disabled=!model.canUndo;$('redo').disabled=!model.canRedo;
  stageSnapshot={index:stageIndex,form:formState(stageFormIds)};objectSnapshot={index:objectIndex,form:formState(objectFormIds)};
}
function setObjectFields(o){
  const d=current(),pose=resolveObjectAnchor(o,d.stages,d.theme,d.stageProperties),anchor=o.anchor||{stage:stageIndex,t:.5,side:1,across:.25,height:0,yawOffset:0};
  $('kind').value=o.kind;$('material').value=o.material;$('surface').value=o.surface||'surf';$('objectLabel').value=o.label||'';$('velocityPolicy').value=o.velocityPolicy||'align';
  for(const k of objectKeys)$('o-'+k).value=pose[k]??({curve:90,waveHeight:80,frequency:1,strength:900,gravityScale:1}[k]||0);
  for(const k of worldPoseKeys){$('o-'+k).readOnly=!!o.anchor;$('o-'+k).title=o.anchor?'Resolved stage attachment. Edit attachment fields or Detach to change world coordinates.':'';}
  $('anchorStage').replaceChildren(...d.stages.map((_,i)=>new Option('Stage '+(i+1),i)));$('anchorStage').value=anchor.stage;
  for(const [id,key] of [['anchorT','t'],['anchorSide','side'],['anchorAcross','across'],['anchorHeight','height'],['anchorYaw','yawOffset']])$(id).value=anchor[key]??0;
  const attached=selectedAttachedObjects();
  $('anchorApply').disabled=$('anchorPick').disabled=!d.objects[objectIndex];$('anchorApply').textContent=o.anchor?'Update attachment':'Attach to stage';
  $('anchorDetach').disabled=!attached.length;$('anchorDetach').textContent=attached.length>1?'Detach '+attached.length+' selected':'Detach at current pose';
  $('anchorStatus').textContent=o.anchor?'Attached to Stage '+(o.anchor.stage+1)+'. The shown position and yaw are resolved world values. Edit the attachment or detach before world transforms.':'Independent world placement. Attach this object to follow a stage as its shape or placement changes.';
  for(const k of transitionFields)$('o-'+k).value=o[k]??'';$('objectTransitionEase').value=o.transitionEase||'';
  const m=o.motion||{axis:[1,0,0],amplitude:200,period:6,phase:0,rotation:0};$('motionType').value=o.motion?.type||'none';
  for(const [i,k] of ['axisX','axisY','axisZ'].entries())$('m-'+k).value=m.axis[i];for(const k of ['amplitude','period','phase','rotation'])$('m-'+k).value=m[k];
}
function selectedAttachedObjects(){return [...(selection.size?selection:new Set([objectIndex]))].filter(index=>current().objects[index]?.anchor);}
function blocksWorldTransform(){return $('target').value==='object'&&selectedAttachedObjects().length>0&&['move','rotate','scale'].includes($('tool').value);}
const attachmentTransformHint='Attached objects follow their stage. Edit the attachment fields or Detach before moving, rotating or scaling this object group.';
function readAnchorFields(){return {stage:Number($('anchorStage').value),t:Number($('anchorT').value),side:Number($('anchorSide').value),across:Number($('anchorAcross').value),height:Number($('anchorHeight').value),yawOffset:Number($('anchorYaw').value)};}
function cancelAttachmentPick(message){
  if(!attachmentPick)return false;
  attachmentPick=attachmentPreview=null;$('anchorPick').textContent='Pick from viewport';$('anchorPick').classList.remove('active');$('surfacePickHint').hidden=true;canvas.classList.remove('surface-picking');
  if(attachmentGroup){disposeGroup(attachmentGroup);scene.remove(attachmentGroup);attachmentGroup=null;}
  drawGizmo();if(message)status(message);return true;
}
function beginAttachmentPick(){
  if(attachmentPick){cancelAttachmentPick('Surface pick cancelled.');return;}
  if(!model.document.objects[objectIndex])throw Error('Add an object first');
  if(drag)throw Error('Finish the current drag before picking a surface.');
  const object=readObject(),{height,yawOffset}=readAnchorFields();
  validateAnchor({stage:0,t:0,side:1,across:0,height,yawOffset});
  connectionPreview=null;$('animate').checked=false;motionTime=0;draw();
  attachmentPick={index:objectIndex,object,document:model.document,height,yawOffset};attachmentPreview=null;
  attachmentGroup=new T.Group();attachmentGroup.visible=false;scene.add(attachmentGroup);
  let geometry;
  if(rampKinds.includes(object.kind)){geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(rampTriangles({...object,x:0,y:0,z:0,yaw:0}).flat(2),3));}
  else geometry=new T.BoxGeometry(object.w,object.h,object.d);
  const ghost=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x8aefeb,wireframe:true,transparent:true,opacity:.65,depthWrite:false}));
  const base=new T.Mesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xf4c77d,depthTest:false}));
  const surface=new T.Mesh(new T.SphereGeometry(1,8,6),new T.MeshBasicMaterial({color:0x86e7ed,depthTest:false}));
  const line=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(18),3)),new T.LineBasicMaterial({color:0x8aefeb,depthTest:false}));
  attachmentGroup.add(ghost,base,surface,line);attachmentGroup.userData={ghost,base,surface,line};
  $('anchorPick').textContent='Cancel surface pick';$('anchorPick').classList.add('active');$('surfacePickHint').hidden=false;canvas.classList.add('surface-picking');drawGizmo();
  status('Pick a visible stage face for '+(object.label||object.kind)+'. Height '+height+' and yaw offset '+yawOffset+'° are retained. Esc cancels; camera navigation ends the pick.');
}
function showAttachmentPreview(pick){
  attachmentPreview=pick;if(!attachmentGroup)return;attachmentGroup.visible=!!pick;if(!pick)return;
  const {ghost,base,surface,line}=attachmentGroup.userData,size=clamp(radius/Math.max(1,canvas.clientHeight)*5,10,65);
  const motion=sampleMotion({pos:pick.position,pivot:pick.position,motion:attachmentPick.object.motion},0),position=pick.position.map((value,i)=>value+motion.offset[i]),yaw=pick.yaw*rad+motion.yaw;
  ghost.position.set(...position);ghost.rotation.y=yaw;base.position.set(...pick.position);base.scale.setScalar(size);
  surface.position.set(...pick.surfacePoint);surface.scale.setScalar(size*.55);
  const forward=[position[0]-Math.sin(yaw)*size*6,position[1],position[2]-Math.cos(yaw)*size*6];
  line.geometry.attributes.position.array.set([...pick.surfacePoint,...pick.position,...pick.position,...position,...position,...forward]);line.geometry.attributes.position.needsUpdate=true;line.geometry.computeBoundingSphere();
}
function updateAttachmentPick(event){
  if(!attachmentPick)return null;
  if(attachmentPick.document!==model.document){cancelAttachmentPick('Surface pick cancelled because the course changed.');return null;}
  // Transparent trigger cages are overlays. Every visible solid still occludes
  // the ray, so a wall or an authored object cannot select a hidden stage behind it.
  const hit=raycastHits(event).find(hit=>!triggerKinds.includes(hit.object.userData.source.kind));
  try{
    if(!hit)throw Error('Point at a visible stage face. Esc cancels surface picking.');
    const pick=stageAttachmentFromHit(model.document,hit.object.userData.source,hit.faceIndex,hit.point.toArray(),attachmentPick);
    showAttachmentPreview(pick);status('Stage '+(pick.anchor.stage+1)+' · '+(pick.anchor.side===1?'left':'right')+' face · along '+pick.anchor.t.toFixed(3)+' · across '+pick.anchor.across.toFixed(3)+'. Click to place; Esc cancels.');return pick;
  }catch(error){showAttachmentPreview(null);status(error.message);return null;}
}
function commitAttachmentPick(event){
  const pick=updateAttachmentPick(event);if(!pick)return;
  const {index,object}=attachmentPick,next={...object,anchor:pick.anchor};
  if(model.edit(document=>document.objects[index]=next)){
    cancelAttachmentPick();objectIndex=index;selection=new Set([index]);selectTarget('object');markDirty();refresh();
    status('Placed on Stage '+(pick.anchor.stage+1)+' '+(pick.anchor.side===1?'left':'right')+' face. Height, yaw offset and motion are preserved; Undo restores the previous placement.');
  }else{cancelAttachmentPick('Attachment already matches this surface point.');}
}
function selectTarget(target){cancelAttachmentPick('Surface pick cancelled.');$('target').value=target;$('stagePanel').hidden=target!=='stage';$('objectPanel').hidden=target!=='object';$('stageTab').classList.toggle('active',target==='stage');$('objectTab').classList.toggle('active',target==='object');}
function applyStage(){
  if(stageSnapshot?.index===stageIndex&&stageSnapshot.form===formState(stageFormIds))return false;
  const s=stageFields.map((_,i)=>Number($('f'+i).value));s.push($('links').value.trim()?$('links').value.split(',').map(v=>Number(v.trim())-1):[]);
  const p={...(model.document.stageProperties[stageIndex]||{}),shape:$('stageShape').value,surface:$('stageSurface').value,linkMode:$('linkMode').value,velocityPolicy:$('stagePolicy').value,split:$('splitName').value||false,checkpoint:$('stageCheckpoint').checked,scenery:$('stageScenery').checked};
  for(const k of profileKeys)p[k]=Number($('p-'+k).value);if(!p.segments)delete p.segments;
  for(const k of transitionFields){const value=$('p-'+k).value.trim();if(value==='')delete p[k];else p[k]=Number(value);}
  if($('transitionEase').value)p.transitionEase=$('transitionEase').value;else delete p.transitionEase;
  if(model.edit(d=>{if(stageIndex===0){const before=stageGeometry(d.stages[0],d.theme,d.stageProperties[0]||{}),after=stageGeometry(s,d.theme,p),keys=['x','y','z','yaw','w','d','slope','bend','bank','drop',...transitionKeys];if(keys.some(k=>(before[k]??0)!==(after[k]??0))||(before.shape||'ramp')!==(after.shape||'ramp')||(after.shape==='helix'&&(before.curve??90)!==after.curve)||(after.shape==='wave'&&((before.waveHeight??80)!==after.waveHeight||(before.frequency??1)!==after.frequency))){delete d.spawn;delete d.yaw;}}d.stages[stageIndex]=s;d.stageProperties[stageIndex]=p;}))markDirty();refresh();
}
function readObject(){
  const source=model.document.objects[objectIndex],o={...(source||{}),kind:$('kind').value,material:$('material').value,surface:$('surface').value,label:$('objectLabel').value,velocityPolicy:$('velocityPolicy').value};
  const pose=source?.anchor?resolveObjectAnchor(source,model.document.stages,model.document.theme,model.document.stageProperties):null;
  for(const k of objectKeys){
    const value=Number($('o-'+k).value);
    if(pose&&worldPoseKeys.includes(k)){if(value!==pose[k])throw Error('Detach the object before editing world position or yaw.');o[k]=source[k];}
    else o[k]=value;
  }
  if(source?.anchor)o.anchor=readAnchorFields();
  for(const k of transitionFields){const value=$('o-'+k).value.trim();if(value==='')delete o[k];else o[k]=Number(value);}
  if($('objectTransitionEase').value)o.transitionEase=$('objectTransitionEase').value;else delete o.transitionEase;
  if($('motionType').value==='none')delete o.motion;else o.motion={type:$('motionType').value,axis:['axisX','axisY','axisZ'].map(k=>Number($('m-'+k).value)),...Object.fromEntries(['amplitude','period','phase','rotation'].map(k=>[k,Number($('m-'+k).value)]))};
  validateObjects([o]);return o;
}
function applyCourseMeta(){if(model.edit(d=>{d.name=$('courseName').value;d.mode=$('courseMode').value;d.theme=Number($('theme').value);}))markDirty();}
function applySelected(){
  const meta={name:$('courseName').value,mode:$('courseMode').value,theme:Number($('theme').value)};let changed=false;
  if($('target').value==='stage')applyStage();
  else if(model.document.objects[objectIndex]&&!(objectSnapshot?.index===objectIndex&&objectSnapshot.form===formState(objectFormIds))){const object=readObject();if(model.edit(d=>d.objects[objectIndex]=object)){markDirty();changed=true;}}
  if(model.edit(d=>Object.assign(d,meta))){markDirty();changed=true;}
  // Resolved attachment coordinates change with the descriptor. Refresh their
  // readonly fields and form snapshot before another Save, Share or Play action.
  if(changed)refresh();
}
function refresh({frame=false}={}){syncInspector();draw();designCheck();if(frame)frameAll();}
function resetPracticeOptions(d){$('practiceFace').value='1';$('practiceSpeed').value=String(d.launch??650);$('stagePracticePanel').open=false;}
function loadDocument(d,message='Course loaded',{incomplete=false}={}){cancelEditingGesture('Temporary drag cancelled for the loaded course.');clearTimeout(saveTimer);model.load(d,{topology:!incomplete});importGeneration++;stageIndex=objectIndex=0;selection.clear();stageSelection=new Set([0]);preview=connectionPreview=null;motionTime=0;dirty=false;$('save').textContent='Save draft';resetPracticeOptions(model.document);selectTarget('stage');refresh({frame:true});status(message);}
function designCheck(){
  const result=diagnoseCourse(current());$('diagnostics').replaceChildren(...[...result.errors,...result.warnings].map(message=>{const li=document.createElement('li');li.textContent=message;return li;}));
  const stats=result.stats||{stages:current().stages.length,objects:current().objects.length,triangles:0,moving:0};
  $('metrics').replaceChildren(...[['stages',stats.stages],['objects',stats.objects],['triangles',stats.triangles],['moving',stats.moving],['physical links',stats.physicalLinks??0],['portals',stats.compiledPortals??0]].map(([key,n])=>{const div=document.createElement('div');div.className='metric';const b=document.createElement('b'),span=document.createElement('span');b.textContent=n;span.textContent=key;div.append(b,span);return div;}));return result;
}
function disposeGroup(g){g.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();});g.clear();}
function isSelected(o){return $('target').value==='object'?o.object!==undefined&&selection.has(o.object):stageSelection.has(o.stage);}
function selectedMeshes(){return meshes.filter(m=>isSelected(m.userData.source)&&(m.userData.source.kind==='ramp'||m.userData.source.object!==undefined));}
function selectionBox(){const box=new T.Box3();for(const m of selectedMeshes())box.expandByObject(m);return box;}
function draw(){
  const d=current();compiled=compileScene(d.stages,d.theme,d.objects,d);disposeGroup(group);meshes=[];dynamic=[];
  const currentVisualHash=hashData(d);if(currentVisualHash!==xenoCourseHash){xenoCourseHash=currentVisualHash;xeno.loadCourse(d);}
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
  if($('routes').checked)d.stages.forEach((s,i)=>{if(d.stageProperties[i]?.linkMode!=='physical')return;for(const j of s[7]){const connection=stageConnection(d,i,j);drawSection(connection.exit,0xe4bd72);drawSection(connection.entry,0x74c5c7);const line=new T.Line(new T.BufferGeometry().setFromPoints([V(...connection.exit.center),V(...connection.entry.center)]),new T.LineDashedMaterial({color:0x7ebaa6,dashSize:80,gapSize:60}));line.computeLineDistances();group.add(line);}});
  if(connectionPreview)drawConnectionPreview();
  const spawnMarker=new T.Mesh(new T.OctahedronGeometry(35),new T.MeshBasicMaterial({color:0xe8f1b4}));spawnMarker.position.set(...compiled.spawn);group.add(spawnMarker);
  grid.position.y=Math.min(...d.stages.map(s=>s[1]-s[5]*s[6]))-500;group.updateMatrixWorld(true);drawGizmo();updatePracticePreview();needsDraw=false;
}
function updatePracticePreview(){
  entryPreview=null;entryGroup.visible=false;
  if($('target').value!=='stage'||!$('stagePracticePanel').open||attachmentPick)return;
  try{entryPreview=practicePreviewPose(current(),{stage:stageIndex,side:Number($('practiceFace').value)});}catch{return;}
  if(!entryGroup.children.length){
    const material=new T.MeshBasicMaterial({color:0x8aefeb,depthTest:false,depthWrite:false,wireframe:true});
    const marker=new T.Mesh(new T.OctahedronGeometry(22),material);marker.renderOrder=20;entryGroup.add(marker);
    const stem=new T.Line(new T.BufferGeometry().setFromPoints([V(),V(0,-entryPreview.clearance,0)]),new T.LineBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false}));stem.renderOrder=21;entryGroup.add(stem);
    const foot=new T.Mesh(new T.SphereGeometry(6,8,6),new T.MeshBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false}));foot.position.y=-entryPreview.clearance;foot.renderOrder=22;entryGroup.add(foot);
    const facing=new T.Line(new T.BufferGeometry().setFromPoints([V(),V(0,0,-210)]),new T.LineBasicMaterial({color:0x8aefeb,depthTest:false,depthWrite:false}));facing.renderOrder=20;entryGroup.add(facing);
    const tip=new T.Mesh(new T.ConeGeometry(18,60,8),new T.MeshBasicMaterial({color:0x8aefeb,depthTest:false,depthWrite:false}));tip.rotation.x=-Math.PI/2;tip.position.z=-210;tip.renderOrder=20;entryGroup.add(tip);
  }
  entryGroup.position.set(...entryPreview.position);entryGroup.rotation.y=entryPreview.yaw*rad;entryGroup.visible=true;
  entryGroup.updateMatrixWorld(true);
}
function framePracticeEntry(){
  updatePracticePreview();if(!entryPreview)throw Error('Open a selected stage practice preview first.');
  center.set(...entryPreview.position);radius=Math.max(650,Math.min(1800,current().stages[stageIndex][5]*1.8));
  drawGizmo();status('Stage '+(stageIndex+1)+' entry framed. Inspect its position and facing before launching practice.');
}
function drawSection(section,color){
  const points=[section.left,section.center,section.right].map(point=>V(...point));
  group.add(new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.85})));
  const tangent=[V(...section.center),V(...section.center).addScaledVector(V(...section.forward),220)];
  group.add(new T.Line(new T.BufferGeometry().setFromPoints(tangent),new T.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.85})));
}
function drawConnectionPreview(){
  const proposal=connectionPreview.document,target=connectionPreview.connection.to;
  for(const object of compileScene(proposal.stages,proposal.theme,[],proposal).objects.filter(object=>object.stage===target&&object.triangles)) {
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(object.triangles.flat(2),3));
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x70d7e4,side:T.DoubleSide,transparent:true,opacity:.22,depthWrite:false}));
    mesh.add(new T.LineSegments(new T.EdgesGeometry(geometry,8),new T.LineBasicMaterial({color:0x8ae9ee,transparent:true,opacity:.75})));group.add(mesh);
  }
  drawSection(connectionPreview.connection.exit,0xf1c57c);drawSection(connectionPreview.connection.entry,0x7de9ef);
}
function setPose(mesh,o,time){const pose=sampleMotion(o,time),pivot=pose.pivot,base=o.kind==='ramp'?pivot:o.pos,local=V(...base).sub(V(...pivot)).applyAxisAngle(V(0,1,0),pose.yaw);mesh.position.copy(local).add(V(...pivot)).add(V(...pose.offset));mesh.rotation.y=(o.kind==='ramp'?0:(o.yaw||0)*rad)+pose.yaw;}
function drawGizmo(){
  disposeGroup(gizmo);handles=[];const box=selectionBox();if(attachmentPick||box.isEmpty()||['orbit','link','join'].includes($('tool').value)||blocksWorldTransform())return;
  if(profileTools.includes($('tool').value)){
    const target=$('target').value,index=target==='stage'?stageIndex:objectIndex,tool=$('tool').value;
    const sides=target==='stage'&&!['bend','curve'].includes(tool)?[1,-1]:[1];
    const size=clamp(radius/Math.max(1,canvas.clientHeight)*7,14,220),length=Math.max(120,Math.min(650,radius*.1));
    for(const side of sides){
      const profile=profileHandle(current(),{target,index},tool,{side});if(!profile)continue;
      const origin=V(...profile.point),direction=V(...profile.derivative).normalize(),end=origin.clone().addScaledVector(direction,length);
      const line=new T.Line(new T.BufferGeometry().setFromPoints([origin,end]),new T.LineBasicMaterial({color:0xf0c079,depthTest:false}));line.renderOrder=10;gizmo.add(line);
      const handle=new T.Mesh(new T.OctahedronGeometry(size),new T.MeshBasicMaterial({color:side===1?0xf4c77d:0x89dce1,depthTest:false}));handle.position.copy(origin);handle.renderOrder=12;handle.userData.profile=profile;gizmo.add(handle);handles.push(handle);
      const tip=new T.Mesh(new T.ConeGeometry(size*.4,size*1.6,8),new T.MeshBasicMaterial({color:0xf0c079,depthTest:false}));tip.position.copy(end);tip.quaternion.setFromUnitVectors(V(0,1,0),direction);tip.renderOrder=11;gizmo.add(tip);
    }
    return;
  }
  const origin=box.getCenter(V()),length=Math.max(160,Math.min(650,radius*.13));
  for(const [axis,direction,color] of [['x',V(1,0,0),0xee9585],['y',V(0,1,0),0x8cd29b],['z',V(0,0,1),0x88baf4]]){
    const end=origin.clone().addScaledVector(direction,length),line=new T.Line(new T.BufferGeometry().setFromPoints([origin,end]),new T.LineBasicMaterial({color,depthTest:false}));line.renderOrder=10;gizmo.add(line);
    const handle=new T.Mesh(new T.BoxGeometry(length*.13,length*.13,length*.13),new T.MeshBasicMaterial({color,depthTest:false}));handle.position.copy(end);handle.renderOrder=11;handle.userData.axis=axis;gizmo.add(handle);handles.push(handle);
  }
}
function frameAll(){const box=new T.Box3().setFromObject(group);box.getCenter(center);radius=Math.max(700,box.getSize(V()).length()*1.15);drawGizmo();}
function frameSelected(){const box=selectionBox();if(box.isEmpty())return;box.getCenter(center);radius=Math.max(500,box.getSize(V()).length()*1.15);drawGizmo();}
function raycastHits(e,list=meshes){const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects(list.filter(mesh=>mesh.visible),false);}
function raycast(e,list=meshes){return raycastHits(e,list)[0];}
function choose(o,add=false){connectionPreview=null;if(o.object!==undefined){objectIndex=o.object;selectTarget('object');if(add){if(selection.has(objectIndex))selection.delete(objectIndex);else selection.add(objectIndex);}else selection=new Set([objectIndex]);}else if(o.stage!==undefined){stageIndex=o.stage;selectTarget('stage');if(add){if(stageSelection.has(stageIndex))stageSelection.delete(stageIndex);else stageSelection.add(stageIndex);}else stageSelection=new Set([stageIndex]);}syncInspector();draw();}
$('stageTab').onclick=()=>{selectTarget('stage');if(!stageSelection.size)stageSelection.add(stageIndex);draw();};$('objectTab').onclick=()=>{selectTarget('object');if(model.document.objects.length&&!selection.size)selection.add(objectIndex);draw();};
$('target').onchange=()=>{selectTarget($('target').value);if($('target').value==='object'&&model.document.objects.length&&!selection.size)selection.add(objectIndex);draw();};
$('stage').onchange=()=>{stageIndex=Number($('stage').value);stageSelection=new Set([stageIndex]);connectionPreview=null;selectTarget('stage');refresh();};
$('object').onchange=()=>{objectIndex=Number($('object').value);selection=new Set([objectIndex]);selectTarget('object');refresh();};
$('kind').onchange=()=>{const source=model.document.objects[objectIndex];setObjectFields({...newObject($('kind').value),x:Number($('o-x').value),y:Number($('o-y').value),z:Number($('o-z').value),...(source?.anchor?{anchor:source.anchor}:{})});};
$('apply').onclick=safe(()=>{applyStage();status('Stage updated. Playtest the new line.');});
$('objectApply').onclick=safe(()=>{if(!model.document.objects[objectIndex])throw Error('Add an object first');const o=readObject();model.edit(d=>d.objects[objectIndex]=o);markDirty();refresh();status('Object updated');});
$('anchorPick').onclick=safe(beginAttachmentPick);
$('anchorApply').onclick=safe(()=>{
  if(!model.document.objects[objectIndex])throw Error('Add an object first');
  const object=readObject();object.anchor=readAnchorFields();model.edit(d=>d.objects[objectIndex]=object);
  markDirty();refresh();status('Attached to Stage '+(object.anchor.stage+1)+'. The object follows its surface profile. Motion axes remain in world coordinates.');
});
$('anchorDetach').onclick=safe(()=>{
  const indices=selectedAttachedObjects();if(!indices.length)throw Error('Select an attached object first');
  model.detachObjects(indices);markDirty();refresh();status('Detached '+indices.length+' object(s) at their current world poses. Their existing motion is preserved.');
});
$('objectAdd').onclick=safe(()=>{applyCourseMeta();const o=readObject(),ids=new Set(model.document.objects.map(o=>o.id));let n=1;while(ids.has('object-'+n))n++;o.id='object-'+n;model.edit(d=>d.objects.push(o));objectIndex=model.document.objects.length-1;selection=new Set([objectIndex]);markDirty();refresh();status('Object added');});
$('add').onclick=safe(()=>{applyStage();const previousCount=model.document.objects.length;stageSelection=new Set(model.duplicateStages(stageSelection.size?[...stageSelection]:[stageIndex]));stageIndex=[...stageSelection][0];const attachments=model.document.objects.length-previousCount;markDirty();refresh();status('Stage group duplicated with its internal links'+(attachments?' and '+attachments+' attached object(s)':'')+'. Connect the group before playtesting.');});
$('remove').onclick=safe(()=>{const indices=stageSelection.size?[...stageSelection]:[stageIndex],detached=model.document.objects.filter(object=>object.anchor&&indices.includes(object.anchor.stage)).length;model.removeStages(indices);stageIndex=Math.min(stageIndex,model.document.stages.length-1);stageSelection=new Set([stageIndex]);markDirty();refresh();status('Selected stages deleted; affected link indices were repaired.'+(detached?' '+detached+' attached object(s) detached at their current world poses.':''));});
function duplicate(){if($('target').value==='stage'){$('add').click();return;}const indices=selection.size?[...selection]:model.document.objects[objectIndex]?[objectIndex]:[];if(!indices.length)throw Error('Select an object');const detached=indices.filter(index=>model.document.objects[index]?.anchor).length;selection=new Set(model.duplicateObjects(indices));objectIndex=[...selection][0];markDirty();refresh();status('Selection duplicated.'+(detached?' '+detached+' copied attachment(s) now have independent world placement; originals remain attached.':''));}
function deleteSelection(){if($('target').value==='stage'){$('remove').click();return;}model.deleteObjects(selection.size?[...selection]:[objectIndex]);selection.clear();markDirty();refresh();status('Objects deleted');}
$('objectCopy').onclick=safe(duplicate);$('objectRemove').onclick=safe(deleteSelection);
function selectedDescriptor(){return $('target').value==='stage'?{stages:[...stageSelection]}:{objects:[...selection]};}
function copySelected(){clipboard=model.copy(selectedDescriptor());try{sessionStorage.setItem('websurf-workshop-selection',JSON.stringify(clipboard));}catch{}status('Copied '+clipboard.stages.length+' stage(s) and '+clipboard.objects.length+' object(s). Internal links travel with the selection.'+(clipboard.copiedAttachments?' '+clipboard.copiedAttachments+' attachment(s) travel with their copied stages.':'')+(clipboard.detachedAnchors?' '+clipboard.detachedAnchors+' object-only copies are detached; originals remain attached.':''));}
function pasteSelected(){if(!clipboard){const saved=sessionStorage.getItem('websurf-workshop-selection');if(saved)clipboard=JSON.parse(saved);}if(!clipboard)throw Error('Copy a Workshop selection first');const pasted=model.paste(clipboard);stageSelection=new Set(pasted.stages);selection=new Set(pasted.objects);if(pasted.stages.length){stageIndex=pasted.stages[0];selectTarget('stage');}else{objectIndex=pasted.objects[0];selectTarget('object');}markDirty();refresh();frameSelected();status('Pasted selection. Connect any open stage ends before playtesting.'+(clipboard.copiedAttachments?' Copied attachments follow their copied stages.':'')+(clipboard.detachedAnchors?' Object-only copies retain independent world placement.':''));}
function selectAll(){if($('target').value==='stage')stageSelection=new Set(model.document.stages.map((_,i)=>i));else selection=new Set(model.document.objects.map((_,i)=>i));refresh();status('Selected all '+($('target').value==='stage'?'stages':'objects'));}
$('copySelection').onclick=safe(copySelected);$('pasteSelection').onclick=safe(pasteSelected);$('selectAll').onclick=selectAll;
function connectionOptions(){return {gap:Number($('connectGap').value),height:Number($('connectHeight').value),lateral:Number($('connectLateral').value),matchProfile:$('connectProfile').checked,matchGrade:$('connectGrade').checked};}
function previewJoin(){connectionPreview=model.previewConnection(stageIndex,Number($('connectTarget').value),connectionOptions());const c=connectionPreview.connection;$('connectionSummary').textContent='Proposed '+(c.from+1)+' → '+(c.to+1)+': '+c.distance.toFixed(1)+' units between centres; '+c.edgeMismatch.toFixed(1)+' units between outer edges; heading '+c.headingDelta.toFixed(1)+'°, pitch '+c.pitchDelta.toFixed(1)+'°. Apply joins in one undo step.';draw();status('Cyan geometry previews the proposed destination. Apply join to keep it.');}
$('previewConnection').onclick=safe(previewJoin);
$('applyConnection').onclick=safe(()=>{const from=stageIndex,to=Number($('connectTarget').value);model.connectStages(from,to,connectionOptions());stageIndex=to;stageSelection=new Set([to]);markDirty();refresh();status('Physical connection '+(from+1)+' → '+(to+1)+' applied. Inspect the seam, then playtest.');});
$('cancelConnection').onclick=()=>{connectionPreview=null;draw();status('Connection preview cleared');};
$('extendStage').onclick=safe(()=>{const source=stageIndex;stageIndex=model.extendStage(source,connectionOptions());stageSelection=new Set([stageIndex]);markDirty();refresh();frameSelected();status('Extended stage '+(source+1)+' with an aligned physical successor. Shape the new exit in Transition profile.');});
for(const id of ['connectTarget','connectGap','connectHeight','connectLateral','connectProfile','connectGrade'])$(id).onchange=safe(()=>{if(connectionPreview)previewJoin();});
$('undo').onclick=()=>{if(model.undo()){preview=null;markDirty();refresh();status('Undid edit');}};$('redo').onclick=()=>{if(model.redo()){preview=null;markDirty();refresh();status('Redid edit');}};
function replaceCourse(d,message){const next=normalizeDocument(d);cancelEditingGesture('Temporary drag cancelled for the new course.');model.replace(next);importGeneration++;stageIndex=objectIndex=0;selection.clear();stageSelection=new Set([0]);resetPracticeOptions(model.document);selectTarget('stage');markDirty();refresh({frame:true});status(message);}
$('template').onchange=safe(()=>{if($('template').value!=='')replaceCourse(getCourse(Number($('template').value)),'Template loaded. Previous work is available through Undo.');});
for(const id of ['courseName','courseMode','theme'])$(id).onchange=safe(()=>{applyCourseMeta();refresh();});
$('generate').onclick=safe(()=>{const course=generateCourse($('seed').value,{count:Number($('generateCount').value),technical:$('technical').checked,branch:$('generateBranch').checked});replaceCourse(course,course.mode==='lab'?'LAB research line generated. The crest-skip alternate is not qualified across supported rates; the main descent remains editable.':'Connected seeded line generated. Inspect its joins, then playtest.');});
$('stress').onclick=safe(()=>replaceCourse(generateStressCourse($('seed').value),'LAB stress specimen: 64 stages, 128 objects. Profile cost in gameplay.'));
$('mutate').onclick=safe(()=>replaceCourse(mutateCourse(model.document,$('seed').value,Number($('mutationAmount').value)),'Course mutated. The seed and parent identity are included in exported JSON.'));
function pack(){cancelEditingGesture('Temporary drag cancelled before preparing the course.');applySelected();const d=normalizeDocument(model.document),check=diagnoseCourse(d);if(!check.valid)throw Error(check.errors.join('\n'));return d;}
// Keep the original details order stable for existing saved editor views. The
// new practice panel has its own persisted settings and open state.
const editorPanels=()=>[...document.querySelectorAll('details:not(#stagePracticePanel)')];
function editorState(d=model.document){return {format:'websurf-workshop-editor',version:1,documentHash:hashData(d),selection:{target:$('target').value,stages:[...stageSelection],objects:[...selection],activeStage:stageIndex,activeObject:objectIndex},camera:{mode:$('cameraMode').value,radius,orbitYaw,orbitPitch,center:center.toArray()},tool:$('tool').value,axis:$('axis').value,snap:$('snap').value,angleSnap:$('angleSnap').value,view:Object.fromEntries(['routes','classes','cut','keepJoins'].map(id=>[id,$(id).checked])),panels:editorPanels().map(panel=>panel.open),practice:{side:Number($('practiceFace').value),speed:$('practiceSpeed').value.trim()?Number($('practiceSpeed').value):null,open:$('stagePracticePanel').open},inspectorScroll:document.querySelector('.inspector').scrollTop,history:model.exportHistory()};}
function persistDraft(d){
  localStorage.setItem('websurf-workshop',JSON.stringify(d));
  clearTimeout(saveTimer);dirty=false;$('save').textContent='Save draft';
  try{localStorage.setItem('websurf-workshop-editor-v1',JSON.stringify(editorState(d)));}catch{status('Course draft saved. Browser storage could not retain editor view/history.');}
  return d;
}
function restoreEditorState(){
  const raw=localStorage.getItem('websurf-workshop-editor-v1');if(!raw||raw.length>1100000)return;
  const saved=JSON.parse(raw);if(saved?.format!=='websurf-workshop-editor'||saved.version!==1||saved.documentHash!==hashData(model.document))return;
  const valid=(values,length)=>Array.isArray(values)?values.filter(value=>Number.isInteger(value)&&value>=0&&value<length):[];
  const selectionState=saved.selection||{};stageSelection=new Set(valid(selectionState.stages,model.document.stages.length));selection=new Set(valid(selectionState.objects,model.document.objects.length));
  stageIndex=valid([selectionState.activeStage],model.document.stages.length)[0]??0;objectIndex=valid([selectionState.activeObject],model.document.objects.length)[0]??0;
  if(!stageSelection.size)stageSelection.add(stageIndex);selectTarget(selectionState.target==='object'?'object':'stage');
  const view=saved.camera||{};
  if(['Orbit','Top','Front','Side'].includes(view.mode)){$('cameraMode').value=view.mode;camera=view.mode==='Orbit'?new T.PerspectiveCamera(55,1,1,100000):new T.OrthographicCamera(-1,1,1,-1,1,100000);}
  if(Number.isFinite(view.radius))radius=Math.max(200,Math.min(60000,view.radius));
  if(Number.isFinite(view.orbitYaw))orbitYaw=view.orbitYaw;if(Number.isFinite(view.orbitPitch))orbitPitch=Math.max(.05,Math.min(1.5,view.orbitPitch));
  if(Array.isArray(view.center)&&view.center.length===3&&view.center.every(value=>Number.isFinite(value)&&Math.abs(value)<40000))center.set(...view.center);
  for(const key of ['tool','axis'])if([...$(key).options].some(option=>option.value===saved[key]))$(key).value=saved[key];
  for(const key of ['snap','angleSnap'])if(Number.isFinite(Number(saved[key])))$(key).value=Math.max(0,Math.min(key==='snap'?1000:90,Number(saved[key])));
  for(const key of ['routes','classes','cut','keepJoins'])if(typeof saved.view?.[key]==='boolean')$(key).checked=saved.view[key];
  if(Array.isArray(saved.panels))editorPanels().forEach((panel,i)=>{if(typeof saved.panels[i]==='boolean')panel.open=saved.panels[i];});
  if([1,-1].includes(saved.practice?.side))$('practiceFace').value=String(saved.practice.side);
  if(Number.isFinite(saved.practice?.speed)&&saved.practice.speed>=0&&saved.practice.speed<=2000)$('practiceSpeed').value=String(saved.practice.speed);
  if(typeof saved.practice?.open==='boolean')$('stagePracticePanel').open=saved.practice.open;
  if(saved.history)model.restoreHistory(saved.history);refresh();
  if(Number.isFinite(saved.inspectorScroll))document.querySelector('.inspector').scrollTop=Math.max(0,saved.inspectorScroll);
}
function save(){cancelEditingGesture('Temporary drag cancelled before saving.');applySelected();const d=persistDraft(normalizeDocument(model.document,{topology:false})),check=diagnoseCourse(d);status('Saved locally · '+d.name+(check.valid?'':' · unfinished route retained; resolve the design errors before playtesting.'));return d;}
$('save').onclick=safe(save);$('play').onclick=safe(()=>{persistDraft(pack());location.href='index.html?workshop=1';});
$('practiceSelected').onclick=safe(()=>{
  const raw=$('practiceSpeed').value.trim(),speed=Number(raw),side=Number($('practiceFace').value);
  if(!raw||!Number.isFinite(speed)||speed<0||speed>2000)throw Error('Practice speed must be between 0 and 2000 u/s.');
  if(![1,-1].includes(side))throw Error('Choose the left or right surf face.');
  const course=pack(),options={stage:stageIndex,side,speed};
  // Validate the exact entry with the shared game helper, but keep the complete
  // editable source in storage. Gameplay constructs its own assisted variant.
  makeStagePractice(course,options);
  persistDraft(course);
  const query=new URLSearchParams({workshop:'1',practiceStage:String(options.stage),practiceSide:String(side),practiceSpeed:String(speed)});
  location.href='index.html?'+query;
});
$('stagePracticePanel').ontoggle=updatePracticePreview;
$('practiceFace').onchange=updatePracticePreview;
$('framePracticeEntry').onclick=safe(framePracticeEntry);
window.addEventListener('pagehide',()=>{cancelEditingGesture('Temporary drag cancelled when leaving the editor.');try{if(dirty)persistDraft(normalizeDocument(model.document,{topology:false}));else if(localStorage.getItem('websurf-workshop'))localStorage.setItem('websurf-workshop-editor-v1',JSON.stringify(editorState()));}catch{}});
$('validate').onclick=safe(()=>{applySelected();const check=designCheck();status(check.valid?'Topology and geometry valid. '+check.warnings.length+' design hint(s). Human completion needs playtesting.':check.errors.join('\n'));});
$('export').onclick=safe(()=>{const d=pack(),url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=(d.name||'websurf-course').replace(/[^a-zA-Z0-9_-]+/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('JSON exported');});
$('collectionSave').onclick=safe(async()=>{const course=pack();collectionPromise||=openCourseCollection();const collection=await collectionPromise,saved=await collection.save(course);status(collection.persistent?(saved.added?'Saved to local collection · ':'Already in local collection · ')+saved.course.name:collection.warning+' Export JSON to keep this course.');});
$('share').onclick=safe(async()=>{const url=await makeCourseLink(pack(),location.href);$('shareURL').value=url;$('shareResult').hidden=false;let copied=false;try{await navigator.clipboard.writeText(url);copied=true;}catch{}$('shareURL').focus();$('shareURL').select();status(copied?'Course link copied. It opens a validated playable copy.':'Course link ready. Copy the selected address to share this course.');});
async function importFile(file){
  if(!file)return;
  const request=++importGeneration;
  try{
    if(file.size>LIMITS.bytes)throw Error('File too large: maximum 750 KB');
    const source=await file.text();
    // File reads may finish out of order. A newer import or explicit course
    // replacement owns the editor even if an older read succeeds later.
    if(request!==importGeneration)return;
    const course=normalizeDocument(JSON.parse(source));
    replaceCourse(course,'Imported course. Undo restores the previous map.');
  }catch(error){if(request===importGeneration)status('Import rejected: '+error.message);}
}
$('import').onchange=e=>importFile(e.target.files[0]);$('view').ondragover=e=>{e.preventDefault();$('dropOverlay').hidden=false;};$('view').ondragleave=()=>{$('dropOverlay').hidden=true;};$('view').ondrop=e=>{e.preventDefault();$('dropOverlay').hidden=true;importFile(e.dataTransfer.files[0]);};
for(const id of ['routes','classes','cut'])$(id).onchange=()=>{cancelAttachmentPick('Surface pick cancelled.');draw();};
$('tool').onchange=()=>{cancelAttachmentPick('Surface pick cancelled.');drawGizmo();if(blocksWorldTransform())status(attachmentTransformHint);else if(profileTools.includes($('tool').value))status(handles.length?'Drag either highlighted surface handle along its arrow. Front / Side / Orbit views reveal vertical changes.':'This primitive has no effect for this handle. Helices use Arc angle; other ramps use Bend.');};
$('frame').onclick=frameAll;$('frameSelected').onclick=frameSelected;
$('cameraMode').onchange=()=>{cancelAttachmentPick('Surface pick cancelled for camera navigation.');camera=$('cameraMode').value==='Orbit'?new T.PerspectiveCamera(55,1,1,100000):new T.OrthographicCamera(-1,1,1,-1,1,100000);};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),snap=(v,step)=>step>0?Math.round(v/step)*step:v;
function dragDelta(dx,dy,axis,origin){
  const scale=radius/Math.max(1,canvas.clientHeight),right=V(1,0,0).applyQuaternion(camera.quaternion),up=V(0,1,0).applyQuaternion(camera.quaternion);
  if(axis==='screen')return right.multiplyScalar(dx*scale).addScaledVector(up,-dy*scale);
  const direction=V(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0),a=origin.clone().project(camera),b=origin.clone().addScaledVector(direction,100).project(camera),sx=(b.x-a.x)*canvas.clientWidth/2,sy=-(b.y-a.y)*canvas.clientHeight/2,len=sx*sx+sy*sy;
  return direction.multiplyScalar(len>4?(dx*sx+dy*sy)/len*100:(dx-dy)*scale);
}
function transformDraft(e){
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,step=Math.max(0,Number($('snap').value)||0),angle=Math.max(0,Number($('angleSnap').value)||0),tool=drag.tool;
  const delta=dragDelta(dx,dy,drag.axis,drag.origin),factor=clamp(Math.exp((dx-dy)*.004),.2,5),rotation=snap(dx*.4,angle);
  try{
    let next;
    if(['move','rotate','scale'].includes(tool)) {
      const options={pivot:drag.origin.toArray()};
      if(tool==='move')options.translation=delta.toArray().map(value=>snap(value,step));
      if(tool==='rotate')options.rotation=rotation;
      if(tool==='scale')options.scale=factor;
      next=transformSelection(drag.document,drag.target==='stage'?{stages:drag.stages}:{objects:drag.selection},options);
    }else{
      const amount=projectedProfileDelta(drag.profile,dx,dy,point=>V(...point).project(camera).toArray(),canvas.clientWidth,canvas.clientHeight);
      if(amount===null){status('This handle points into the camera. Choose Front, Side or Orbit to expose its direction.');return;}
      next=applyProfileDelta(drag.document,drag.target==='stage'?{stages:drag.stages}:{objects:drag.selection},tool,amount,{snap:step,angleSnap:angle,keepJoins:$('keepJoins').checked});
      const active=profileHandle(next,{target:drag.target,index:drag.target==='stage'?stageIndex:objectIndex},tool,{side:drag.profile.side});
      status(active.label+' · '+Number(active.value.toFixed(2))+' '+active.unit+($('keepJoins').checked?' · joined profiles follow':''));
    }
    preview=next;needsDraw=true;
  }catch(error){status(error.message+' · previous valid position retained');}
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
  if(drag)return;
  canvas.focus();
  if(attachmentPick){if(e.button===0){safe(commitAttachmentPick)(e);e.preventDefault();return;}cancelAttachmentPick('Surface pick cancelled for camera navigation.');}
  canvas.setPointerCapture(e.pointerId);const handle=raycast(e,handles),hit=raycast(e),tool=$('tool').value;
  if(e.button===0&&['link','join'].includes(tool)){
    if(hit?.object.userData.source.stage!==undefined){const destination=hit.object.userData.source.stage;safe(()=>{if(tool==='join'){$('connectTarget').value=destination;$('connectionPanel').open=true;previewJoin();}else{model.linkStages(stageIndex,destination);markDirty();refresh();status('Linked stage '+(stageIndex+1)+' → '+(destination+1));}})();}canvas.releasePointerCapture(e.pointerId);return;
  }
  if(e.button===0&&tool!=='orbit'){
    connectionPreview=null;
    if(e.shiftKey&&hit&&!handle){choose(hit.object.userData.source,true);canvas.releasePointerCapture(e.pointerId);return;}
    if(hit&&!handle&&!isSelected(hit.object.userData.source))choose(hit.object.userData.source,e.shiftKey);
    if($('target').value==='object'&&!selection.size||$('target').value==='stage'&&!stageSelection.size){canvas.releasePointerCapture(e.pointerId);return;}
    if(blocksWorldTransform()){status(attachmentTransformHint);canvas.releasePointerCapture(e.pointerId);return;}
    $('animate').checked=false;motionTime=0;for(const {mesh,o}of dynamic)setPose(mesh,o,0);
    const box=selectionBox();if(box.isEmpty()){canvas.releasePointerCapture(e.pointerId);return;}
    const target=$('target').value,profile=profileTools.includes(tool)?handle?.object.userData.profile||profileHandle(model.document,{target,index:target==='stage'?stageIndex:objectIndex},tool):null;
    if(profileTools.includes(tool)&&!profile){status('Choose a compatible ramp profile tool. Helices use Arc angle; other ramps use Bend.');canvas.releasePointerCapture(e.pointerId);return;}
    drag={mode:'edit',tool,target,profile,axis:handle?.object.userData.axis||$('axis').value,origin:box.getCenter(V()),selection:[...selection],stages:[...stageSelection],document:structuredClone(model.document),x:e.clientX,y:e.clientY,pointerId:e.pointerId};return;
  }
  drag={mode:e.button===2||e.shiftKey&&!hit?'pan':'orbit',x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,distance:0,pointerId:e.pointerId,shift:e.shiftKey};
};
canvas.onpointermove=e=>{
  if(attachmentPick){updateAttachmentPick(e);return;}
  if(!drag||e.pointerId!==drag.pointerId)return;
  if(e.buttons===0){cancelEditingGesture('Drag cancelled after the pointer button was released.');return;}
  if(drag.mode==='edit'){transformDraft(e);return;}
  const dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY;drag.distance+=Math.abs(dx)+Math.abs(dy);drag.lastX=e.clientX;drag.lastY=e.clientY;
  if(drag.mode==='pan')center.sub(dragDelta(dx,dy,'screen',center));else{orbitYaw-=dx*.006;orbitPitch=clamp(orbitPitch+dy*.006,.05,1.5);}
};
function endDrag(e,cancel=false){
  if(drag&&e.pointerId!==undefined&&e.pointerId!==drag.pointerId)return;
  if(!drag){if(e.pointerId!==undefined&&canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);return;}
  if(drag.mode==='edit'){
    if(!cancel&&preview){if(model.replace(preview))markDirty();status('Transform applied');}else if(cancel)status('Transform cancelled');
    preview=null;drag=null;refresh();
  }else{if(!cancel&&drag.distance<5){const hit=raycast(e);if(hit)choose(hit.object.userData.source,drag.shift);}drag=null;}
  if(e.pointerId!==undefined&&canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
}
function cancelEditingGesture(message){
  const hadPick=cancelAttachmentPick(),hadDrag=!!drag;
  if(drag)endDrag({pointerId:drag.pointerId},true);
  if((hadPick||hadDrag)&&message)status(message);
  return hadPick||hadDrag;
}
canvas.onpointerup=e=>endDrag(e);
canvas.onpointercancel=e=>{if(!drag||drag.pointerId===e.pointerId)cancelEditingGesture('Pointer gesture cancelled.');};
canvas.onlostpointercapture=e=>{if(drag?.pointerId===e.pointerId)cancelEditingGesture('Drag cancelled after pointer capture was lost.');};
canvas.addEventListener('blur',()=>cancelEditingGesture('Drag cancelled when the viewport lost focus.'));
canvas.onpointerleave=()=>{if(attachmentPick)showAttachmentPreview(null);};
canvas.onwheel=e=>{e.preventDefault();cancelEditingGesture('Pointer gesture cancelled for camera navigation.');radius=clamp(radius*Math.exp(e.deltaY*.001),200,60000);drawGizmo();};
document.addEventListener('pointerdown',event=>{if(attachmentPick&&event.target!==canvas&&!$('anchorPick').contains(event.target))cancelAttachmentPick('Surface pick cancelled.');},true);
window.addEventListener('blur',()=>cancelEditingGesture('Pointer gesture cancelled when the window lost focus.'));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')cancelEditingGesture('Pointer gesture cancelled while the editor is hidden.');});
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&attachmentPick){cancelAttachmentPick('Surface pick cancelled.');e.preventDefault();return;}
  if(attachmentPick&&(e.code==='Tab'||['KeyW','KeyE','KeyR','KeyQ','KeyF','Delete','Backspace'].includes(e.code)||(e.ctrlKey||e.metaKey)&&['KeyS','KeyC','KeyV','KeyD','KeyA','KeyZ','KeyY'].includes(e.code)))cancelAttachmentPick('Surface pick cancelled.');
  if(e.code==='Escape'&&drag){endDrag({pointerId:drag.pointerId},true);e.preventDefault();return;}
  if(e.code==='Escape'&&connectionPreview){connectionPreview=null;draw();e.preventDefault();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();$('save').click();return;}
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(drag&&(((e.ctrlKey||e.metaKey)&&['KeyZ','KeyY','KeyC','KeyV','KeyA','KeyD'].includes(e.code))||['Delete','Backspace','KeyF','KeyW','KeyE','KeyR','KeyQ'].includes(e.code)))cancelEditingGesture('Temporary drag cancelled for the editor command.');
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();$('redo').click();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyC'){e.preventDefault();safe(copySelected)();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyV'){e.preventDefault();safe(pasteSelected)();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyA'){e.preventDefault();selectAll();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyD'){e.preventDefault();safe(duplicate)();return;}
  if(e.code==='Delete'||e.code==='Backspace'){e.preventDefault();safe(deleteSelection)();return;}
  if(e.code==='KeyF'){frameSelected();return;}
  const tools={KeyW:'move',KeyE:'rotate',KeyR:'scale',KeyQ:'orbit'};if(tools[e.code]){$('tool').value=tools[e.code];$('tool').onchange();}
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
  lastTime=now;xeno.advance(now,{position:center.toArray(),stage:stageIndex},{hidden:document.hidden});
  const xenoDrawStart=performance.now();xenoDecorations.update(camera,xeno.runtime.quality());xenoPreview.render(xeno.runtime.time,xeno.runtime.quality());xeno.observe(performance.now()-xenoDrawStart,now,xenoPreview.stats());
  $('viewBadge').firstChild.textContent=mode.toUpperCase()+' ';
}
$('template').value='';
try{const saved=localStorage.getItem('websurf-workshop');if(saved){if(saved.length>LIMITS.bytes)throw Error('Saved draft exceeds the course size limit');loadDocument(JSON.parse(saved),'Saved draft restored.',{incomplete:true});try{restoreEditorState();}catch(error){status('Saved draft restored. Editor history unavailable: '+error.message);}}else loadDocument(getCourse(3),'Choose a template, then shape the line.');}catch(e){loadDocument(getCourse(3),'Saved draft unavailable: '+e.message);}
if(new URLSearchParams(location.search).has('test'))window.workshopTest={
  document:()=>structuredClone(model.document),validate:()=>diagnoseCourse(model.document),
  interaction:()=>({drag:drag?{mode:drag.mode,target:drag.target,tool:drag.tool,pointerId:drag.pointerId,captured:canvas.hasPointerCapture(drag.pointerId)}:null,preview:!!preview}),
  selectStage(i){stageIndex=i;stageSelection=new Set([i]);selectTarget('stage');refresh();},selectStages(indices){stageSelection=new Set(indices);stageIndex=indices[0];selectTarget('stage');refresh();},selectObject(i){objectIndex=i;selection=new Set([i]);selectTarget('object');refresh();},
  import(d){replaceCourse(normalizeDocument(d),'Test import');},stats:()=>({renderCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,selectedStage:stageIndex,selectedStages:[...stageSelection],selectedObjects:[...selection],canUndo:model.canUndo,canRedo:model.canRedo,connectionPreview:!!connectionPreview}),
  projectStage(i){const s=model.document.stages[i],section=stageFrame(s,model.document.theme,model.document.stageProperties[i]||{},.5);return V(...section.center).lerp(V(...section.left),.35).project(camera).toArray();},
  projectSurface(i,side=1,t=.5,across=.35){return V(...rampPoint(stageFaceGeometry(model.document.stages[i],model.document.theme,model.document.stageProperties[i]||{},side),across,t)).project(camera).toArray();},
  projectObject(i){const mesh=meshes.find(mesh=>mesh.userData.source.object===i);return mesh?new T.Box3().setFromObject(mesh).getCenter(V()).project(camera).toArray():null;},
  objectPose(i){const mesh=meshes.find(mesh=>mesh.userData.source.object===i);return mesh?{position:mesh.position.toArray(),yaw:mesh.rotation.y}:null;},
  attachmentPick:()=>({active:!!attachmentPick,valid:!!attachmentPreview,...(attachmentPreview?{anchor:structuredClone(attachmentPreview.anchor),position:[...attachmentPreview.position],ghostPosition:attachmentGroup.userData.ghost.position.toArray(),ghostYaw:attachmentGroup.userData.ghost.rotation.y,deviation:attachmentPreview.deviation}:{})}),
  practicePreview:()=>({visible:entryGroup.visible,...(entryPreview?{...structuredClone(entryPreview),worldPosition:entryGroup.getWorldPosition(V()).toArray(),worldFootpoint:entryGroup.children[2].getWorldPosition(V()).toArray(),worldFacing:V(0,0,-1).transformDirection(entryGroup.matrixWorld).toArray(),screen:V(...entryPreview.position).project(camera).toArray()}:{}),geometryIds:entryGroup.children.map(object=>object.geometry?.uuid)}),
  profileHandles:()=>handles.filter(handle=>handle.userData.profile).map(handle=>{const profile=handle.userData.profile;return {...profile,screen:V(...profile.point).project(camera).toArray(),stepScreen:V(...profile.point).addScaledVector(V(...profile.derivative),profile.sample).project(camera).toArray()};}),
  editorState:()=>editorState(),xenofx:()=>xeno.snapshot(),async whenEnvironmentReady(){await xenoPreview.environmentReady;return xenoPreview.stats();}
};
requestAnimationFrame(frame);
