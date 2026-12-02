import {validateXenoProfile, normaliseXenoProfile, blendXenoProfiles} from './xenofx-profile.mjs';
import {XENOSCAPE_FORMATION_TYPES} from './xenoscape-formation-geometry.mjs';

export const XENO_COMPOSITION_FORMAT = 'websurf-xenoscape-composition';
export const XENO_COMPOSITION_VERSION = 1;
export const XENO_COMPOSITION_LIMITS = Object.freeze({regions:32, landmarks:160, bytes:512*1024, courses:20, storageBytes:3*1024*1024});
export const XENO_COMPOSITION_KEY = 'websurf-xenoscape-compositions-v1';
export const XENO_LANDMARK_TYPES = Object.freeze(['box','sphere','cone','torus','cylinder',...XENOSCAPE_FORMATION_TYPES]);
const clamp = (value,a,b) => Math.max(a,Math.min(b,value));
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const exactKeys = (value,keys,label) => { if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key)))throw Error('Invalid '+label+' fields'); };
const label = (value,max=100) => { if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid composition text');return value.trim(); };
const id = value => { if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(value)||['constructor','prototype','__proto__'].includes(value))throw Error('Invalid visual identity');return value; };
const number = (value,min,max,name) => { if(!Number.isFinite(value)||value<min||value>max)throw Error(name+' must be between '+min+' and '+max);return value; };
const vector = (value,min,max,name) => { if(!Array.isArray(value)||value.length!==3)throw Error(name+' requires three coordinates');return value.map(n=>number(n,min,max,name)); };

/** Strict portable authoring data. This module never mutates a course document. */
export function validateXenoComposition(value,expectedHash) {
  exactKeys(value,['format','version','courseId','courseHash','name','transitionWidth','regions','landmarks'],'composition');
  if(value.format!==XENO_COMPOSITION_FORMAT||value.version!==XENO_COMPOSITION_VERSION)throw Error('Unsupported visual composition version');
  const courseHash=id(value.courseHash);
  if(expectedHash&&expectedHash!==courseHash)throw Error('This composition belongs to different course content');
  if(!Array.isArray(value.regions)||!value.regions.length||value.regions.length>XENO_COMPOSITION_LIMITS.regions)throw Error('Use 1–32 environmental regions');
  let previous=-1;const regionIds=new Set();
  const regions=value.regions.map((region,index)=>{
    exactKeys(region,['id','name','at','profile'],'region');
    const regionId=id(region.id),at=number(region.at,0,1,'Region progress');
    if(regionIds.has(regionId)||at<=previous||(index===0&&at!==0))throw Error('Regions need unique IDs, increasing positions and a first region at 0%');
    regionIds.add(regionId);previous=at;
    return {id:regionId,name:label(region.name),at,profile:validateXenoProfile(region.profile)};
  });
  if(!Array.isArray(value.landmarks)||value.landmarks.length>XENO_COMPOSITION_LIMITS.landmarks)throw Error('Use at most 160 visual landmarks');
  const landmarkIds=new Set();
  const landmarks=value.landmarks.map(item=>{
    exactKeys(item,['id','type','position','size','color','yaw','emission','colliding'],'landmark');
    const landmarkId=id(item.id);if(landmarkIds.has(landmarkId))throw Error('Duplicate landmark ID');landmarkIds.add(landmarkId);
    if(!XENO_LANDMARK_TYPES.includes(item.type)||item.colliding!==false)throw Error('Landmarks must use a supported shape and remain non-colliding');
    return {id:landmarkId,type:item.type,position:vector(item.position,-1000000,1000000,'Landmark position'),size:vector(item.size,1,250000,'Landmark size'),
      color:vector(item.color,0,1,'Landmark colour'),yaw:number(item.yaw,-360,360,'Landmark yaw'),emission:number(item.emission,0,4,'Landmark emission'),colliding:false};
  });
  const result={format:XENO_COMPOSITION_FORMAT,version:1,courseId:id(value.courseId),courseHash,name:label(value.name),
    transitionWidth:number(value.transitionWidth,0,.3,'Transition width'),regions,landmarks};
  if(JSON.stringify(result).length>XENO_COMPOSITION_LIMITS.bytes)throw Error('Visual composition exceeds its size limit');
  return result;
}
export function createXenoComposition({courseId,courseHash,name='Course atmosphere',profile,sidecar,getPreset}) {
  const regions=sidecar?.regions?.length?sidecar.regions.map((region,index)=>({id:'region-'+index,name:region.name,at:region.at,profile:normaliseXenoProfile(getPreset(region.presetId))})):
    [{id:'region-0',name:'First atmosphere',at:0,profile:normaliseXenoProfile(profile)}];
  const landmarks=(sidecar?.landmarks||[]).map(item=>({id:item.id,type:item.type,position:[...item.position],size:[...item.size],color:[...item.color],yaw:item.yaw||0,emission:item.emission||0,colliding:false}));
  return validateXenoComposition({format:XENO_COMPOSITION_FORMAT,version:1,courseId,courseHash,name:String(name).slice(0,100),transitionWidth:sidecar?.transitionWidth??.075,regions,landmarks});
}
export function parseXenoComposition(text,expectedHash) {
  if(typeof text!=='string'||text.length>XENO_COMPOSITION_LIMITS.bytes)throw Error('Visual composition exceeds its import limit');
  return validateXenoComposition(JSON.parse(text),expectedHash);
}
export const exportXenoComposition = value => JSON.stringify(validateXenoComposition(value),null,2)+'\n';

/** Sampling is stateless, including backwards movement and camera cuts. */
export function sampleXenoComposition(composition,routeProgress) {
  const progress=Number.isFinite(routeProgress)?clamp(routeProgress,0,1):0;
  let region=composition.regions[0];
  for(let index=1;index<composition.regions.length;index++) {
    const next=composition.regions[index],width=Math.min(composition.transitionWidth,(next.at-region.at)*.8),start=next.at-width/2,end=next.at+width/2;
    if(progress<start)break;
    if(width>0&&progress<end) {
      const t=clamp((progress-start)/width,0,1),blend=t*t*(3-2*t);
      return {profile:blendXenoProfiles(region.profile,next.profile,blend),regionId:progress<next.at?region.id:next.id,
        regionName:progress<next.at?region.name:next.name,progress,blend,key:region.id+':'+next.id+':'+Math.round(blend*32)};
    }
    region=next;
  }
  return {profile:normaliseXenoProfile(region.profile),regionId:region.id,regionName:region.name,progress,blend:0,key:region.id};
}

const defaultStorage=()=>{try{return globalThis.localStorage||null;}catch{return null;}};
export function createXenoCompositionStore(storage=defaultStorage()) {
  let entries={},warning='';
  try {
    const raw=storage?.getItem(XENO_COMPOSITION_KEY);
    if(raw) {
      if(raw.length>XENO_COMPOSITION_LIMITS.storageBytes)throw Error('Saved compositions exceed the storage budget');
      const value=JSON.parse(raw);exactKeys(value,['format','version','entries'],'saved composition library');
      if(value.format!=='websurf-xenoscape-compositions'||value.version!==1||!plain(value.entries)||Object.keys(value.entries).length>XENO_COMPOSITION_LIMITS.courses)throw Error('Unsupported composition library');
      entries=Object.fromEntries(Object.entries(value.entries).map(([hash,composition])=>[id(hash),validateXenoComposition(composition,hash)]));
    } else if(!storage)warning='Regional authoring is available for this session; browser storage is unavailable.';
  } catch(error){entries={};warning='Saved regional compositions could not be read: '+error.message;}
  function persist(next) {
    const raw=JSON.stringify({format:'websurf-xenoscape-compositions',version:1,entries:next});
    if(raw.length>XENO_COMPOSITION_LIMITS.storageBytes)throw Error('Composition library is full. Export and remove an arrangement first.');
    entries=next;
    try {if(!storage)throw Error('Browser storage is unavailable');storage.setItem(XENO_COMPOSITION_KEY,raw);warning='';return {saved:true,warning};}
    catch(error){warning='Composition applies now but could not be saved: '+error.message;return {saved:false,warning};}
  }
  return {
    get:hash=>Object.hasOwn(entries,hash)?structuredClone(entries[hash]):null,
    list:()=>Object.values(entries).map(value=>({courseId:value.courseId,courseHash:value.courseHash,name:value.name,regions:value.regions.length,landmarks:value.landmarks.length})),
    save(value) {const next=validateXenoComposition(value);if(!Object.hasOwn(entries,next.courseHash)&&Object.keys(entries).length>=XENO_COMPOSITION_LIMITS.courses)throw Error('The regional composition limit was reached');return {composition:structuredClone(next),...persist({...entries,[next.courseHash]:next})};},
    remove(hash){const next={...entries};delete next[hash];return persist(next);},
    snapshot:()=>({count:Object.keys(entries).length,warning}),
  };
}
