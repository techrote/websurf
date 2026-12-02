import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {courses,getCourse} from '../courses.mjs';
import {qualifyWorkshopLifecycle} from './workshop-lifecycle-actions.mjs';
import {qualifyWorkshopImportRace,qualifyWorkshopImportOrdering} from './workshop-import-actions.mjs';

const sources=['workshop.html','workshop.css','workshop.mjs','workshop-model.mjs','workshop-handles.mjs','workshop-practice-preview.mjs','scene-compiler.mjs','scene-objects.mjs','map-schema.mjs','courses.mjs','connected-courses.mjs','physics.mjs','collision.mjs','simulation.mjs','tests/workshop-lifecycle-actions.mjs','tests/workshop-lifecycle-browser.mjs','tests/workshop-import-actions.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const sourceHashes=await hashes(),errors=[];
const report={version:3,at:new Date().toISOString(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),qualificationCommit:process.env.QUALIFICATION_COMMIT||null,sourceHashes,passed:false};
const server=spawn(process.execPath,['tools/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(origin+'/workshop.html?test=1');await page.waitForFunction(()=>!!window.workshopTest);
  await mkdir('artifacts',{recursive:true});Object.assign(report,await qualifyWorkshopLifecycle(page,courses));
  report.importRace=await qualifyWorkshopImportRace(page,courses,getCourse);
  report.importOrdering=await qualifyWorkshopImportOrdering(page,courses,getCourse);
  assert.deepEqual(errors,[]);report.passed=true;
}catch(error){report.error=error.stack;throw error;}
finally{
  await browser?.close();server.kill();report.errors=errors;report.sourceHashesAfter=await hashes();
  report.mixedSourceSnapshot=Object.entries(sourceHashes).some(([file,hash])=>report.sourceHashesAfter[file]!==hash);
  if(report.mixedSourceSnapshot){report.passed=false;report.error||='Source files changed during the qualification.';}
  await mkdir('artifacts',{recursive:true});await writeFile('artifacts/workshop-lifecycle-browser.json',JSON.stringify(report,null,2)+'\n');
}
assert.equal(report.mixedSourceSnapshot,false,'lifecycle evidence must use one source snapshot');
console.log('Workshop lifecycle browser PASS: interrupted stage/profile/object drags restore committed data, selection and rendered pose; late events cannot revive them.');
