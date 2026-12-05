/** Per-specimen comparison: preserve completed pairs even when an unrelated
 * specimen timed out, without weakening the campaign-level completion gate. */
export function assessPerformancePair(before,after,id,a,b){
 const fail=reason=>({comparable:false,reason});
 for(const [label,report,row] of [['before',before,a],['after',after,b]]){
  if(!['MEASURED','INCOMPLETE','MEASURED_WITH_ERRORS'].includes(report.status))return fail(label+' campaign did not reach a recorded terminal measurement state');
  if(report.sourceChanged!==false||!report.sourceBefore?.runtimeDigest||report.sourceBefore.runtimeDigest!==report.sourceAfter?.runtimeDigest)return fail(label+' runtime source changed');
  if(report.externalRequests?.length)return fail(label+' attempted external network requests');
  if(report.errors?.some(error=>!error.case||error.case===id))return fail(label+' case emitted a browser error');
  if(!row||row.status!=='MEASURED')return fail(label+' '+(row?.status||'missing')+(row?.reason?': '+row.reason:''));
  if(!row.simulationUnchanged||!row.summary||!row.initial)return fail(label+' missing simulation or measurement evidence');
  if((row.initial.stats?.activeBackend||'webgl')!==row.spec.backend)return fail(label+' actual renderer differs');
  if(row.measurement?.clock!=='accepted-frame-60Hz'||row.measurement.stopReason!=='complete'||row.measurement.accepted!==report.frames)return fail(label+' incomplete or unmatched sample sequence');
  if(report.warmup&&(row.warmup?.stopReason!=='complete'||row.warmup.accepted!==report.warmup))return fail(label+' incomplete warmup');
 }
 if(before.fixedClock!==true||after.fixedClock!==true||before.browserHarnessSha256!==after.browserHarnessSha256||before.frames!==after.frames||before.warmup!==after.warmup||before.maxMs!==after.maxMs)return fail('measurement contract differs');
 for(const [name,x,y] of [['specimen',a.spec,b.spec],['profile',a.initial.profile,b.initial.profile],['trace',a.initial.trace,b.initial.trace]])if(JSON.stringify(x)!==JSON.stringify(y))return fail(name+' differs');
 return {comparable:true,reason:null};
}
