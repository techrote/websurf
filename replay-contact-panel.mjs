import {createSimulation} from './simulation.mjs';
import {inspectReplayContacts,contactComponents,contactInspectionCSV} from './replay-contact-inspector.mjs';

const number=value=>Number.isFinite(value)?(Math.abs(value)<.005?0:value).toFixed(2):'—';
const vector=value=>Array.isArray(value)?value.map(number).join(' / '):'—';
const text=(tag,value,className='')=>{const element=document.createElement(tag);element.textContent=value;if(className)element.className=className;return element;};

/** Explicit, cancellable replay inspection. This component has no PB-store API. */
export function createReplayContactPanel({container,onSeek=()=>{},onPause=()=>{},onOverlay=()=>{}}){
  container.innerHTML=`<details class="contact-inspector"><summary><span>Contact inspector</span><small>Exact collision details around the playhead</small></summary>
    <div class="contact-inspector-body"><p class="fine">Re-run the original inputs to inspect a short window of exact contacts. Spectator camera samples remain separate from these solver observations.</p>
    <div class="contact-actions"><button type="button" data-ui="inspect" disabled>Inspect playhead</button><label>Window<select data-ui="radius"><option value="8">±8 ticks</option><option value="16" selected>±16 ticks</option><option value="32">±32 ticks</option></select></label><label class="contact-overlay-option"><input type="checkbox" data-ui="overlay" disabled> Show paths &amp; normals</label><button type="button" data-ui="cancel" hidden>Cancel</button><button type="button" class="quiet" data-ui="csv" disabled>Contact CSV</button><button type="button" class="quiet" data-ui="export" disabled>Contact JSON</button></div>
    <p class="contact-status" data-ui="status" role="status" aria-live="polite">Load a verified recording to inspect its contacts.</p><progress data-ui="progress" max="1" value="0" hidden></progress>
    <div data-ui="window" hidden><div class="contact-window-heading"><strong data-ui="window-title"></strong><span data-ui="window-count"></span></div><div class="contact-ticks" data-ui="ticks" aria-label="Inspected ticks"></div>
    <p class="contact-truncation" data-ui="truncation" hidden>Some observations exceeded the bounded inspector limits. The exported omitted counters identify the missing data.</p>
    <div class="contact-row-heading"><h3 data-ui="row-title"></h3><span data-ui="row-state"></span></div><div class="contact-cards" data-ui="contacts"></div><div class="contact-events" data-ui="events"></div>
    <div class="contact-overlay-legend" data-ui="legend" hidden><span class="normal">Surface normal</span><span class="incoming">Incoming</span><span class="outgoing">Outgoing</span><span class="body">Surface motion</span><span class="path">Swept path</span></div>
    <p class="fine contact-detail-note">Velocity vectors use world X / Y / Z in u/s. Relative speeds subtract the contacted surface's motion. Contact velocities are measured inside collision solving; later forces or triggers can change the final tick velocity. Anchors are swept player reference positions. The overlay shows at most 12 contacts and 32 path segments per tick, with capped arrows; the exports retain the inspector's bounded window data.</p></div></div></details>`;
  const $=name=>container.querySelector('[data-ui="'+name+'"]'),details=container.querySelector('details');
  let recording=null,inspection=null,controller=null,token=0,cursor=0,status='empty',disabled=false,selectedTick=null,disposed=false;
  const updateButtons=()=>{$('inspect').disabled=disabled||!recording||Boolean(controller);$('radius').disabled=disabled||Boolean(controller);$('overlay').disabled=disabled||!inspection;$('export').disabled=disabled||!inspection;$('csv').disabled=disabled||!inspection;$('cancel').hidden=!controller;};
  const message=(value,kind='')=>{$('status').textContent=value;$('status').className='contact-status '+kind;};
  const clearOverlay=()=>onOverlay(null);
  function selectedRow(){return inspection?.rows.find(row=>row.replayTick===Math.round(cursor))||null;}
  function overlay(){const row=selectedRow();onOverlay(!disabled&&details.open&&$('overlay').checked?row:null);$('legend').hidden=!$('overlay').checked;}
  function renderRow(){
    const row=selectedRow();selectedTick=row?.replayTick??null;
    for(const button of $('ticks').children)button.classList.toggle('selected',Number(button.dataset.tick)===selectedTick);
    $('contacts').replaceChildren();$('events').replaceChildren();
    if(!row){$('row-title').textContent='Playhead outside this window';$('row-state').textContent='Inspect again at the new position.';overlay();return;}
    $('row-title').textContent='Exact tick '+row.replayTick.toLocaleString();$('row-state').textContent=(row.replayTick/recording.expected.hz).toFixed(3)+' s · '+row.state.contact+' · '+row.state.surface;
    for(const contact of row.contacts){
      const card=text('article','', 'contact-card'),heading=text('div','', 'contact-card-title');
      const object=recording.compiled.objects.find(object=>object.id===contact.id);
      heading.append(text('strong',object?.label||contact.id||contact.kind),text('span',(contact.surface||'surf')+' · '+contact.response));card.append(heading);
      const components=contactComponents(contact);
      card.append(text('p',number(components.horizontalIn)+' → '+number(components.horizontalOut)+' u/s horizontal','contact-speed-change'));
      const list=document.createElement('dl');
      for(const [label,value] of [['Relative normal speed',number(components.relativeNormalIn)+' → '+number(components.relativeNormalOut)],['Relative tangent speed',number(components.relativeTangentIn)+' → '+number(components.relativeTangentOut)],['Surface normal',vector(contact.normal)],['Incoming velocity',vector(contact.incoming)],['Outgoing velocity',vector(contact.outgoing)],['Surface velocity',vector(contact.bodyVelocity)]]){const pair=document.createElement('div');pair.append(text('dt',label),text('dd',value));list.append(pair);}
      card.append(list);$('contacts').append(card);
    }
    if(!row.contacts.length)$('contacts').append(text('p','No physical collision occurred at this tick.','empty'));
    const events=row.state.events||[];
    if(events.length)$('events').append(text('strong','Tick events'),text('span',events.map(event=>event.type+(event.label||event.id?' · '+(event.label||event.id):'')).join('   /   ')));
    else if(row.triggers.length)$('events').append(text('span',row.triggers.length+' trigger crossings observed.'));
    overlay();
  }
  function showInspection(){
    $('window').hidden=false;$('window-title').textContent='Ticks '+inspection.fromTick+'–'+inspection.toTick;
    $('window-count').textContent=inspection.rows.length+' exact states · full recording verified';$('ticks').replaceChildren();
    for(const row of inspection.rows){const button=text('button',String(row.replayTick));button.type='button';button.dataset.tick=row.replayTick;button.dataset.contact=row.state.contact;button.className=row.contacts.length?'has-contact':'';button.title=row.state.contact+' · '+row.contacts.length+' contact'+(row.contacts.length===1?'':'s');button.onclick=()=>onSeek(row.replayTick);$('ticks').append(button);}
    $('truncation').hidden=!inspection.rows.some(row=>Object.values(row.omitted||{}).some(n=>typeof n==='number'&&n>0));renderRow();
  }
  async function inspect(){
    if(!recording||disabled||disposed)return;
    controller?.abort();const current=++token,abort=new AbortController();controller=abort;
    onPause();inspection=null;selectedTick=null;clearOverlay();$('window').hidden=true;$('progress').hidden=false;$('progress').value=0;status='checking';updateButtons();
    const centerTick=Math.round(cursor);message('Verifying inputs and retaining contacts near tick '+centerTick+'…');
    try{
      const checked=await inspectReplayContacts(recording.bundle.replay,()=>createSimulation(recording.compiled,{...recording.options,trace:true}),recording.expected,
        {tick:centerTick,radiusTicks:Number($('radius').value),signal:abort.signal,onProgress(progress){if(current!==token)return;$('progress').value=progress.fraction;message('Checking original inputs · '+Math.round(progress.fraction*100)+'% · '+progress.tick.toLocaleString()+' ticks');}});
      if(current!==token||disposed)return;
      if(!checked.ok){status=checked.verification.cancelled?'cancelled':'rejected';message(checked.verification.reason||'Contact inspection did not complete.','error');return;}
      inspection=checked.inspection;status='ready';showInspection();message('Exact contact window verified. Select a tick to inspect its response.','success');
    }catch(error){if(current===token&&!disposed){status='rejected';message(error.message,'error');}}
    finally{if(current===token&&!disposed){controller=null;$('progress').hidden=true;updateButtons();}}
  }
  function cancel(){controller?.abort();}
  function setRecording(item){
    controller?.abort();controller=null;++token;recording=item;inspection=null;selectedTick=null;cursor=0;status=item?'idle':'empty';$('window').hidden=true;$('progress').hidden=true;$('overlay').checked=false;clearOverlay();updateButtons();
    message(item?'Pause at a transfer or speed loss, then inspect the playhead.':'Load a verified recording to inspect its contacts.');
  }
  $('inspect').onclick=inspect;$('cancel').onclick=cancel;$('overlay').onchange=overlay;details.addEventListener('toggle',overlay);
  const download=(contents,extension,type)=>{const blob=new Blob([contents],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='websurf-'+inspection.identity.courseId+'-contacts-'+inspection.centerTick+'.'+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  $('export').onclick=()=>{if(inspection)download(JSON.stringify({format:'websurf-replay-contacts',version:1,inspection,notice:'Derived read-only contact observations. Playback verification does not establish clean-run eligibility.'},null,2),'json','application/json');};
  $('csv').onclick=()=>{if(inspection)download(contactInspectionCSV(inspection),'csv','text/csv');};
  updateButtons();
  return {setRecording,setCursor(tick){if(!Number.isFinite(tick))return;const changed=Math.round(cursor)!==Math.round(tick);cursor=tick;if(inspection&&changed)renderRow();},
    setDisabled(value){disabled=Boolean(value);if(disabled)cancel();updateButtons();overlay();},cancel,
    dispose(){if(disposed)return;disposed=true;controller?.abort();++token;clearOverlay();container.replaceChildren();},
    snapshot(){return {status,centerTick:inspection?.centerTick??null,fromTick:inspection?.fromTick??null,toTick:inspection?.toTick??null,rows:inspection?.rows.length||0,selectedTick,contacts:selectedRow()?.contacts.length||0,overlay:$('overlay')?.checked||false,working:Boolean(controller)};}};
}
