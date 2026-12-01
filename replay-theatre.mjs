import {courses,getCourse,compileCourse} from './courses.mjs';
import {normalizeDocument} from './map-schema.mjs';
import {createSimulation,PHYSICS_VERSION} from './simulation.mjs';
import {gameSimulationOptions} from './movement-profile.mjs';
import {createWorldRenderer} from './render-world.mjs';
import {makeRunIdentity,formatTime,formatDuration,formatDelta} from './run-system.mjs';
import {hashData,validateReplay} from './replay.mjs';
import {inspectReplay,compareAnalyses,ReplayTransport} from './replay-analysis.mjs';
import {parseReplayBundle,makeReplayBundle,readTheatreReplay,THEATRE_BUNDLE_LIMIT} from './replay-session.mjs';
import {loadSettings} from './settings.mjs';
import {createReplayChart} from './replay-chart.mjs';
import {createReplayContactPanel} from './replay-contact-panel.mjs';
import {createRecordingLibrary} from './replay-recording-library.mjs';
import {createReplayExamplePanel} from './replay-example-panel.mjs';
import {stageRaceReplay,raceTargetSummary} from './replay-race.mjs';

const $=id=>document.getElementById(id),query=new URLSearchParams(location.search),settings=loadSettings().settings;
let primary=null,reference=null,comparison=null,transport=null,view=null,verificationController=null,loadToken=0,settledLoadToken=0,raceRequest=0;
let cameraMode='orbit',orbit={yaw:0,pitch:.5,distance:500},free={position:[0,0,0],yaw:0,pitch:0},drag=null,last=performance.now(),renderDirty=true,contactOverlay=null;
const keys=new Set(),controls=['camera-mode','jump-start','step-back','play-replay','step-next','playback-rate','loop','scrub','comparison-import','compare-pb','export-bundle','export-csv','export-analysis','race-line'];
const chart=createReplayChart($('speed-timeline'),tick=>{if(transport){transport.pause();transport.seekTick(tick);renderDirty=true;updatePlayback();}});
const contactPanel=createReplayContactPanel({container:$('contact-panel'),onSeek:seek,onPause(){transport?.pause();keys.clear();updatePlayback();},onOverlay(row){contactOverlay=row;renderDirty=true;}});
const recordingLibrary=createRecordingLibrary({select:$('library'),openButton:$('open-local'),refreshButton:$('refresh-library'),removeButton:$('remove-attempt'),exportButton:$('export-attempt'),note:$('library-note'),onOpen:loadRecording,onNotice:notice,onChange:updatePBReference});
const examplePanel=createReplayExamplePanel({container:$('examples'),onOpen:loadRecording,onCancel:()=>cancelLoad('Example verification cancelled'),onStart(){
  suspend();verificationController?.abort();verificationController=null;++loadToken;++raceRequest;contactPanel.cancel();contactPanel.setDisabled(!primary);
  $('verification-progress').hidden=true;controls.forEach(id=>$(id).disabled=!primary);updatePBReference();
  badge(primary?'INPUT REPLAY VERIFIED':'NO RECORDING',primary?'verified':'');document.body.dataset.replayStatus=primary?'ready':'empty';
}});
function notice(text,kind=''){ $('notice').textContent=text;$('notice').className=kind; }
function badge(text,kind=''){ $('verification-badge').textContent=text;$('verification-badge').className='badge '+kind; }
function download(name,text,type='application/json'){
  const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function updatePBReference(){
  const available=primary&&recordingLibrary.personalBest(primary.analysis.identity);
  $('compare-pb').disabled=!available||Boolean(verificationController);
  $('compare-pb').title=available?'Compare this recording with the stored PB of the same identity.':'No compatible local PB recording is available for this course, physics, tick rate and runtime.';
}
function resolveRecording(bundle){
  const replay=validateReplay(bundle.replay),id=replay.identity;let course=bundle.course;
  if(!course&&primary?.analysis.identity.courseHash===id.courseHash)course=primary.course;
  if(!course){try{course=getCourse(id.courseId);}catch{try{const raw=localStorage.getItem('websurf-workshop');if(raw&&raw.length<=750000)course=normalizeDocument(JSON.parse(raw));}catch{}}}
  if(!course)throw Error('The original course is unavailable. Import a Replay + course JSON bundle from the device where this run was recorded.');
  if(hashData(course)!==id.courseHash)throw Error('Course content has changed. Import a bundle containing the exact original course; current geometry cannot verify this recording.');
  if(id.physicsVersion!==PHYSICS_VERSION)throw Error('This recording uses '+id.physicsVersion+'. The current physics is '+PHYSICS_VERSION+'; it has a separate PB and replay identity.');
  const compiled=compileCourse(course),options=gameSimulationOptions(compiled,id.hz,id.movementProfile);
  const expected=makeRunIdentity({course,courseId:course.id||'workshop',physicsVersion:PHYSICS_VERSION,hz:id.hz,settings:{...options,numericRuntime:navigator.userAgent}});
  if(expected.key!==id.key)throw Error('Browser/runtime or simulation settings differ from this recording. Exact replay compatibility is required; the input recording has not been promoted or ranked.');
  return {course,compiled,expected,options};
}
function beginLoad({fromExample=false,reading=false}={}){
  ++raceRequest;
  if(!fromExample)examplePanel.cancel({silent:true});
  contactPanel.setDisabled(true);
  verificationController?.abort();const token=++loadToken,controller=new AbortController();verificationController=controller;
  transport?.pause();keys.clear();drag=null;renderDirty=true;updatePlayback();controls.forEach(id=>$(id).disabled=true);badge(reading?'READING RECORDING':'VERIFYING INPUTS','checking');$('verification-progress').hidden=false;$('progress').value=0;$('progress-label').textContent=reading?'Reading the selected local file…':'Preparing exact input verification…';document.body.dataset.replayStatus=reading?'reading':'validating';
  return {token,controller};
}
const ownsLoad=request=>request.token===loadToken&&request.controller===verificationController;
function settleLoad(request){
  if(!ownsLoad(request))return;
  settledLoadToken=request.token;$('verification-progress').hidden=true;verificationController=null;controls.forEach(id=>$(id).disabled=!primary);contactPanel.setDisabled(!primary);updatePBReference();
}
function rejectLoad(request,error){
  if(!ownsLoad(request))return false;
  if(primary)$('identity').textContent=JSON.stringify(primary.analysis.identity,null,2);
  notice('Import rejected. '+error.message+(primary?' · The previous verified recording remains open.':''),'error');badge(primary?'INPUT REPLAY VERIFIED':'REPLAY REJECTED',primary?'verified':'rejected');document.body.dataset.replayStatus=primary?'ready':'rejected';return false;
}
function cancelLoad(reason='Input verification cancelled'){
  if(!verificationController)return false;
  const request={token:loadToken,controller:verificationController};request.controller.abort();rejectLoad(request,Error(reason));settleLoad(request);return true;
}
async function loadRecording(value,{asReference=false,source='Imported recording',attemptId=null,fromExample=false,request=null}={}){
  request ||= beginLoad({fromExample});
  const {controller}=request;
  if(!ownsLoad(request)||controller.signal.aborted)return false;
  badge('VERIFYING INPUTS','checking');$('progress-label').textContent='Preparing exact input verification…';document.body.dataset.replayStatus='validating';
  try{
    const bundle=parseReplayBundle(value);$('identity').textContent=JSON.stringify(bundle.replay.identity,null,2);
    if(asReference&&!primary)throw Error('Open a primary recording before comparing another.');
    if(asReference&&bundle.replay.identity.key!==primary.analysis.identity.key)throw Error('Comparison needs the same course, physics, tick rate and runtime settings.');
    const resolved=resolveRecording(bundle),labels=Object.fromEntries(resolved.compiled.objects.map(o=>[o.id,o.label||o.id]));
    const checked=await inspectReplay(bundle.replay,()=>createSimulation(resolved.compiled,resolved.options),resolved.expected,{signal:controller.signal,labels,onProgress(progress){if(!ownsLoad(request))return;$('progress').value=progress.fraction;$('progress-label').textContent=Math.round(progress.fraction*100)+'% · '+progress.tick.toLocaleString()+' / '+progress.total.toLocaleString()+' ticks';}});
    if(!ownsLoad(request)||controller.signal.aborted)return false;if(!checked.ok)throw Error(checked.verification.reason+(checked.verification.tick?' at tick '+checked.verification.tick:'.'));
    const item={...resolved,bundle,analysis:checked.analysis,verification:checked.verification,source,attemptId};
    if(asReference){reference=item;comparison=compareAnalyses(primary.analysis,reference.analysis);}
    else{
      primary=item;reference=null;comparison=null;transport=new ReplayTransport(item.analysis);transport.setRate(Number($('playback-rate').value));transport.loop=$('loop').checked;
      contactPanel.setRecording(item);
      orbit={yaw:item.analysis.atTick(0).yaw,pitch:.5,distance:500};cameraMode=$('camera-mode').value;
      try{if(!view){view=createWorldRenderer({container:$('viewport'),pixelRatio:settings.pixelRatio});view.canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();suspend();$('view-error').hidden=false;$('view-error').textContent='The graphics context was lost. Reload to restore 3D playback; analysis data remains available.';});}view.load(item.compiled,item.course);$('view-error').hidden=true;}
      catch(error){$('view-error').hidden=false;$('view-error').textContent='3D playback is unavailable: '+error.message+'. Verified timeline analysis and exports remain available.';view?.dispose();view=null;}
      $('empty-view').hidden=true;$('viewer-hud').hidden=false;$('view-source').hidden=false;selectCamera(cameraMode);
    }
    updateSummary();drawSplits();chart.setAnalyses(primary.analysis,reference?.analysis);updatePlayback();renderDirty=true;
    badge('INPUT REPLAY VERIFIED','verified');notice(asReference?'Reference verified. Compare elapsed speed and common authored gates.':'Every recorded input matched its integrity checks. Playback controls only the spectator cursor.','success');
    document.body.dataset.replayStatus='ready';
    return true;
  }catch(error){return rejectLoad(request,error);}
  finally{settleLoad(request);}
}
function updateSummary(){
  if(!primary)return;const a=primary.analysis;
  $('course-name').textContent=primary.course.name||a.identity.courseId;$('run-name').textContent=primary.bundle.context.label||primary.source;
  const statusNote={assisted:'source marked this attempt assisted',invalid:'source marked this attempt invalid',incomplete:'unfinished attempt'}[primary.bundle.context.status],sourceNote=statusNote?' · '+statusNote:'';
  $('run-context').textContent=(a.assisted||a.falls?'Practice movement · falls or recovery recorded':primary.source==='Local personal best'?'Stored local PB · input playback verified':'Input playback verified · competitive eligibility not inferred')+sourceNote;
  const example=primary.bundle.context.source==='Controller demonstration';
  if(example)$('run-context').textContent='Controller demonstration · assisted learning reference · never submitted as a personal best';
  $('view-source').textContent=example?'CONTROLLER DEMONSTRATION':'VERIFIED INPUT PLAYBACK';
  $('duration').textContent=formatDuration(a.duration);$('peak-speed').textContent=Math.round(a.maxSpeed)+' u/s';$('mean-speed').textContent=Math.round(a.meanSpeed)+' u/s';
  $('air-time').textContent=(100*(a.contactSeconds.AIR||0)/a.duration).toFixed(1)+'%';$('counts').textContent=a.falls+' / '+a.teleports;$('run-hz').textContent=a.hz+' Hz';
  $('time-total').textContent=formatDuration(a.duration);$('scrub').max=a.ticks;
  const target=raceTargetSummary({bundle:{...primary.bundle,course:primary.course},source:primary.source});
  $('race-line-note').textContent=target.description+' · '+a.hz+' Hz. Follow this target in a fresh run; start when you press Play.';
  $('identity').textContent=JSON.stringify(a.identity,null,2);
  $('sample-note').textContent=a.samples.length.toLocaleString()+' derived view samples. Original input verification checks every tick; camera interpolation does not change movement.';
  $('chart-description').textContent='Horizontal speed and exact contact spans. Vertical markers identify gates and portals. Click or drag to seek.'+(a.contactTimelineTruncated?' Extremely frequent contact changes exceeded the displayed contact-strip limit.':'');
  $('reference-legend').hidden=!reference;$('clear-comparison').hidden=!reference;$('comparison-live').hidden=!reference;
  const routeDescription=reference?{
    same:comparison.gateRouteA.length||comparison.routeA.length?'Same observed gate and portal sequence. ':'No authored route gates were observed. ',
    prefix:'Shared observed route prefix; later gates are not recorded in both runs. ',
    different:'Different observed gate or portal sequences; compare common gates with care. ',
  }[comparison.routeRelation]:'';
  $('comparison-status').textContent=reference?routeDescription+(comparison.finishDelta!==null?'Finish Δ '+formatDelta(comparison.finishDelta)+' s.':'One recording ends before the finish.'):'Import a second recording with the same course, physics, tick rate and runtime identity.';
}
function seek(tick){if(!transport)return;transport.pause();transport.seekTick(tick);renderDirty=true;updatePlayback();}
function drawSplits(){
  if(!primary)return;const a=primary.analysis,rows=comparison?.splits||a.splits;$('splits').replaceChildren();
  for(const s of rows){const row=document.createElement('tr'),name=document.createElement('td'),button=document.createElement('button');button.type='button';button.textContent=s.label||s.id;button.onclick=()=>seek(s.tick);name.append(button);row.append(name);
    for(const [i,value] of [formatTime(s.time),formatTime(s.segment),formatDelta(s.delta)].entries()){const cell=document.createElement('td');cell.textContent=value;if(i===2)cell.className='delta'+(s.delta>0?' behind':'');row.append(cell);}$('splits').append(row);}
  if(!rows.length){const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=4;cell.className='empty';cell.textContent='This recording did not cross an authored split.';row.append(cell);$('splits').append(row);}
  $('route').replaceChildren();
  if(a.observedStages.length){
    const label=document.createElement('span');label.className='muted';label.textContent='Observed stages';$('route').append(label);
    for(const [i,stage] of a.observedStages.entries()){if(i){const arrow=document.createElement('i');arrow.textContent='→';$('route').append(arrow);}const chip=document.createElement('span');chip.className='stage-route';chip.textContent=String(stage+1);$('route').append(chip);}
  }
  if(!a.route.length){const note=document.createElement('span');note.className='muted';note.textContent=a.observedStages.length?'No portals crossed.':'No stage-labelled gates or portals recorded.';$('route').append(note);}
  else{const label=document.createElement('span');label.className='muted';label.textContent='Portals';$('route').append(label);}
  for(const [i,id] of a.route.entries()){if(i){const arrow=document.createElement('i');arrow.textContent='→';$('route').append(arrow);}const chip=document.createElement('span');chip.textContent=String(a.events.find(e=>e.id===id)?.label||id);$('route').append(chip);}
  $('losses').replaceChildren();for(const loss of a.losses){const button=document.createElement('button');button.className='loss';button.type='button';button.onclick=()=>seek(Math.max(0,loss.tick-a.hz*.4));
    const when=document.createElement('span');when.textContent=formatDuration(loss.tick/a.hz)+' · '+loss.contact.toLowerCase();const amount=document.createElement('b');amount.textContent='−'+Math.round(loss.loss)+' u/s';button.append(when,amount);$('losses').append(button);}
  if(!a.losses.length){const note=document.createElement('p');note.className='empty';note.textContent='No major single-tick horizontal speed losses were recorded.';$('losses').append(note);}
}
function updatePlayback(){
  if(!transport)return;const state=transport.state(),input=primary.analysis.inputAtTick(transport.tick);
  $('play-replay').textContent=transport.playing?'Pause':'Play';$('playback-label').textContent=transport.playing?'PLAYBACK · '+transport.rate+'×':transport.tick>=primary.analysis.ticks?'END OF RECORDING':'PAUSED';
  $('time-now').textContent=formatTime(transport.tick/primary.analysis.hz);$('tick-label').textContent=Math.round(transport.tick).toLocaleString()+' / '+primary.analysis.ticks.toLocaleString()+' ticks';$('scrub').value=transport.tick;
  $('speed-now').textContent=Math.round(state.speed);$('contact-now').textContent=state.contact+(state.surface!=='surf'?' · '+state.surface.toUpperCase():'');
  for(const [id,value,label] of [['input-forward',input.forward,input.forward>0?'W':input.forward<0?'S':'W / S'],['input-strafe',input.strafe,input.strafe>0?'D':input.strafe<0?'A':'A / D'],['input-jump',input.jump,'JUMP']]){$(id).classList.toggle('active',Boolean(value));$(id).textContent=label;}
  if(comparison){const moment=comparison.atTime(transport.tick/primary.analysis.hz);$('comparison-delta').textContent=formatDelta(moment.splitDelta);$('comparison-delta').style.color=moment.splitDelta>0?'var(--amber)':'var(--mint)';$('comparison-split').textContent=moment.splitLabel||'No common gate reached';}
  chart.draw(transport.tick);
  contactPanel.setCursor(transport.tick);
}
function selectCamera(mode){
  cameraMode=mode;
  if(mode==='free'&&transport){const state=transport.state();free={position:view?.camera.position.toArray()||[...state.position],yaw:state.yaw,pitch:state.pitch};}
  $('camera-help').hidden=!primary||mode==='first'||mode==='overview';
  $('camera-help').textContent=mode==='free'?'Drag to look · WASD move · Q / E rise · Shift faster':mode==='chase'?'Recorded heading · scroll to change distance':'Drag to orbit · scroll to zoom';
  renderDirty=true;
}
function updateFree(seconds){
  if(cameraMode!=='free'||!keys.size)return false;
  const amount=Math.min(.1,seconds)*700*(keys.has('ShiftLeft')||keys.has('ShiftRight')?3:1),forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),side=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),vertical=Number(keys.has('KeyE'))-Number(keys.has('KeyQ'));
  free.position[0]+=(-Math.sin(free.yaw)*forward+Math.cos(free.yaw)*side)*amount;
  free.position[2]+=(-Math.cos(free.yaw)*forward-Math.sin(free.yaw)*side)*amount;
  free.position[1]+=vertical*amount;return Boolean(forward||side||vertical);
}
function frame(now){
  requestAnimationFrame(frame);const elapsed=Math.max(0,(now-last)/1000);last=now;if(!transport)return;
  const moving=transport.playing;transport.advance(elapsed);const flying=updateFree(elapsed);
  if(moving||flying||renderDirty){const state=transport.state(),other=reference&&transport.tick/primary.analysis.hz<=reference.analysis.duration?reference.analysis.atTime(transport.tick/primary.analysis.hz):null;
    if(view){let spectator;
      if(cameraMode==='chase')spectator={mode:'chase',distance:Math.min(orbit.distance,800),pitch:.28};
      if(cameraMode==='orbit')spectator={mode:'orbit',...orbit};
      if(cameraMode==='free')spectator={mode:'free',...free};
      view.render(state,{fov:settings.fov,effects:0,reducedMotion:true,overview:cameraMode==='overview',spectator,showPlayer:cameraMode!=='first',ghost:other,routes:false,inspection:contactOverlay});
    }
    updatePlayback();renderDirty=false;
  }
}
async function importFile(input,asReference=false){
  const file=input.files?.[0];if(!file)return;
  // Claim the request before file I/O. A slower earlier read must never replace
  // the newer selection or restore its old rejection notice.
  input.value='';const request=beginLoad({reading:true});
  try{
    if(file.size>THEATRE_BUNDLE_LIMIT)throw Error('Replay file exceeds the portable size limit.');
    const value=await file.text();if(!ownsLoad(request)||request.controller.signal.aborted)return;
    await loadRecording(value,{asReference,source:'Imported recording',request});
  }catch(error){rejectLoad(request,error);settleLoad(request);}
}
async function raceThisLine(){
  if(!primary||verificationController)return;
  const item=primary,current=++raceRequest;suspend();$('race-line').disabled=true;
  try{
    const data={bundle:makeReplayBundle({replay:item.bundle.replay,course:item.course,context:item.bundle.context}),source:item.source};
    let result=stageRaceReplay(data);
    if(!result.ok&&item.attemptId){
      const library=await recordingLibrary.ready,entry=await library.get(item.attemptId);
      if(current!==raceRequest||primary!==item)return;
      result=stageRaceReplay(data,{storage:null,fallbackAttempt:entry&&{...entry,durable:library.status.mode==='indexeddb'}});
    }
    if(current!==raceRequest||primary!==item)return;
    if(!result.ok){notice(result.reason,'error');return;}
    location.href=result.href;
  }catch(error){if(current===raceRequest)notice('Target handoff unavailable. '+error.message,'error');}
  finally{if(current===raceRequest)$('race-line').disabled=!primary||Boolean(verificationController);}
}
$('race-line').onclick=raceThisLine;
$('compare-pb').onclick=()=>{if(!primary)return;const record=recordingLibrary.personalBest(primary.analysis.identity);if(record?.replay)loadRecording(record.replay,{asReference:true,source:'Local PB reference'});};
$('replay-import').onchange=event=>importFile(event.target);
$('comparison-import').onchange=event=>importFile(event.target,true);
$('cancel-verify').onclick=()=>{cancelLoad();examplePanel.cancel();};
$('clear-comparison').onclick=()=>{reference=null;comparison=null;updateSummary();drawSplits();chart.setAnalyses(primary.analysis);renderDirty=true;};
$('play-replay').onclick=()=>{if(!transport)return;transport.playing?transport.pause():transport.play();renderDirty=true;updatePlayback();};
$('jump-start').onclick=()=>seek(0);$('step-back').onclick=()=>{transport?.step(-1);renderDirty=true;updatePlayback();};$('step-next').onclick=()=>{transport?.step(1);renderDirty=true;updatePlayback();};
$('scrub').oninput=event=>seek(Number(event.target.value));
$('playback-rate').onchange=event=>{transport?.setRate(Number(event.target.value));updatePlayback();};
$('loop').onchange=event=>{if(transport)transport.loop=event.target.checked;};
$('camera-mode').onchange=event=>selectCamera(event.target.value);
$('export-bundle').onclick=()=>{if(primary)download('websurf-'+primary.analysis.identity.courseId+'-replay-bundle.json',JSON.stringify(makeReplayBundle({replay:primary.bundle.replay,course:primary.course,context:primary.bundle.context}),null,2));};
$('export-csv').onclick=()=>{if(primary)download('websurf-'+primary.analysis.identity.courseId+'-analysis.csv',primary.analysis.toCSV(),'text/csv');};
$('export-analysis').onclick=()=>{if(primary)download('websurf-'+primary.analysis.identity.courseId+'-analysis.json',JSON.stringify({format:'websurf-replay-analysis',version:1,verification:primary.verification,primary:primary.analysis.summary(),reference:reference?.analysis.summary()||null,comparison:comparison?{sameRoute:comparison.sameRoute,routeRelation:comparison.routeRelation,samePortalRoute:comparison.samePortalRoute,sameGateRoute:comparison.sameGateRoute,gateRouteA:comparison.gateRouteA,gateRouteB:comparison.gateRouteB,finishDelta:comparison.finishDelta,splits:comparison.splits}:null,notice:'Derived spectator analysis. No personal best is created or changed.'},null,2));};
$('viewport').addEventListener('pointerdown',event=>{
  if(verificationController||!primary||!['free','orbit'].includes(cameraMode)||event.button!==0||event.target instanceof Element&&event.target.closest('button,input,select,textarea,a'))return;
  $('viewport').focus({preventScroll:true});$('viewport').setPointerCapture(event.pointerId);drag={id:event.pointerId,x:event.clientX,y:event.clientY};
});
$('viewport').addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;drag.x=event.clientX;drag.y=event.clientY;
  if(cameraMode==='orbit'){orbit.yaw-=dx*.006;orbit.pitch=Math.max(-.9,Math.min(1.45,orbit.pitch+dy*.006));}
  else{free.yaw-=dx*.003;free.pitch=Math.max(-1.5,Math.min(1.5,free.pitch-dy*.003));}renderDirty=true;
});
const releasePointer=()=>{drag=null;};$('viewport').addEventListener('pointerup',releasePointer);$('viewport').addEventListener('pointercancel',releasePointer);$('viewport').addEventListener('lostpointercapture',releasePointer);
$('viewport').addEventListener('wheel',event=>{if(!verificationController&&primary&&['chase','orbit'].includes(cameraMode)){event.preventDefault();orbit.distance=Math.max(35,Math.min(12000,orbit.distance*Math.exp(event.deltaY*.001)));renderDirty=true;}},{passive:false});
document.addEventListener('keydown',event=>{
  if(event.code==='Escape'){cancelLoad();examplePanel.cancel();contactPanel.cancel();transport?.pause();keys.clear();drag=null;renderDirty=true;return;}
  if(verificationController)return;
  if(!transport||event.ctrlKey||event.metaKey||event.altKey||event.target instanceof HTMLElement&&event.target.matches('input,select,button,textarea,a,summary'))return;
  if(cameraMode==='free'&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight'].includes(event.code)){event.preventDefault();keys.add(event.code);return;}
  if(event.code==='Space'){event.preventDefault();transport.playing?transport.pause():transport.play();}
  else if(['ArrowLeft','ArrowRight'].includes(event.code)){event.preventDefault();event.shiftKey?seek(transport.tick+(event.code==='ArrowLeft'?-1:1)*primary.analysis.hz):transport.step(event.code==='ArrowLeft'?-1:1);}
  else if(event.code==='Home'){event.preventDefault();seek(0);}
  else if(event.code==='End'){event.preventDefault();seek(primary.analysis.ticks);}
  else return;renderDirty=true;updatePlayback();
});
document.addEventListener('keyup',event=>keys.delete(event.code));
function suspend(){transport?.pause();keys.clear();drag=null;renderDirty=true;updatePlayback();}
window.addEventListener('blur',suspend);document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();});
const observer=new ResizeObserver(()=>{view?.resize();chart.resize();renderDirty=true;});observer.observe($('viewport'));observer.observe($('speed-timeline'));
window.addEventListener('pagehide',event=>{++raceRequest;suspend();cancelLoad('Page left before input verification completed');examplePanel.cancel({silent:true});contactPanel.cancel();recordingLibrary.suspend();if(!event.persisted){observer.disconnect();recordingLibrary.dispose();contactPanel.dispose();examplePanel.dispose();view?.dispose();chart.dispose();}});
window.addEventListener('pageshow',event=>{last=performance.now();renderDirty=true;if(event.persisted)recordingLibrary.resume().catch(error=>notice(error.message,'error'));});
recordingLibrary.refresh();chart.resize();document.body.dataset.replayStatus='empty';requestAnimationFrame(frame);
if(query.has('session')){const staged=readTheatreReplay();if(staged.ok)loadRecording(staged.bundle,{source:'Recording from game'});else notice(staged.reason,'error');}
else if(query.has('attempt'))recordingLibrary.openAttempt(query.get('attempt'));
else if(query.has('pb'))recordingLibrary.openPersonalBest(query.get('pb'));
else if(query.has('example'))examplePanel.openExample({courseId:query.get('example'),routeIndex:query.has('route')?Number(query.get('route')):0,hz:query.has('hz')?Number(query.get('hz')):66});
if(query.has('test'))window.websurfTheatreTest={snapshot:()=>({status:document.body.dataset.replayStatus,loadGeneration:loadToken,settledLoadGeneration:settledLoadToken,verified:primary?.verification.ok||false,identity:primary?.analysis.identity||null,tick:transport?.tick||0,playing:transport?.playing||false,cameraMode,reference:Boolean(reference),state:transport?.state()||null,renderer:view?.stats()||null,summary:primary?.analysis.summary()||null,contactInspection:contactPanel.snapshot(),library:recordingLibrary.snapshot(),attemptId:primary?.attemptId||null,example:examplePanel.snapshot()})};
