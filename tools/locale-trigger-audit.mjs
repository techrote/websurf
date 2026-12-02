// Isolated default-collation audit. No runtime or physics edits.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {newObject} from '../scene-objects.mjs';
import {validateDocument} from '../map-schema.mjs';
import {compileCourse} from '../courses.mjs';
import {createSimulation,PHYSICS_VERSION} from '../simulation.mjs';
import {makeRunIdentity} from '../run-system.mjs';
import {hashData} from '../replay.mjs';
import {withTriggerCollation} from '../runtime-identity.mjs';
const runtime='identical-UA-locale-audit',hash=text=>createHash('sha256').update(text).digest('hex');
function legacyIdentity(course,hz,settings) {const descriptor={version:2,courseId:course.id,courseHash:hashData(course),physicsVersion:PHYSICS_VERSION,hz,settingsHash:hashData(settings)};return 'surf2-'+hashData(descriptor);}
function courseFor(ids,kind='teleport') {
  return {version:2,id:'locale-trigger-audit',name:'Locale trigger audit',theme:0,mode:'standard',spawn:[0,100,0],yaw:0,launch:2000,killY:-10000,
    stages:[[6000,5000,6000,0,800,400,1.5,[]]],stageProperties:[{scenery:false,boosters:false,ceiling:false,checkpoint:false}],
    objects:ids.map((id,index)=>({...newObject(kind),id,x:0,y:100,z:-20,w:100,h:100,d:16,dx:index?1000:-1000,dy:100,dz:0,velocityPolicy:'preserve'}))};
}
if(process.argv.includes('--child')) {
  const collation=new Intl.Collator().resolvedOptions(),rows=[];
  for(const ids of [['a','A'],['i','I']])for(const kind of ['teleport','split'])for(const hz of [66,100]) {
    const course=courseFor(ids,kind);validateDocument(course);const scene=compileCourse(course),options={hz,launch:2000,gravity:0,killY:scene.killY},simulation=createSimulation(scene,{...options,trace:true});simulation.step({});
    const settings={...options,numericRuntime:runtime},identity=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz,settings}),effectiveSettings=withTriggerCollation(settings);
    assert.equal(identity.settingsHash,hashData(effectiveSettings),'makeRunIdentity must augment settings centrally with actual collation');
    rows.push({ids,kind,hz,validated:true,documentSHA256:hash(JSON.stringify(course)),legacyIdentity:legacyIdentity(course,hz,settings),currentIdentity:identity.key,effectiveSettings,events:simulation.state.events,position:simulation.state.position,velocity:simulation.state.velocity,invalid:simulation.state.invalid});
  }
  let unicodeRejection=null;try{validateDocument(courseFor(['ä','z']));}catch(error){unicodeRejection=error.message;}
  console.log(JSON.stringify({requestedLocale:process.env.LANG,node:process.version,icu:process.versions.icu,collation,unicodeRejection,rows}));
} else {
  const locales=['en_US.UTF-8','sv_SE.UTF-8','da_DK.UTF-8','tr_TR.UTF-8','de_DE.UTF-8','ja_JP.UTF-8'],runs=[];
  for(const locale of locales) {const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child'],{env:{...process.env,LANG:locale,LC_ALL:locale},encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);runs.push(JSON.parse(child.stdout));}
  const english=runs[0],danish=runs[2],pairs=[];
  for(const a of english.rows){const b=danish.rows.find(row=>row.hz===a.hz&&row.kind===a.kind&&row.ids.join()===a.ids.join());assert.equal(a.documentSHA256,b.documentSHA256);assert.equal(a.legacyIdentity,b.legacyIdentity);assert.notEqual(a.currentIdentity,b.currentIdentity);if(a.ids[0]==='a'){assert.notDeepEqual(a.events.map(e=>[e.type,e.id]),b.events.map(e=>[e.type,e.id]));if(a.kind==='teleport')assert.notDeepEqual(a.position,b.position);}pairs.push({kind:a.kind,hz:a.hz,ids:a.ids,legacyIdentityCollides:a.legacyIdentity===b.legacyIdentity,currentIdentitySeparates:a.currentIdentity!==b.currentIdentity,sameEvents:JSON.stringify(a.events)===JSON.stringify(b.events),samePosition:JSON.stringify(a.position)===JSON.stringify(b.position)});}
  assert.ok(runs.every(run=>run.unicodeRejection));const sourceSHA256={};for(const path of ['simulation.mjs','scene-objects.mjs','run-system.mjs','runtime-identity.mjs','movement-profile.mjs'])sourceSHA256[path]=hash(await readFile(new URL('../'+path,import.meta.url),'utf8'));
  const report={generated:new Date().toISOString(),physicsVersion:PHYSICS_VERSION,scope:'Same Node and ICU, different default process locales. Legacy settings hashes collide; central actual-collation augmentation partitions them. Validated ASCII IDs and unchanged v4 physics.',status:'PASS',sourceSHA256,runs,englishVersusDanish:pairs,limitation:'Resolved collation partitions the observed locale difference. It does not prove cross-engine numerical equivalence or identical ICU implementations; strict replay verification remains required.'};
  await mkdir(new URL('../docs/evidence/',import.meta.url),{recursive:true});await writeFile(new URL('../docs/evidence/locale-identity-audit.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log('Locale identity audit PASS: legacy keys collide; current keys partition actual trigger collation at66/100 Hz.');
}
