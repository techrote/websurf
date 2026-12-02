import {performance} from 'node:perf_hooks';
import {writeFile,mkdir} from 'node:fs/promises';
import {createFrameHistory} from '../renderer-policy.mjs';
import {rendererEvidenceSource} from './renderer-evidence.mjs';
const history=createFrameHistory(600);for(let i=0;i<600;i++)history.record(4+Math.abs(Math.sin(i*17.3))*17+(i%71===0?60:0));
for(let i=0;i<100;i++)history.snapshot();
function run(cached){const times=[];let checksum=0;for(let sample=0;sample<7;sample++){const start=performance.now();for(let i=0;i<1000;i++)checksum+=history.snapshot({minimumIntervalMs:cached?250:0}).p95;times.push((performance.now()-start)/1000);}return{microsecondsPerCall:times.map(ms=>ms*1000),checksum};}
const uncached=run(false),cached=run(true);await mkdir('docs/evidence/xenoscape',{recursive:true});
const evidence={source:await rendererEvidenceSource('tools/renderer-observer-benchmark.mjs'),scope:'Host CPU microbenchmark, seven batches of 1000 reads of one 600-sample history. No GPU or full-game performance inference.',uncached,cached,refreshMs:250};
await writeFile('docs/evidence/xenoscape/renderer-observer-cost.json',JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({uncached,cached},null,2));
