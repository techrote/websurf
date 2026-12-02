import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {courses} from '../courses.mjs';
import {qualifyWorkshopPractice} from './workshop-practice-actions.mjs';
import {qualifyWorkshopEntryPreview} from './workshop-entry-preview-actions.mjs';

const sources=['workshop.html','workshop.mjs','workshop-model.mjs','workshop-practice-preview.mjs','stage-practice.mjs','scene-compiler.mjs','scene-objects.mjs','map-schema.mjs','game.mjs','courses.mjs','physics.mjs','collision.mjs','simulation.mjs','tests/workshop-practice-actions.mjs','tests/workshop-entry-preview-actions.mjs','tests/workshop-practice-browser.mjs'];
const hashSources=async()=>Object.fromEntries(await Promise.all(sources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const sourceHashes=await hashSources(),errors=[];
const report={version:2,at:new Date().toISOString(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),qualificationCommit:process.env.QUALIFICATION_COMMIT||null,sourceHashes,passed:false,scope:'Actual Chromium Workshop entry visualization, spatial controls, persistence and section-practice navigation. No physical mouse-feel or owner acceptance claim.'};
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>!!window.workshopTest);
  await mkdir('artifacts',{recursive:true});
  await qualifyWorkshopEntryPreview(page,courses);await qualifyWorkshopPractice(page,courses);
  assert.deepEqual(errors,[]);
  report.passed=true;
} catch(error) {
  report.error=error.stack;throw error;
} finally {
  await browser?.close();server.kill();
  report.errors=errors;report.sourceHashesAfter=await hashSources();
  report.mixedSourceSnapshot=Object.entries(sourceHashes).some(([file,hash])=>report.sourceHashesAfter[file]!==hash);
  if(report.mixedSourceSnapshot){report.passed=false;report.error||='Source files changed during the qualification.';}
  await mkdir('artifacts',{recursive:true});
  await writeFile('artifacts/workshop-practice-browser.json',JSON.stringify(report,null,2)+'\n');
}
assert.equal(report.mixedSourceSnapshot,false,'practice evidence must use one source snapshot');
console.log('Workshop practice browser PASS: preserved source through both edit returns; seven invalid queries stay idle and retain draft/PBs.');
