import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newEvaluation,loadEvaluation,saveEvaluation,exportEvaluation,evaluationStorageKey,summariseEvaluation,EVALUATION_PROTOCOL} from './evaluator.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';

const build = (digest = 'a', dirty = false) => ({kind:'package',commit:'1'.repeat(40),contentDigest:digest.repeat(64),sourceDirty:dirty,packageVersion:'test-candidate'});
const storage = () => {const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};

test('different packaged content starts unevaluated without overwriting earlier physical notes',()=>{
  const local=storage(),first=build(),second=build('b',true),draft=newEvaluation(undefined,first);
  draft.context='owner-desktop';draft.physicalAttestation=true;draft.checks.reference={status:'needs-work',notes:'Original package has a reproducible entry catch.'};
  assert.equal(saveEvaluation(draft,local,first).saved,true);
  const old=local.values.get(evaluationStorageKey(first)),fresh=loadEvaluation(local,second).draft;
  assert.equal(fresh.candidate,first.commit,'same commit can contain a distinct dirty payload');
  assert.equal(summariseEvaluation(fresh).answered,0);assert.equal(fresh.physicalAttestation,false);
  saveEvaluation(fresh,local,second);assert.equal(local.values.get(evaluationStorageKey(first)),old);
  assert.equal(loadEvaluation(local,first).draft.checks.reference.notes,draft.checks.reference.notes);
  assert.equal(loadEvaluation(local,first).draft.physicalAttestation,true);
  assert.notEqual(evaluationStorageKey(first),evaluationStorageKey(second));
  assert.ok(evaluationStorageKey(first).includes(EVALUATION_PROTOCOL));assert.ok(evaluationStorageKey(first).includes(PHYSICS_VERSION));
});

test('package identity in an exported report is independent from its editable candidate label',()=>{
  const packaged=build(),draft=newEvaluation(undefined,packaged);draft.candidate='Owner comparison on the office display';
  const report=exportEvaluation(draft,{userAgent:'fixture'},packaged);
  assert.equal(report.evaluation.candidate,draft.candidate);assert.equal(report.package.commit,packaged.commit);
  assert.equal(report.package.contentDigest,packaged.contentDigest);assert.equal(report.physicalEvaluation.acceptanceGranted,false);
  assert.equal(report.ownerAcceptance,'NOT_GRANTED_BY_THIS_REPORT');
});

test('an older unscoped evaluation never supplies answers to the current source protocol',()=>{
  const local=storage(),legacy={...newEvaluation(),physicalAttestation:true,context:'owner-desktop'};
  legacy.checks.reference.status='pass';local.setItem('websurf-owner-evaluator-v1',JSON.stringify(legacy));
  const fresh=loadEvaluation(local).draft;assert.equal(summariseEvaluation(fresh).answered,0);assert.equal(fresh.physicalAttestation,false);
  saveEvaluation(fresh,local);assert.equal(JSON.parse(local.getItem('websurf-owner-evaluator-v1')).checks.reference.status,'pass');
});

test('blocked or malformed scoped storage keeps an exportable blank assessment',()=>{
  const packaged=build(),blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  const loaded=loadEvaluation(blocked,packaged);assert.ok(loaded.warning);assert.equal(loaded.draft.candidate,packaged.commit);
  assert.equal(saveEvaluation(loaded.draft,blocked,packaged).saved,false);
  assert.equal(exportEvaluation(loaded.draft,{},packaged).physicalEvaluation.answered,0);
  const local=storage();local.setItem(evaluationStorageKey(packaged),'x'.repeat(100001));
  assert.equal(loadEvaluation(local,packaged).draft.physicalAttestation,false);assert.ok(loadEvaluation(local,packaged).warning);
});
