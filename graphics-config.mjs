/** Pure presentation helpers: no simulation dependencies. */
export function effectivePixelRatio(dpr, cap, scale=1) {
  const bound=(value,low,high,fallback)=>Number.isFinite(value)?Math.max(low,Math.min(high,value)):fallback;
  return Math.min(2, Math.max(.375, Math.min(bound(dpr,.375,8,1),bound(cap,.75,2,1.5))*bound(scale,.5,1.5,1)));
}

export function summariseSamples(samples) {
  const sorted=samples.filter(n=>Number.isFinite(n)&&n>=0).sort((a,b)=>a-b);
  if(!sorted.length)return {count:0,p50:null,p95:null};
  const at=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
  return {count:sorted.length,p50:at(.5),p95:at(.95)};
}
