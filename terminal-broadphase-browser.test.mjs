import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium,firefox} from 'playwright';
import {PHYSICS_VERSION} from './simulation.mjs';
import {KINEMATIC_SPECIMENS} from './tools/kinematic-specimens.mjs';
const hash=text=>createHash('sha256').update(text).digest('hex');
await mkdir('artifacts',{recursive:true});await mkdir('docs/evidence',{recursive:true});
const directory=await mkdtemp(join(process.cwd(),'artifacts','terminal-browser-')),assetPath='/artifacts/'+basename(directory),frozen=JSON.parse(await readFile('tests/fixtures/movement-v4-terminal-source.json','utf8'));
const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,scope:'GPU-disabled exact within-engine comparison of frozen v4 and current production, including every state/event/trace scalar with Object.is. No cross-engine tolerance or physical-device claim.',referenceSourceSHA256:frozen.sourceSHA256,sourceSHA256:{},inspectionSourceSHA256:{},browsers:[],status:'INCOMPLETE'};let server=null;
try {
  assert.equal(frozen.physicsVersion,PHYSICS_VERSION);await mkdir(join(directory,'reference'));await mkdir(join(directory,'inspection'));
  for(const path of ['physics.mjs','collision.mjs','simulation.mjs']) {
    assert.equal(hash(frozen.source[path]),frozen.sourceSHA256[path]);await writeFile(join(directory,'reference',path),frozen.source[path]);let source=await readFile(path,'utf8');report.sourceSHA256[path]=hash(source);
    if(path==='simulation.mjs') {const anchor='return {state,step,reset,setState,world,settings:';assert.equal(source.split(anchor).length,2);source=source.replace(anchor,'return {state,step,reset,setState,world,probeTerminalCandidates:(a,b)=>terminalTree?terminalCandidates(a,b):terminalVolumes,probeTerminalSweeps:(a,b,t0=0,t1=dt)=>terminalVolumes.filter(o=>volumeSweep(o,a,b,t0,t1)),settings:');}
    report.inspectionSourceSHA256[path]=hash(source);await writeFile(join(directory,'inspection',path),source);
  }
  // The frozen v4 reference is self-contained; only current inspection needs the new profile module.
  const profileSource=await readFile('movement-profile.mjs','utf8');
  report.sourceSHA256['movement-profile.mjs']=hash(profileSource);report.inspectionSourceSHA256['movement-profile.mjs']=hash(profileSource);
  await writeFile(join(directory,'inspection','movement-profile.mjs'),profileSource);
  await writeFile(join(directory,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Terminal differential</title><p>Numerical qualification; rendering disabled.</p>');
  const port=4199;server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']});let readyTimer;
  try{await Promise.race([once(server.stdout,'data'),new Promise((_,reject)=>{readyTimer=setTimeout(()=>reject(Error('Probe server unavailable')),10000);})]);}finally{clearTimeout(readyTimer);}
  const engines=process.env.TERMINAL_BROWSER?[{chromium,firefox}[process.env.TERMINAL_BROWSER]]:[chromium,firefox];assert.ok(engines.every(Boolean));report.requestedBrowsers=engines.map(e=>e.name());
  const groups=[{group:'boundaries'},...KINEMATIC_SPECIMENS.map(specimenFilter=>({group:'kinematics',specimenFilter})),{group:'courses'},{group:'stress'},{group:'direct'}];
  for(const engine of engines) {
    const entry={name:engine.name(),status:'INCOMPLETE',groups:[],errors:[],lifecycle:[],comparedTicks:0,boundaries:0,kinematics:0,courses:0,stress:0,directQueries:{queries:0,hits:0,omissions:0}};report.browsers.push(entry);let browser=null,closing=false;
    try {
      browser=await engine.launch(engine===chromium?{headless:true,args:['--disable-gpu','--disable-dev-shm-usage']}:{headless:true,firefoxUserPrefs:{'layers.acceleration.disabled':true,'gfx.webrender.force-disabled':true}});
      entry.version=browser.version();browser.on('disconnected',()=>{if(!closing)entry.lifecycle.push({event:'unexpected-disconnect',at:new Date().toISOString()});});
      const page=await browser.newPage({viewport:{width:960,height:640}});page.on('pageerror',error=>entry.errors.push(String(error)));page.on('crash',()=>entry.lifecycle.push({event:'page-crash',at:new Date().toISOString()}));
      await page.goto('http://127.0.0.1:'+port+assetPath+'/index.html');entry.userAgent=await page.evaluate(()=>navigator.userAgent);
      for(const group of groups) {
        const label=entry.name+':'+group.group+(group.specimenFilter?':'+group.specimenFilter:'');console.log('Terminal differential start '+label);let timer;
        const started=Date.now();let result;
        try {
          result=await Promise.race([page.evaluate(async options=>{const {runTerminalBrowserProbe}=await import('/tools/terminal-browser-probe.mjs');return runTerminalBrowserProbe(options);},{referenceURL:assetPath+'/reference/simulation.mjs',inspectionURL:assetPath+'/inspection/simulation.mjs',...group}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Numerical phase deadline: '+label)),60000);})]);
        } finally {clearTimeout(timer);}
        assert.equal(result.status,'PASS');assert.equal(result.physicsVersion,PHYSICS_VERSION);entry.groups.push({...result,elapsedMs:Date.now()-started});entry.comparedTicks+=result.comparedTicks;
        for(const key of ['boundaries','kinematics','courses','stress'])entry[key]+=result[key].length;
        for(const key of ['queries','hits','omissions'])entry.directQueries[key]+=result.directQueries[key];
        await writeFile('docs/evidence/terminal-broadphase-browser.json',JSON.stringify(report,null,2)+'\n');console.log('Terminal differential PASS '+label+' ticks='+result.comparedTicks);
      }
      assert.equal(entry.boundaries,436);assert.equal(entry.kinematics,512);assert.equal(entry.courses,8);assert.equal(entry.stress,2);assert.equal(entry.directQueries.queries,12002);assert.equal(entry.directQueries.omissions,0);assert.deepEqual(entry.errors,[]);assert.deepEqual(entry.lifecycle,[]);entry.status='PASS';
    } catch(error) {entry.status='FAILED';entry.failure=String(error.stack||error).slice(0,6000);throw error;}
    finally {closing=true;if(browser)await browser.close();}
  }
  report.status='PASS';console.log('Exact terminal browser differential PASS '+report.browsers.map(b=>b.name+':'+b.comparedTicks+' ticks').join(', '));
}catch(error){report.failure={message:String(error.stack||error).slice(0,6000)};throw error;}
finally{if(server)server.kill();await rm(directory,{recursive:true,force:true});report.completed=new Date().toISOString();await writeFile('docs/evidence/terminal-broadphase-browser.json',JSON.stringify(report,null,2)+'\n');}
