import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {resolvedTriggerCollation,withTriggerCollation} from './runtime-identity.mjs';
import {makeRunIdentity,RunStore} from './run-system.mjs';
import {hashData} from './replay.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';

test('effective run settings include the actual default trigger collation',()=>{
  assert.deepEqual(resolvedTriggerCollation(),new Intl.Collator().resolvedOptions());
  const settings={hz:66,numericRuntime:'same-UA',gravity:800},before=structuredClone(settings),effective=withTriggerCollation(settings);
  assert.deepEqual(effective,{...settings,triggerCollation:new Intl.Collator().resolvedOptions()});assert.deepEqual(settings,before);assert.notEqual(effective,settings);
});

test('a caller cannot spoof the runtime collation or mutate a later descriptor',()=>{
  const effective=withTriggerCollation({numericRuntime:'same-UA',triggerCollation:{locale:'spoofed'}});assert.deepEqual(effective.triggerCollation,new Intl.Collator().resolvedOptions());
  effective.triggerCollation.locale='mutated';assert.deepEqual(withTriggerCollation().triggerCollation,new Intl.Collator().resolvedOptions());
});

test('every identity caller receives actual collation, including absent runtime and spoofed settings',()=>{
  const course={id:'identity-fixture'};
  for(const settings of [{},{numericRuntime:'same-UA'},{numericRuntime:'same-UA',triggerCollation:{locale:'spoofed'}}]) {
    const identity=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:66,settings});assert.equal(identity.settingsHash,hashData(withTriggerCollation(settings)));
  }
});

test('same-UA Node processes partition default collations while preserving same-locale identity',()=>{
  const source=`import {makeRunIdentity} from './run-system.mjs';import {PHYSICS_VERSION} from './simulation.mjs';console.log(JSON.stringify({collation:new Intl.Collator().resolvedOptions(),identity:makeRunIdentity({course:{id:'identity-fixture'},physicsVersion:PHYSICS_VERSION,hz:66,settings:{numericRuntime:'same-UA'}})}));`;
  const read=locale=>{const result=spawnSync(process.execPath,['--input-type=module','-e',source],{cwd:new URL('.',import.meta.url),env:{...process.env,LANG:locale,LC_ALL:locale},encoding:'utf8',timeout:10000});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
  const english=read('en_US.UTF-8'),danish=read('da_DK.UTF-8'),again=read('en_US.UTF-8');assert.equal(english.collation.locale,'en-US');assert.equal(danish.collation.locale,'da-DK');assert.notEqual(english.identity.key,danish.identity.key);assert.equal(english.identity.key,again.identity.key);
});

test('legacy PB summaries stay stored under their previous keys and are not compared with new identities',()=>{
  const course={id:'identity-fixture'},settings={numericRuntime:'same-UA'},current=makeRunIdentity({course,physicsVersion:PHYSICS_VERSION,hz:66,settings}),descriptor={version:2,courseId:course.id,courseHash:hashData(course),physicsVersion:PHYSICS_VERSION,hz:66,settingsHash:hashData(settings)},legacy={...descriptor,key:'surf2-'+hashData(descriptor)};
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)},store=new RunStore(storage);assert.notEqual(current.key,legacy.key);
  assert.equal(store.save({identity:legacy,ticks:66,maxSpeed:650,splits:[],route:[],verified:true,clean:true}).ok,true);
  const restored=new RunStore(storage);assert.equal(restored.get(legacy).ticks,66);assert.equal(restored.get(current),null);assert.equal(restored.list().length,1);
});
