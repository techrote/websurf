// Isolated one-line candidate: do not evaluate unused poses for static triangles.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const hash=source=>createHash('sha256').update(source).digest('hex');
const before='const p0=sampleMotion(o,t0),p1=sampleMotion(o,t1),';
const after='const p0=o.motion?sampleMotion(o,t0):null,p1=o.motion?sampleMotion(o,t1):null,';
export function staticMotionSource(source){assert.equal(source.split(before).length,2,'Unique unused-static-pose patch anchor');return source.replace(before,after);}
export async function createStaticMotionPrototype({observe=false}={}) {
  const directory=await mkdtemp(join(tmpdir(),'websurf-static-motion-')),sourceSHA256={},candidateSHA256={},executedSHA256={reference:{},candidate:{}};
  try {
    for(const version of ['reference','candidate'])await mkdir(join(directory,version));
    for(const path of ['physics.mjs','collision.mjs','simulation.mjs','movement-profile.mjs']) {
      const source=await readFile(new URL('../'+path,import.meta.url),'utf8'),candidate=path==='simulation.mjs'?staticMotionSource(source):source;sourceSHA256[path]=hash(source);candidateSHA256[path]=hash(candidate);
      for(const [version,original] of [['reference',source],['candidate',candidate]]) {
        let text=original;if(observe&&path==='simulation.mjs'){text=text.replace('export function sampleMotion(object,time=0) {','export function sampleMotion(object,time=0) {\n  sampleCallCount++;');text+='\nlet sampleCallCount=0;export function resetMotionCalls(){sampleCallCount=0;}export function readMotionCalls(){return sampleCallCount;}\n';}
        executedSHA256[version][path]=hash(text);await writeFile(join(directory,version,path),text);
      }
    }
    const reference=await import(pathToFileURL(join(directory,'reference','simulation.mjs')).href),candidate=await import(pathToFileURL(join(directory,'candidate','simulation.mjs')).href);
    return {reference,candidate,sourceSHA256,candidateSHA256,executedSHA256,dispose:()=>rm(directory,{recursive:true,force:true})};
  } catch(error){await rm(directory,{recursive:true,force:true});throw error;}
}
