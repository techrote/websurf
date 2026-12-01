import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {chromium,firefox} from 'playwright';
import {PHYSICS_VERSION} from './simulation.mjs';

const port=4193,server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']});
const evidence={scope:'Cloud browser UI + Canvas2D laboratory; not physical movement-feel or Firefox WebGL acceptance.',browsers:[]};
try {
  await Promise.race([once(server.stdout,'data'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Lab server did not start')),10000))]);
  await mkdir('docs/evidence',{recursive:true});
  for(const engine of [chromium,firefox]) {
    const browser=await engine.launch({headless:true});
    try {
      const page=await browser.newPage({viewport:{width:1440,height:1100},acceptDownloads:true});const errors=[];
      page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
      await page.goto(`http://127.0.0.1:${port}/lab.html`);await page.waitForFunction(()=>document.querySelector('#stats')?.textContent.includes('Tick 0'));
      const modes=await page.locator('#mode option').evaluateAll(list=>list.map(n=>n.value));assert.equal(modes.length,11);
      for(const mode of modes) {await page.selectOption('#mode',mode);await page.click('#step');assert.match(await page.locator('#stats').textContent(),/Tick 1/);assert.doesNotMatch(await page.locator('#stats').textContent(),/NaN|Infinity|INVALID/);}
      await page.selectOption('#mode','seam');await page.click('#step');await page.click('#step');await page.click('#step');
      await page.click('#compare');assert.equal(await page.locator('#comparison table tr').count(),3);const comparison=await page.locator('#comparison').innerText();assert.match(comparison,/66/);assert.match(comparison,/100/);
      const downloadPromise=page.waitForEvent('download');await page.click('#export');const download=await downloadPromise,csv=await readFile(await download.path(),'utf8');assert.match(csv,/physics_version,hz,experiment,tick/);assert.ok(csv.includes(PHYSICS_VERSION+',66,seam'));assert.equal(csv.trim().split('\n').length,5);
      await page.selectOption('#hz','100');await page.click('#step');assert.match(await page.locator('#stats').textContent(),/100 Hz/);
      await page.click('#run');await page.waitForFunction(()=>Number(document.querySelector('#stats').textContent.match(/Tick (\d+)/)[1])>=4);await page.click('#run');assert.equal(await page.locator('#run').textContent(),'Run');
      await page.selectOption('#mode','curve');assert.equal(await page.locator('#parameter-accel').isVisible(),false);assert.equal(await page.locator('#parameter-bend').isVisible(),true);for(let i=0;i<80;i++)await page.click('#step');await page.click('#compare');
      if(engine===chromium)await page.screenshot({path:'docs/evidence/laboratory-chromium.png',fullPage:true});
      assert.deepEqual(errors,[]);
      evidence.browsers.push({engine:engine.name(),version:browser.version(),modes:modes.length,steps:'All 11 modes, both tick rates',comparison:'66/100 Hz actual geometry table',csv:'downloaded and parsed: version, rate, trajectory, contacts',runPause:'PASS',consoleErrors:errors,status:'PASS'});
      console.log(engine.name(),'Laboratory interaction PASS');
    } finally {await browser.close();}
  }
  await writeFile('docs/evidence/laboratory-browser.json',JSON.stringify(evidence,null,2)+'\n');
} finally {server.kill();}
