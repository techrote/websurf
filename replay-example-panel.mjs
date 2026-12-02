import {demonstrationCatalog,buildCourseDemonstration} from './course-demonstration.mjs';

/** Explicit local learning action. This component has no storage or game-input API. */
export function createReplayExamplePanel({container,onOpen,onStart=()=>{},onCancel=()=>{}}){
  const find=id=>container.querySelector('#'+id),catalog=demonstrationCatalog();
  const course=find('example-course'),route=find('example-route'),hz=find('example-hz'),create=find('create-example'),cancelButton=find('cancel-example'),ride=find('ride-example');
  const progressRow=find('example-progress-row'),progress=find('example-progress'),progressLabel=find('example-progress-label'),status=find('example-status');
  let controller=null,token=0,disposed=false,phase='idle';
  function message(text,kind=''){status.textContent=text;status.className='fine '+kind;}
  function busy(value){for(const element of [course,route,hz,create])element.disabled=value;cancelButton.hidden=!value;progressRow.hidden=!value;}
  function routes(){
    const item=catalog.find(item=>item.id===course.value);route.replaceChildren();
    for(const [index,itemRoute] of (item?.routes||[]).entries())route.append(new Option(itemRoute.name,String(index)));
    ride.hidden=true;
  }
  function cancel({silent=false}={}){
    if(!controller)return;
    const opening=phase==='opening';++token;controller.abort();controller=null;phase='cancelled';busy(false);
    if(opening)onCancel();
    if(!silent)message('Example creation cancelled. Any previously loaded recording remains available.');
  }
  async function build(){
    cancel({silent:true});const current=++token,abort=new AbortController();controller=abort;phase='building';busy(true);ride.hidden=true;
    progress.value=0;progressLabel.textContent='Preparing the authored route…';message('Creating an assisted controller demonstration in this browser.');
    const selected={courseId:course.value,routeIndex:Number(route.value),hz:Number(hz.value)};
    try{
      onStart();
      const result=await buildCourseDemonstration(selected.courseId,{...selected,signal:abort.signal,onProgress(value){
        if(disposed||current!==token)return;phase=value.phase;progress.value=value.fraction;
        progressLabel.textContent=value.phase==='recording'?'Building line · '+value.seconds.toFixed(2)+' seconds simulated':'Verifying inputs · '+Math.round(value.fraction*100)+'%';
      }});
      if(disposed||current!==token||abort.signal.aborted)return false;
      if(!result.ok){phase=result.cancelled?'cancelled':'error';message(result.reason,result.cancelled?'':'error');return false;}
      phase='opening';progress.value=1;progressLabel.textContent='Preparing the verified timeline…';
      const opened=await onOpen(result.bundle,{source:'Controller demonstration',fromExample:true});
      if(disposed||current!==token||abort.signal.aborted)return false;
      if(opened===false){phase='error';message('The example was recorded, but its theatre import was rejected. See the import notice.','error');return false;}
      phase='ready';ride.href='index.html?course='+encodeURIComponent(selected.courseId)+'&hz='+selected.hz;ride.hidden=false;
      message('Verified example ready · '+result.route.name+' · assisted controller reference. Press Play to watch; your personal bests are unchanged.','success');return true;
    }catch(error){if(!disposed&&current===token&&!abort.signal.aborted){phase='error';message('Example unavailable. '+error.message,'error');}return false;}
    finally{if(current===token){controller=null;busy(false);}}
  }
  for(const item of catalog)course.append(new Option(item.name+(item.mode==='lab'?' · LAB':''),item.id));
  course.onchange=routes;routes();create.onclick=build;cancelButton.onclick=()=>cancel();
  return {
    build,cancel,
    async openExample({courseId,hz:rate=66,routeIndex=0}={}){
      container.open=true;const item=catalog.find(item=>item.id===courseId);
      if(!item||![66,100].includes(rate)||!Number.isInteger(routeIndex)||!item.routes[routeIndex]){phase='error';message('This link does not select an available course, route and tick rate. Choose an example below.','error');return false;}
      cancel({silent:true});course.value=courseId;routes();route.value=String(routeIndex);hz.value=String(rate);return build();
    },
    dispose(){disposed=true;cancel({silent:true});},
    snapshot(){return {phase,busy:Boolean(controller),courseId:course.value,routeIndex:Number(route.value),hz:Number(hz.value)};},
  };
}
