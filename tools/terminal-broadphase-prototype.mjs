// Isolated optimization research. No production module imports this file.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const hash=text=>createHash('sha256').update(text).digest('hex');
function replaceOnce(text,from,to){assert.equal(text.split(from).length,2,'Prototype patch anchor must occur exactly once: '+from.slice(0,90));return text.replace(from,to);}
export function prototypeSource(source,{observe=true,minStatic=16}={}) {
  assert.ok(Number.isInteger(minStatic)&&minStatic>=0&&minStatic<=128);
  const anchor="  const terminalVolumes=world.triggers.filter(o=>o.kind==='teleport'||o.kind==='finish'||o.kind==='void');";
  const injected=`
  // RESEARCH ONLY: static terminal culling. Moving objects are never culled.
  // The 1e-6 broadphase-only pad exceeds sweepBox's 1e-9 parallel threshold
  // and transform roundoff within this bounded fast path. It changes no sweep.
  const terminalPad=1e-6,terminalCoordinateLimit=1e6;
  const terminalStats={queries:0,possible:0,offered:0,pruned:0,fallbackQueries:0,static:0,unconditional:0};
  const terminalRecords=terminalVolumes.map((object,order)=>({object,order,...boundsForBox(object)}));
  const boundedVector=value=>finite3(value)&&value.every(n=>Math.abs(n)<=terminalCoordinateLimit);
  const cullable=record=>!record.object.motion&&boundedVector(record.object.pos)&&boundedVector(record.object.size)&&record.object.size.every(n=>n>=0)&&boundedVector(record.object.pivot||record.object.origin||record.object.pos)&&Number.isFinite(record.object.yaw||0)&&Math.abs(record.object.yaw||0)<=360&&boundedVector(record.min)&&boundedVector(record.max);
  const terminalStatic=terminalRecords.filter(cullable),terminalAlways=terminalRecords.filter(record=>!cullable(record));
  terminalStats.static=terminalStatic.length;terminalStats.unconditional=terminalAlways.length;
  const terminalTree=terminalStatic.length>=${minStatic}?createBroadphase(terminalStatic):null;
  function terminalCandidates(start,end) {
    ${observe?'terminalStats.queries++;terminalStats.possible+=terminalVolumes.length;':''}
    if(!terminalTree||!boundedVector(start)||!boundedVector(end)) {${observe?'terminalStats.offered+=terminalVolumes.length;terminalStats.fallbackQueries++;':''}return terminalVolumes;}
    const records=[...terminalTree.query(segmentBounds(start,end,terminalPad)),...terminalAlways];records.sort((a,b)=>a.order-b.order);
    ${observe?'terminalStats.offered+=records.length;terminalStats.pruned+=terminalVolumes.length-records.length;':''}
    return records.map(record=>record.object);
  }`;
  let text=replaceOnce(source,anchor,anchor+injected);
  const fallbackObservation=observe?'if(!terminalTree){terminalStats.queries++;terminalStats.possible+=terminalVolumes.length;terminalStats.offered+=terminalVolumes.length;terminalStats.fallbackQueries++;}\n    ':'';
  text=replaceOnce(text,'    for(const object of terminalVolumes) {','    '+fallbackObservation+'for(const object of terminalTree?terminalCandidates(start,end):terminalVolumes) {');
  text=replaceOnce(text,"export const PHYSICS_VERSION = 'websurf-surf-renaissance-4';","export const PHYSICS_VERSION = 'websurf-surf-renaissance-4-terminal-prototype';");
  text=replaceOnce(text,'return {state,step,reset,setState,world,settings:','return {state,step,reset,setState,world,researchTerminalStats:()=>({...terminalStats}),researchTerminalCandidates:(a,b)=>terminalCandidates(a,b),researchTerminalSweeps:(a,b,t0=0,t1=dt)=>terminalVolumes.filter(o=>volumeSweep(o,a,b,t0,t1)),settings:');
  return text;
}
export async function createTerminalPrototype(options={}) {
  const directory=await mkdtemp(join(tmpdir(),'websurf-terminal-prototype-')),sourceSHA256={},prototypeSHA256={},currentSourceSHA256={};
  try {
    const frozen=JSON.parse(await readFile(new URL('../tests/fixtures/movement-v4-terminal-source.json',import.meta.url),'utf8'));
    assert.equal(frozen.format,'websurf-frozen-source');assert.equal(frozen.physicsVersion,'websurf-surf-renaissance-4');await mkdir(join(directory,'reference'));
    for(const path of ['physics.mjs','collision.mjs','simulation.mjs']) {
      const source=frozen.source[path],text=path==='simulation.mjs'?prototypeSource(source,options):source;
      sourceSHA256[path]=hash(source);assert.equal(sourceSHA256[path],frozen.sourceSHA256[path],'Frozen reference integrity: '+path);prototypeSHA256[path]=hash(text);currentSourceSHA256[path]=hash(await readFile(new URL('../'+path,import.meta.url),'utf8'));
      await writeFile(join(directory,path),text);await writeFile(join(directory,'reference',path),source);
    }
    currentSourceSHA256['movement-profile.mjs']=hash(await readFile(new URL('../movement-profile.mjs',import.meta.url),'utf8'));
    const module=await import(pathToFileURL(join(directory,'simulation.mjs')).href),reference=await import(pathToFileURL(join(directory,'reference','simulation.mjs')).href);
    return {...module,referenceCreateSimulation:reference.createSimulation,referencePhysicsVersion:reference.PHYSICS_VERSION,directory,sourceSHA256,currentSourceSHA256,prototypeSHA256,options,dispose:()=>rm(directory,{recursive:true,force:true})};
  }catch(error){await rm(directory,{recursive:true,force:true});throw error;}
}
