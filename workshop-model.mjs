import {normalizeDocument,validateDocument,LIMITS} from './map-schema.mjs';
import {validateObjects} from './scene-objects.mjs';
import {stageGeometry,alignStageToExit,stageConnection,resolveObjectAnchor} from './scene-compiler.mjs';

const clone=value=>structuredClone(value);
const wrapYaw=value=>((value+180)%360+360)%360-180;
const worldPoseKeys=['x','y','z','yaw'];
const resolvedObject=(document,object)=>resolveObjectAnchor(object,document.stages,document.theme,document.stageProperties);
function detachedObject(document,object){const resolved=clone(resolvedObject(document,object));delete resolved.anchor;return resolved;}

function indices(values,length,label) {
  const result=[...new Set(values||[])].sort((a,b)=>a-b);
  if(result.some(i=>!Number.isInteger(i)||i<0||i>=length)) throw Error('Unknown '+label+' in selection');
  return result;
}

export function normalizeSelection(document,selection={}) {
  return {stages:indices(selection.stages,document.stages.length,'stage'),objects:indices(selection.objects,document.objects.length,'object')};
}

export function selectionOrigin(document,selection) {
  const selected=normalizeSelection(document,selection),points=[...selected.stages.map(i=>document.stages[i].slice(0,3)),...selected.objects.map(i=>{const o=resolvedObject(document,document.objects[i]);return [o.x,o.y,o.z];})];
  if(!points.length) throw Error('Select at least one stage or object');
  return [0,1,2].map(axis=>(Math.min(...points.map(p=>p[axis]))+Math.max(...points.map(p=>p[axis])))/2);
}

/** One transform shared by viewport previews, numerical edits and group actions. */
export function transformSelection(document,selection,{translation=[0,0,0],rotation=0,scale=1,pivot}={}) {
  const selected=normalizeSelection(document,selection),origin=pivot||selectionOrigin(document,selected);
  if(selected.objects.some(index=>document.objects[index].anchor))throw Error('Detach attached objects before world move, rotate or scale transforms. Their stage can still move them.');
  if(!Array.isArray(translation)||translation.length!==3||!translation.every(Number.isFinite)||!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite)||!Number.isFinite(rotation)||!Number.isFinite(scale)||scale<=0||scale>10) throw Error('Invalid group transform');
  const next=clone(document),angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const point=p=>{const x=(p[0]-origin[0])*scale,y=(p[1]-origin[1])*scale,z=(p[2]-origin[2])*scale;return [origin[0]+x*c+z*s+translation[0],origin[1]+y+translation[1],origin[2]-x*s+z*c+translation[2]];};
  for(const index of selected.stages) {
    const stage=next.stages[index],properties=next.stageProperties[index]||{},effective=stageGeometry(stage,next.theme,properties);
    stage.splice(0,3,...point(stage.slice(0,3)));if(rotation)stage[3]=wrapYaw(stage[3]+rotation);
    if(scale!==1) {
      stage[4]*=scale;stage[5]*=scale;
      for(const key of ['bend','bank','drop','bankStart','bankEnd','endWidth','waveHeight']) {
        const value=properties[key]??(key==='waveHeight'&&properties.shape==='wave'?80:effective[key]);
        if(value!==undefined) properties[key]=value*scale;
      }
    }
    next.stageProperties[index]=properties;
  }
  for(const index of selected.objects) {
    const object=next.objects[index];[object.x,object.y,object.z]=point([object.x,object.y,object.z]);if(rotation)object.yaw=wrapYaw(object.yaw+rotation);
    for(const key of ['w','h','d','bend','bank','drop','bankStart','bankEnd','endWidth','waveHeight']) if(object[key]!==undefined) object[key]*=scale;
    if(object.motion) {
      object.motion.amplitude*=scale;
      if(rotation) {const [x,y,z]=object.motion.axis,axis=[x*c+z*s,y,-x*s+z*c],length=Math.hypot(...axis);object.motion.axis=length?axis.map(value=>value/length):axis;}
    }
  }
  if(selected.stages.includes(0)) {
    if(next.spawn) next.spawn=point(next.spawn);
    if(next.yaw!==undefined&&rotation) next.yaw=wrapYaw(next.yaw+rotation);
  }
  validateDocument(next,{topology:false});return next;
}

/** Clipboard links are local to the fragment; pasted stages keep their topology. */
export function copySelection(document,selection) {
  const selected=normalizeSelection(document,selection);selectionOrigin(document,selected);
  const mapping=new Map(selected.stages.map((index,i)=>[index,i]));let externalLinks=0,detachedAnchors=0;
  const stages=selected.stages.map(index=>{const stage=clone(document.stages[index]);externalLinks+=stage[7].filter(target=>!mapping.has(target)).length;stage[7]=stage[7].filter(target=>mapping.has(target)).map(target=>mapping.get(target));return stage;});
  const stageProperties=selected.stages.map(index=>{const properties=clone(document.stageProperties[index]||{}),effective=stageGeometry(document.stages[index],document.theme,properties);return {...properties,bend:effective.bend,bank:effective.bank};});
  const included=new Set(selected.objects);
  document.objects.forEach((object,index)=>{if(object.anchor&&mapping.has(object.anchor.stage))included.add(index);});
  const objects=[...included].sort((a,b)=>a-b).map(index=>{
    const object=clone(resolvedObject(document,document.objects[index]));
    if(object.anchor){if(mapping.has(object.anchor.stage))object.anchor.stage=mapping.get(object.anchor.stage);else{delete object.anchor;detachedAnchors++;}}
    return object;
  });
  return {format:'websurf-workshop-selection',version:1,theme:document.theme,stages,stageProperties,objects,externalLinks,detachedAnchors,copiedAttachments:objects.filter(object=>object.anchor).length};
}

function uniqueObjectId(object,ids) {
  const stem=(object.id||object.kind||'object').slice(0,48)+'-copy';let id=stem,serial=2;
  while(ids.has(id)) id=stem+'-'+serial++;
  ids.add(id);return id;
}

export function pasteSelection(document,fragment,{offset=[300,0,-300]}={}) {
  if(!fragment||fragment.format!=='websurf-workshop-selection'||fragment.version!==1||!Array.isArray(fragment.stages)||!Array.isArray(fragment.stageProperties)||!Array.isArray(fragment.objects)||JSON.stringify(fragment).length>LIMITS.bytes) throw Error('Invalid Workshop selection clipboard');
  if(!fragment.stages.length&&!fragment.objects.length) throw Error('The selection clipboard is empty');
  if(fragment.stages.length) validateDocument({version:2,theme:fragment.theme,stages:fragment.stages,stageProperties:fragment.stageProperties,objects:fragment.objects},{topology:false});
  else {validateObjects(fragment.objects);if(fragment.objects.some(object=>object.anchor))throw Error('Clipboard anchors need their own copied stage; copy detached objects otherwise');}
  if(document.stages.length+fragment.stages.length>LIMITS.stages||document.objects.length+fragment.objects.length>LIMITS.objects) throw Error('Pasting exceeds the stage or object limit');
  const next=clone(document),selection={stages:[],objects:[]},start=next.stages.length,ids=new Set(next.objects.map(object=>object.id));
  for(const [i,source] of fragment.stages.entries()) {
    const stage=clone(source);stage[7]=stage[7].map(target=>target+start);
    selection.stages.push(next.stages.length);next.stages.push(stage);next.stageProperties.push(clone(fragment.stageProperties[i]||{}));
  }
  for(const source of fragment.objects) {const object=clone(source);object.id=uniqueObjectId(object,ids);if(object.anchor)object.anchor.stage+=start;selection.objects.push(next.objects.length);next.objects.push(object);}
  const moved=transformSelection(next,{stages:selection.stages,objects:selection.objects.filter(index=>!next.objects[index].anchor)},{translation:offset});
  for(const index of selection.objects)if(moved.objects[index].anchor)moved.objects[index]=clone(resolvedObject(moved,moved.objects[index]));
  validateDocument(moved,{topology:false});
  return {document:moved,selection,externalLinks:fragment.externalLinks||0,detachedAnchors:fragment.detachedAnchors||0};
}

export function planStageConnection(document,from,to,options={}) {
  if(!document.stages[from]||!document.stages[to]||from===to) throw Error('Choose two different stages');
  const next=clone(document),source=next.stages[from],links=source[7];
  if(!links.includes(to)) {if(links.length===2) throw Error('A stage can link to at most two branches');links.push(to);}
  const aligned=alignStageToExit(source,next.stageProperties[from]||{},next.stages[to],next.stageProperties[to]||{},next.theme,options);
  next.stages[to]=aligned.stage;next.stageProperties[to]=aligned.properties;
  next.stageProperties[from]={...(next.stageProperties[from]||{}),linkMode:'physical'};
  if(to===0) {delete next.spawn;delete next.yaw;}
  validateDocument(next,{topology:false});return {document:next,connection:stageConnection(next,from,to)};
}

/** Whole-document transactions make geometry, links, properties and undo atomic. */
export function createWorkshopModel(initial) {
  let document=normalizeDocument(initial),past=[],future=[];
  function replace(next,{history=true}={}) {
    const normalized=normalizeDocument(next,{topology:false});
    if(JSON.stringify(normalized)===JSON.stringify(document)) return false;
    if(history) {past.push(structuredClone(document));if(past.length>80)past.shift();future=[];}
    document=normalized;return true;
  }
  function edit(change) {
    const next=structuredClone(document),origins=new Map(next.objects.map((object,index)=>[object,document.objects[index]])),byId=new Map(document.objects.filter(object=>object.id).map(object=>[object.id,object]));
    change(next);
    next.objects.forEach((object,index)=>{
      const before=origins.get(object)||(object.id?byId.get(object.id):next.objects.length===document.objects.length?document.objects[index]:null);
      if(object.anchor&&before?.anchor&&worldPoseKeys.some(key=>object[key]!==before[key]))throw Error('Detach the attached object before editing world position or yaw. Edit its anchor to change placement.');
    });
    return replace(next);
  }
  function removeStages(values) {
    const removed=indices(values,document.stages.length,'stage');
    return edit(next=>{
      if(removed.length===next.stages.length) throw Error('Keep at least one stage');
      const keep=next.stages.map((_,i)=>i).filter(i=>!removed.includes(i)),mapping=new Map(keep.map((index,i)=>[index,i]));
      next.objects=next.objects.map(object=>{
        if(!object.anchor)return object;
        if(removed.includes(object.anchor.stage))return detachedObject(next,object);
        object.anchor.stage=mapping.get(object.anchor.stage);return object;
      });
      next.stages=keep.map(index=>next.stages[index]);next.stageProperties=keep.map(index=>next.stageProperties[index]||{});
      next.stages.forEach(stage=>stage[7]=stage[7].filter(target=>mapping.has(target)).map(target=>mapping.get(target)));
      if(removed.includes(0)) {delete next.spawn;delete next.yaw;}
    });
  }
  function paste(fragment,options) {const result=pasteSelection(document,fragment,options);replace(result.document);return result.selection;}
  return {
    get document(){return document;},get canUndo(){return past.length>0;},get canRedo(){return future.length>0;},
    edit,replace,
    load(next,options={}){document=normalizeDocument(next,options);past=[];future=[];},
    exportHistory({maxBytes=400000,maxEntries=12}={}){
      let bytes=0;
      const take=stack=>{const saved=[];for(let i=stack.length-1;i>=Math.max(0,stack.length-maxEntries);i--){const size=JSON.stringify(stack[i]).length;if(bytes+size>maxBytes)break;bytes+=size;saved.unshift(clone(stack[i]));}return saved;};
      return {past:take(past),future:take(future)};
    },
    restoreHistory(history){
      if(!history||!Array.isArray(history.past)||!Array.isArray(history.future)||history.past.length>80||history.future.length>80||JSON.stringify(history).length>1000000)throw Error('Invalid saved edit history');
      const restoredPast=history.past.map(state=>normalizeDocument(state,{topology:false})),restoredFuture=history.future.map(state=>normalizeDocument(state,{topology:false}));
      past=restoredPast;future=restoredFuture;
    },
    undo(){if(!past.length)return false;future.push(document);document=past.pop();return true;},
    redo(){if(!future.length)return false;past.push(document);document=future.pop();return true;},
    removeStage(index){return removeStages([index]);},removeStages,
    copy(selection){return copySelection(document,selection);},paste,
    duplicateStages(values,options){return paste(copySelection(document,{stages:values}),options).stages;},
    duplicateStage(index){return paste(copySelection(document,{stages:[index]})).stages[0];},
    duplicateObjects(values){return paste(copySelection(document,{objects:values}),{offset:[100,0,0]}).objects;},
    attachObject(index,anchor){
      indices([index],document.objects.length,'object');const next=clone(document),object=next.objects[index];
      object.anchor={height:0,yawOffset:0,...clone(anchor)};next.objects[index]=clone(resolvedObject(next,object));return replace(next);
    },
    detachObjects(values){
      const selected=indices(values,document.objects.length,'object'),next=clone(document);
      for(const index of selected)if(next.objects[index].anchor)next.objects[index]=detachedObject(next,next.objects[index]);
      return replace(next);
    },
    deleteObjects(values){const removed=indices(values,document.objects.length,'object');return edit(next=>{next.objects=next.objects.filter((_,i)=>!removed.includes(i));});},
    transform(selection,options){return replace(transformSelection(document,selection,options));},
    previewConnection(from,to,options){return planStageConnection(document,from,to,options);},
    connectStages(from,to,options){return replace(planStageConnection(document,from,to,options).document);},
    extendStage(index,options){
      if(!document.stages[index])throw Error('Unknown stage');
      if(document.stages.length>=LIMITS.stages)throw Error('Stage limit reached');
      const next=clone(document),destination=next.stages.length,stage=clone(next.stages[index]),properties={...clone(next.stageProperties[index]||{}),linkMode:'physical'};
      next.stages.push(stage);next.stageProperties.push(properties);next.stages[index][7]=[destination];
      replace(planStageConnection(next,index,destination,options).document);return destination;
    },
    linkStages(from,to){return edit(d=>{if(!d.stages[from]||!d.stages[to]||from===to)throw Error('Choose two different stages');const links=d.stages[from][7];if(links.includes(to))return;if(links.length===2)throw Error('A stage can link to at most two branches');if(!links.length&&d.stageProperties[from]?.linkMode===undefined)d.stageProperties[from]={...(d.stageProperties[from]||{}),linkMode:'physical'};links.push(to);});}
  };
}
