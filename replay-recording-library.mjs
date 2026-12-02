import {RunStore,formatDuration} from './run-system.mjs';
import {courses} from './courses.mjs';
import {openAttemptLibrary} from './attempt-library.mjs';
import {makeReplayBundle} from './replay-session.mjs';

/** Local recording picker. PB access is read-only; attempts have their own DB. */
export function createRecordingLibrary({select,openButton,refreshButton,removeButton,exportButton,note,onOpen,onNotice=()=>{},onChange=()=>{}}){
  let bests=new RunStore(),attempts=null,summaries=[],bestCount=0,refreshToken=0,openToken=0,suspended=false,disposed=false,initialized=false;
  const ready=openAttemptLibrary().then(store=>{attempts=store;if(suspended||disposed)store.close();return store;});
  const attemptID=value=>value?.startsWith('attempt:')?value.slice(8):null;
  const timestamp=value=>new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  function selection(){
    const id=attemptID(select.value),entry=id?summaries.find(row=>row.id===id):null;
    removeButton.hidden=!entry;exportButton.hidden=!entry;exportButton.disabled=!entry?.recordingAvailable;
    openButton.disabled=entry?!entry.playbackAvailable:!select.value;
    note.textContent=entry&&!entry.recordingAvailable?'This attempt has a summary only; its recording is outside the local storage budget.':entry&&!entry.playbackAvailable?'This recording is incomplete. Export it for inspection; it cannot be verified for playback.':'Recent attempts are local. Personal bests remain a separate comparison record.';
  }
  function populate(previous){
    select.replaceChildren(new Option('Choose a local recording…',''));
    const bestRows=bests.list().sort((a,b)=>String(b.achievedAt||'').localeCompare(String(a.achievedAt||'')));
    bestCount=bestRows.length;
    if(summaries.length){const group=document.createElement('optgroup');group.label='Recent attempts';
      for(const row of summaries){const label=row.courseName+' · '+row.status+' · '+formatDuration(row.time)+' · '+timestamp(row.savedAt)+(row.recordingAvailable?'':' · summary only');group.append(new Option(label,'attempt:'+row.id));}select.append(group);}
    if(bestRows.length){const group=document.createElement('optgroup');group.label='Personal bests';
      for(const record of bestRows){const name=courses.find(course=>course.id===record.identity.courseId)?.name||record.identity.courseId,label=name+' · '+record.identity.hz+' Hz · '+formatDuration(record.time)+(!record.replay?' · no saved replay':'');const option=new Option(label,record.identity.key);option.disabled=!record.replay;group.append(option);}select.append(group);}
    if(!summaries.length&&!bestRows.length)select.options[0].textContent='No local recordings yet';
    if([...select.options].some(option=>option.value===previous&&!option.disabled))select.value=previous;
    selection();if(initialized)onChange({attempts:summaries.length,personalBests:bestRows.length});
  }
  async function refresh(){
    const token=++refreshToken;bests=new RunStore();
    try{const store=await ready,rows=await store.list();if(disposed||token!==refreshToken)return;summaries=rows;populate(select.value);
      if(store.status.warning||bests.warning)onNotice([store.status.warning,bests.warning].filter(Boolean).join(' '));
    }catch(error){if(!disposed&&token===refreshToken){populate(select.value);onNotice('Attempt recordings could not be read: '+error.message,'error');}}
  }
  async function openAttempt(id){
    const token=++openToken;
    try{const entry=await (await ready).get(id);if(disposed||token!==openToken)return;
      if(!entry?.bundle)throw Error('This saved attempt has no recording. Choose another attempt or import an exported bundle.');
      if(!entry.playbackAvailable)throw Error('This recording is incomplete and cannot be verified. Its bundle remains available for export.');
      select.value='attempt:'+id;selection();await onOpen(entry.bundle,{source:'Local attempt',attemptId:id});
    }catch(error){if(!disposed&&token===openToken)onNotice(error.message,'error');}
  }
  async function openPersonalBest(key){
    const token=++openToken;bests=new RunStore();const record=bests.get(key);
    if(!record?.replay){onNotice('This local PB recording is unavailable. Choose another entry or import an exported replay.','error');return;}
    try{
      const store=await ready,recent=await store.list(),match=recent.find(entry=>entry.identity.key===record.identity.key&&entry.recordingAvailable);
      const entry=match?await store.get(match.id):null;if(disposed||token!==openToken)return;
      const value=entry?.bundle?.course?makeReplayBundle({replay:record.replay,course:entry.bundle.course,context:{label:entry.courseName+' / personal best'}}):record.replay;
      select.value=key;selection();await onOpen(value,{source:'Local personal best'});
    }catch(error){if(!disposed&&token===openToken)onNotice(error.message,'error');}
  }
  async function removeSelected(){
    const id=attemptID(select.value);if(!id)return;
    const result=await (await ready).remove(id);await refresh();onNotice(result.warning||'Saved attempt removed. Personal bests are unchanged.',result.ok?'':'error');
  }
  async function exportSelected(){
    const id=attemptID(select.value);if(!id)return;
    const entry=await (await ready).get(id);if(!entry?.bundle){onNotice('This attempt has a summary only.','error');return;}
    const url=URL.createObjectURL(new Blob([JSON.stringify(entry.bundle,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='websurf-'+entry.identity.courseId+'-'+entry.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  select.onchange=selection;openButton.onclick=()=>attemptID(select.value)?openAttempt(attemptID(select.value)):openPersonalBest(select.value);
  refreshButton.onclick=refresh;removeButton.onclick=()=>removeSelected().catch(error=>onNotice(error.message,'error'));exportButton.onclick=()=>exportSelected().catch(error=>onNotice(error.message,'error'));
  const api={ready,refresh,openAttempt,openPersonalBest,
    personalBest(identity){bests=new RunStore();const record=bests.get(identity);return record?.replay?record:null;},
    suspend(){suspended=true;attempts?.close();},
    async resume(){suspended=false;await (await ready).reopen();if(!disposed)await refresh();},
    dispose(){disposed=true;suspended=true;++refreshToken;++openToken;attempts?.close();},
    snapshot(){return {attempts:summaries.length,personalBests:bestCount,status:attempts?.status||{mode:'opening'},selected:select.value};},
  };
  populate('');initialized=true;return api;
}
