import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const [kind,root,baseline,candidate]=process.argv.slice(2);
assert.ok(['performance','visual'].includes(kind));
assert.match(baseline,/^[a-f0-9]{40}$/);assert.match(candidate,/^[a-f0-9]{40}$/);
const read=async lane=>JSON.parse(await readFile(path.join(root,lane,'qualification.json'),'utf8'));
const before=await read('before'),after=await read('after');
assert.equal(before.sourceBefore.commit,baseline);assert.equal(after.sourceBefore.commit,candidate);
assert.equal(before.sourceAfter.commit,baseline);assert.equal(after.sourceAfter.commit,candidate);
assert.deepEqual(before.viewport,after.viewport);assert.equal(before.browser,after.browser);
assert.deepEqual(before.launchArgs||before.args,after.launchArgs||after.args);
const byId=rows=>new Map(rows.map(row=>[row.id||row.spec.id,row]));
const left=byId(before.cases),right=byId(after.cases);
const ids=[...new Set([...left.keys(),...right.keys()])];
assert.ok(ids.length>0);
const report={kind,baseline,candidate,browser:after.browser,viewport:after.viewport,
  scope:'Paired hosted Chromium/SwiftShader evidence. Not physical TITAN RTX performance, Firefox graphics acceptance or owner visual approval.',beforeStatus:before.status,afterStatus:after.status,rows:[]};
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>0?b/a:null;
const distributions=(a,b)=>Object.fromEntries(['p50','p95','p99'].map(p=>[p,{before:a?.[p]??null,after:b?.[p]??null,ratio:ratio(a?.[p],b?.[p])}]));
const escape=s=>String(s).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
if(kind==='performance'){
  assert.equal(before.fixedClock,true);assert.equal(after.fixedClock,true);
  assert.equal(before.browserHarnessSha256,after.browserHarnessSha256);
  assert.equal(before.frames,after.frames);assert.equal(before.warmup,after.warmup);
  for(const id of ids){
    const a=left.get(id),b=right.get(id);
    const comparable=Boolean(a&&b&&before.status==='MEASURED'&&after.status==='MEASURED'&&a.status==='MEASURED'&&b.status==='MEASURED'&&
      JSON.stringify(a.spec)===JSON.stringify(b.spec)&&JSON.stringify(a.initial.profile)===JSON.stringify(b.initial.profile)&&
      JSON.stringify(a.initial.trace)===JSON.stringify(b.initial.trace)&&a.simulationUnchanged&&b.simulationUnchanged&&
      a.measurement.clock==='accepted-frame-60Hz'&&b.measurement.clock==='accepted-frame-60Hz'&&a.measurement.accepted===b.measurement.accepted);
    const row={id,status:comparable?'MEASURED':'INCOMPARABLE',beforeStatus:a?.status,afterStatus:b?.status};
    if(comparable){
      const fields=['callbackMs','submissionIntervalMs','cpuSubmissionMs','observerMs','gpuSceneMs','gpuEnvironmentAndPresentationMs','gpuSubmittedSpanMs','gpuPassSumMs'];
      row.distributions=Object.fromEntries(fields.map(k=>[k,distributions(a.summary[k],b.summary[k])]));
      const passNames=new Set([...Object.keys(a.summary.gpuPasses),...Object.keys(b.summary.gpuPasses)]);
      row.passes=Object.fromEntries([...passNames].map(name=>[name,distributions(a.summary.gpuPasses[name],b.summary.gpuPasses[name])]));
      row.backlog={before:a.summary.skippedForBacklog,after:b.summary.skippedForBacklog};
      row.resources={before:a.measurement.resources,after:b.measurement.resources};
    }
    report.rows.push(row);
  }
}else{
  assert.equal(before.requestedBackend,after.requestedBackend);
  assert.equal(before.actualBackend,after.actualBackend);
  assert.equal(before.caseManifestSHA256,after.caseManifestSHA256);
  assert.equal(before.harnessSHA256,after.harnessSHA256);
  for(const id of ids){
    const a=left.get(id),b=right.get(id);
    const matched=Boolean(a&&b&&before.status==='PASS'&&after.status==='PASS'&&a.activeBackend===b.activeBackend&&a.course===b.course&&a.preset===b.preset&&a.quality===b.quality&&a.tick===b.tick&&JSON.stringify(a.camera)===JSON.stringify(b.camera));
    for(const [lane,row] of [['before',a],['after',b]])if(row){
      assert.match(row.image,/^[a-z0-9-]+\.png$/);
      assert.equal(createHash('sha256').update(await readFile(path.join(root,lane,row.image))).digest('hex'),row.imageSHA256);
    }
    report.rows.push({id,status:matched?'MATCHED':'INCOMPARABLE',course:a?.course||b?.course,tick:a?.tick,camera:a?.camera,beforeImage:a?.image,afterImage:b?.image});
  }
  const sections=report.rows.map(row=>'<section><h2>'+escape(row.id)+' · '+escape(row.status)+'</h2><div>'+[['before',row.beforeImage],['after',row.afterImage]].map(([lane,image])=>'<figure><figcaption>'+lane+'</figcaption>'+(image?'<img src="'+lane+'/'+escape(image)+'" alt="'+escape(row.id)+' '+lane+'">':'Missing capture')+'</figure>').join('')+'</div></section>').join('');
  await writeFile(path.join(root,'comparison.html'),'<!doctype html><meta charset="utf-8"><title>Xenoscape paired graphical evidence</title><style>body{background:#111b25;color:#dbe7ed;font:16px system-ui;margin:32px}section{border-top:1px solid #546574;margin:28px 0}section div{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;height:auto}figcaption{padding:6px}code{overflow-wrap:anywhere}</style><h1>WebSurf — matched before and after</h1><p>'+escape(report.scope)+'</p><p>Before <code>'+baseline+'</code><br>After <code>'+candidate+'</code></p>'+sections);
}
report.status=report.rows.every(row=>['MATCHED','MEASURED'].includes(row.status))?'COMPLETE':'INCOMPLETE';
await writeFile(path.join(root,'comparison.json'),JSON.stringify(report,null,2)+'\n');
console.log(kind,report.status,report.rows.map(row=>row.id+':'+row.status).join(', '));
if(report.status!=='COMPLETE')process.exitCode=1;
