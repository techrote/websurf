import {normalizeSweepConfig,runLabSweep,inspectSweepCell,sweepCSV} from './lab-sweep.mjs';
const labels={'invalid':'Invalid','recovered':'Recovered','trace-incomplete':'Trace capped','exit-outside-width':'Exit outside width','exit-below-profile':'Below exit profile','exit-with-clearance':'Exit plane crossed','contact-in-window':'Contact in window','no-contact-in-window':'No contact in window'};
const element=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
const number=value=>Number(value).toFixed(2).replace(/\.00$/,'');
export function mountLabSweep({readScenario,inspectSession,download,onStart=()=>{}}) {
  const $=id=>document.getElementById(id),cells=new Map();let controller=null,generation=0,report=null;
  function status(text,error=false){$('sweep-status').textContent=text;$('sweep-status').classList.toggle('error',error);}
  function cancel(reason='Cancellation requested; completed cells remain available.') {if(controller){controller.abort();status(reason);return true;}return false;}
  function configFromControls() {
    const low=Number($('sweep-min-speed').value),high=Number($('sweep-max-speed').value),spread=Number($('sweep-spread').value);
    if(!Number.isFinite(low)||!Number.isFinite(high)||high<=low)throw Error('Highest launch speed must be greater than the lowest');
    return normalizeSweepConfig({scenario:{...readScenario(),experiment:$('sweep-mode').value,policy:$('sweep-policy').value,seconds:Number($('sweep-duration').value)},speeds:Array.from({length:5},(_,i)=>low+(high-low)*i/4),headings:Array.from({length:5},(_,i)=>-spread+spread*i/2),rates:[66,100]});
  }
  function prepareGrid(config) {
    cells.clear();$('sweep-grids').replaceChildren();$('sweep-detail').hidden=true;
    for(const hz of config.rates) {
      const group=element('div',undefined,'sweep-rate'),wrap=element('div',undefined,'sweep-table-wrap'),table=element('table',undefined,'sweep-table'),head=element('thead'),row=element('tr');group.append(element('h3',hz+' Hz'));
      row.append(element('th','u/s ↘'));for(const heading of config.headings)row.append(element('th',(heading>0?'+':'')+number(heading)+'°'));head.append(row);table.append(head);const body=element('tbody');
      config.speeds.forEach((speed,rowIndex)=>{const tr=element('tr'),th=element('th',number(speed));th.scope='row';tr.append(th);config.headings.forEach((heading,column)=>{const td=element('td'),button=element('button',undefined,'sweep-cell'),id=hz+'-'+rowIndex+'-'+column;button.type='button';button.disabled=true;button.dataset.cellId=id;button.dataset.hz=hz;button.dataset.heading=heading;button.dataset.speed=speed;button.setAttribute('aria-pressed','false');button.append(element('strong','—'),element('span','Pending'));td.append(button);tr.append(td);cells.set(id,button);});body.append(tr);});
      table.append(body);wrap.append(table);group.append(wrap);$('sweep-grids').append(group);
    }
    const p=config.scenario.parameters;$('sweep-context').textContent=$('sweep-mode').selectedOptions[0].text+' · '+(config.scenario.policy==='coast'?'no movement inputs':'fixture steering')+' · '+config.scenario.seconds+' s window · ramp '+number(p.slope)+'°'+(config.scenario.experiment==='transition'?' · bank '+number(p.bank):'')+' · '+config.cells+' cases. Outcomes describe this recorded setup, even if controls later change.';
  }
  function detail(record) {
    const box=$('sweep-detail');box.replaceChildren();box.hidden=false;box.append(element('h3',record.hz+' Hz · '+number(record.launchSpeed)+' u/s · '+number(record.entryYaw)+'° heading'));
    box.append(element('p',labels[record.outcome]+'. '+record.observedSeconds.toFixed(4)+' s observed; final state '+record.final.contact+'.'));
    box.append(element('p','Horizontal speed ratio '+(record.speedRatio*100).toFixed(2)+'%, sampled at '+(record.ratioReference==='exit-plane'?'the downstream exit plane':'the observation-window end')+'.'));
    box.append(element('p',record.firstContact?'First contact '+record.firstContact.id+' at '+record.firstContact.time.toFixed(6)+' s. Tangential speed '+record.firstContact.incomingTangent.toFixed(2)+' → '+record.firstContact.outgoingTangent.toFixed(2)+' u/s.':'No ramp contact occurred during this observation window.'));
    if(record.exit)box.append(element('p','Exit plane crossed at '+record.exit.time.toFixed(6)+' s; '+(record.exit.withinWidth?'within the authored width, foot clearance '+record.exit.footClearance.toFixed(3)+' units.':'outside the authored width.')));
    else box.append(element('p','No downstream exit-plane crossing was observed within this window.'));
    box.append(element('p',record.contacts+' resolved contacts · '+record.final.falls+' falls · '+(record.final.invalid?'invalid: '+record.final.invalid:'finite valid state')+'. Selecting this cell reproduces its ordinary inputs in the trajectory inspector.','note'));
  }
  function inspect(record) {
    if(controller){controller.abort();generation++;controller=null;report.cancelled=report.completed<report.planned;$('sweep-cancel').disabled=true;$('sweep-run').textContent='Run sweep';}
    try {
      const session=inspectSweepCell(record);for(const button of cells.values())button.setAttribute('aria-pressed',String(button.dataset.cellId===record.id));detail(record);inspectSession(session,record);status('Selected cell reproduced exactly. '+report.completed+' of '+report.planned+' cells remain available'+(report.cancelled?' in this cancelled grid.':'.'));
    }catch(error){status(error.message,true);}
  }
  function showCell(record) {
    const button=cells.get(record.id);if(!button)return;button.disabled=false;button.dataset.outcome=record.outcome;button.replaceChildren(element('strong',(record.speedRatio*100).toFixed(0)+'%'),element('span',labels[record.outcome]),element('span',record.firstContact?'Ramp contact':'No ramp contact'));
    button.setAttribute('aria-label',record.hz+' Hz, '+record.launchSpeed+' units per second, heading '+record.entryYaw+' degrees. '+labels[record.outcome]+'. '+(record.firstContact?'Ramp contact observed.':'No ramp contact observed.')+' Speed ratio '+(record.speedRatio*100).toFixed(2)+' percent. Inspect trajectory.');button.onclick=()=>inspect(record);
  }
  async function run() {
    let config;try{config=configFromControls();}catch(error){status(error.message,true);return;}
    onStart();
    controller?.abort();const epoch=++generation,job=new AbortController();controller=job;report={config,records:[],completed:0,planned:config.cells,cancelled:false};prepareGrid(config);$('sweep-progress').max=config.cells;$('sweep-progress').value=0;$('sweep-export').disabled=true;$('sweep-cancel').disabled=false;$('sweep-run').textContent='Restart sweep';status('Measuring 0 of '+config.cells+' cells.');
    try {
      const completed=await runLabSweep(config,{signal:job.signal,onCell:record=>{if(epoch!==generation)return;report.records.push(record);report.completed=report.records.length;showCell(record);$('sweep-export').disabled=false;},onProgress:progress=>{if(epoch!==generation)return;$('sweep-progress').value=progress.completed;status('Measured '+progress.completed+' of '+progress.planned+' cells. Cancel keeps completed observations.');}});
      if(epoch!==generation)return;report=completed;status((completed.cancelled?'Cancelled after ':'Measured ')+completed.completed+' of '+completed.planned+' cells. '+(completed.cancelled?'Pending cells have no outcome. ':'')+'Select a measured cell to inspect its reproduced trajectory.');
    }catch(error){if(epoch===generation)status(error.message,true);}finally{if(epoch===generation){controller=null;$('sweep-cancel').disabled=true;$('sweep-run').textContent='Run sweep';}}
  }
  $('sweep-run').onclick=run;$('sweep-cancel').onclick=()=>cancel();$('sweep-export').onclick=()=>{if(report?.completed)download(sweepCSV(report),'websurf-entry-sweep-'+report.config.scenario.experiment+'.csv','text/csv');};
  for(const id of ['sweep-mode','sweep-policy','sweep-duration','sweep-min-speed','sweep-max-speed','sweep-spread'])$(id).addEventListener('change',()=>cancel('Sweep settings changed; retaining the completed cells from the previous setup.'));
  return {cancel:()=>cancel('Experiment settings changed; retaining completed sweep cells.'),get report(){return report;}};
}
