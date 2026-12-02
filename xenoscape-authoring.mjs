import {createXenoComposition, validateXenoComposition, parseXenoComposition, exportXenoComposition, XENO_COMPOSITION_LIMITS, XENO_LANDMARK_TYPES} from './xenoscape-composition.mjs';
import {normaliseXenoProfile, colorToHex, hexToColor} from './xenofx-profile.mjs';
import {stageFrame} from './scene-compiler.mjs';
const el=(tag,text,kind)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(kind)n.className=kind;return n;};
const unique=(prefix,items)=>{let i=0;while(items.some(item=>item.id===prefix+i))i++;return prefix+i;};

/** Course-scoped visual authoring, hosted by both the game and Workshop. */
export function createXenoscapeAuthoring({container,presets,profileStore,compositionStore,getContext,getProfile,getPreset,onApply,onRemove}) {
  const panel=el('details',null,'xeno-composition');panel.id='xeno-composition-panel';
  panel.innerHTML='<summary>Regional atmosphere &amp; landmarks</summary><p class="xeno-note">Arrange changes along the course and place visual formations. This separate composition never changes collision geometry or run identities.</p><p data-composition-identity class="xeno-note"></p><div class="xeno-actions" data-composition-actions></div><div data-composition-body></div><p data-composition-status class="xeno-status" role="status" aria-live="polite"></p>';
  container.append(panel);
  const find=selector=>panel.querySelector(selector),actions=find('[data-composition-actions]'),body=find('[data-composition-body]'),status=find('[data-composition-status]');
  let draft=null,disposed=false;
  const report=message=>{status.textContent=message||'';};
  const context=()=>{const c=getContext();if(!c?.courseHash||!c.document)throw Error('Load a course first');return c;};
  const choices=()=>[...presets,...profileStore.list()];
  function button(parent,text,callback,attrs={}) {const n=el('button',text);n.type='button';Object.assign(n,attrs);n.onclick=async()=>{try{await callback();}catch(error){report(error.message);}};parent.append(n);return n;}
  function input(parent,text,type,value,callback,{min,max,step,disabled=false}={}) {
    const label=el('label',text),n=el('input');n.type=type;n.value=value;n.disabled=disabled;n.setAttribute('aria-label',text);
    if(min!==undefined)n.min=min;if(max!==undefined)n.max=max;if(step!==undefined)n.step=step;
    n.onchange=()=>{try{callback(type==='number'?Number(n.value):n.value);}catch(error){report(error.message);}};label.append(n);parent.append(label);return n;
  }
  function ensureDraft(){if(!draft){const c=context();draft=createXenoComposition({courseId:c.document.id,courseHash:c.courseHash,name:c.document.name+' atmosphere',profile:getProfile(),sidecar:c.sidecar,getPreset});}return draft;}
  function validate(){return validateXenoComposition(ensureDraft(),context().courseHash);}
  async function apply(persist){const next=validate();const result=await onApply(next,{persist});draft=next;render();report(result?.warning||(persist?'Regional composition saved for this exact course.':'Composition preview active. Save to keep it after reload.'));}
  button(actions,'New arrangement',()=>{const c=context();draft=createXenoComposition({courseId:c.document.id,courseHash:c.courseHash,name:c.document.name+' atmosphere',profile:getProfile(),sidecar:c.sidecar,getPreset});render();report('Draft arrangement ready. Edit regions, then preview or save.');});
  button(actions,'Preview',()=>apply(false));button(actions,'Save to course',()=>apply(true));
  button(actions,'Export arrangement',()=>{const next=validate(),url=URL.createObjectURL(new Blob([exportXenoComposition(next)],{type:'application/json'})),link=el('a');link.href=url;link.download=next.courseId+'.xenoscape-composition.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  const importLabel=el('label','Import arrangement','xeno-file'),importInput=el('input');importInput.type='file';importInput.accept='.json,application/json';importInput.id='xeno-composition-import';importLabel.append(importInput);actions.append(importLabel);
  importInput.onchange=async()=>{try{const file=importInput.files?.[0];if(!file)return;if(file.size>XENO_COMPOSITION_LIMITS.bytes)throw Error('Composition exceeds the import size limit');const next=parseXenoComposition(await file.text(),context().courseHash);await onApply(next,{persist:true});draft=next;render();report('Matching regional composition imported and saved.');}catch(error){report('Import rejected: '+error.message);}finally{importInput.value='';}};
  button(actions,'Restore authored arrangement',async()=>{const result=await onRemove(context().courseHash);draft=null;render();report(result?.warning||'Authored course atmosphere and landmarks restored.');});
  function render() {
    if(disposed)return;body.replaceChildren();const c=getContext();find('[data-composition-identity]').textContent=c?.document?c.document.name+' · visual binding '+c.courseHash:'No course loaded';
    if(!draft){body.append(el('p','Create an arrangement from the course’s authored atmosphere or current XenoFX settings.','xeno-note'));return;}
    const header=el('div',null,'xeno-grid');body.append(header);
    input(header,'Arrangement name','text',draft.name,value=>{draft.name=value;});
    input(header,'Transition width / % of route','number',draft.transitionWidth*100,value=>{draft.transitionWidth=value/100;},{min:0,max:30,step:.5});
    const regionList=el('div',null,'xeno-region-list');body.append(regionList);
    draft.regions.forEach((region,index)=>renderRegion(regionList,region,index));
    const row=el('div',null,'xeno-actions');body.append(row);
    button(row,'Add region',()=>{ensureDraft();if(draft.regions.length>=32)throw Error('The 32-region limit was reached');const sorted=draft.regions.slice().sort((a,b)=>a.at-b.at),gaps=sorted.map((r,i)=>({at:r.at,width:(sorted[i+1]?.at??1)-r.at})).sort((a,b)=>b.width-a.width),at=gaps[0].at+gaps[0].width/2;draft.regions.push({id:unique('region-',draft.regions),name:'New atmosphere',at,profile:normaliseXenoProfile(getProfile())});draft.regions.sort((a,b)=>a.at-b.at);render();});
    renderLandmarks(body,c);
  }
  function renderRegion(parent,region,index) {
    const block=el('details',null,'xeno-section xeno-region-card');block.dataset.regionId=region.id;
    block.append(el('summary',Math.round(region.at*1000)/10+'% · '+region.name+' · '+region.profile.name));parent.append(block);
    const grid=el('div',null,'xeno-grid');block.append(grid);
    input(grid,'Region '+(index+1)+' name','text',region.name,value=>{region.name=value;});
    input(grid,'Region '+(index+1)+' starts at / %','number',region.at*100,value=>{region.at=value/100;},{min:index?0.01:0,max:100,step:.1,disabled:index===0});
    const label=el('label','Environment'),select=el('select');select.setAttribute('aria-label','Region '+(index+1)+' environment');
    const available=choices();if(!available.some(p=>p.id===region.profile.id))select.append(new Option('Custom · '+region.profile.name,region.profile.id));
    available.forEach(p=>select.append(new Option(p.name,p.id)));select.value=region.profile.id;label.append(select);grid.append(label);
    select.onchange=()=>{const source=available.find(p=>p.id===select.value);if(source){region.profile=normaliseXenoProfile(source);report('Region settings changed in the draft. Preview or save to apply.');}};
    const row=el('div',null,'xeno-actions');block.append(row);
    button(row,'Capture current XenoFX settings',()=>{region.profile=normaliseXenoProfile(getProfile());render();report('Current XenoFX settings captured for '+region.name+'.');});
    button(row,'Preview this atmosphere',async()=>{await onApply(validate(),{persist:false,progress:region.at});report('Previewing '+region.name+'. Course movement is unchanged.');});
    if(index)button(row,'Remove region',()=>{draft.regions.splice(index,1);render();});
  }
  function renderLandmarks(parent,c) {
    const section=el('details',null,'xeno-section xeno-landmark-section');section.id='xeno-landmark-section';section.append(el('summary','Visual landmarks · '+draft.landmarks.length));parent.append(section);
    section.append(el('p','Decorative shapes have no collision. Place them beside or above a surf line; preserve a clear view of every landing.','xeno-note'));
    const top=el('div',null,'xeno-grid'),stageLabel=el('label','Stage anchor'),stageSelect=el('select'),typeLabel=el('label','New landmark shape'),typeSelect=el('select');
    stageSelect.id='xeno-landmark-stage';typeSelect.id='xeno-landmark-type';
    c.document.stages.forEach((_,i)=>stageSelect.append(new Option((i+1)+' · '+(c.document.stageProperties?.[i]?.split||'Stage '+(i+1)),String(i))));
    XENO_LANDMARK_TYPES.forEach(type=>typeSelect.append(new Option(type,type)));stageSelect.value=String(Math.min(c.stageIndex||0,c.document.stages.length-1));
    stageLabel.append(stageSelect);typeLabel.append(typeSelect);top.append(stageLabel,typeLabel);section.append(top);
    button(section,'Add beside selected stage',()=>{
      if(draft.landmarks.length>=160)throw Error('The 160-landmark limit was reached');const index=Number(stageSelect.value),frame=stageFrame(c.document.stages[index],c.document.theme,c.document.stageProperties[index],.5),a=frame.crossYaw*Math.PI/180;
      draft.landmarks.push({id:unique('landmark-',draft.landmarks),type:typeSelect.value,position:[frame.center[0]+Math.cos(a)*(frame.width+2400),frame.center[1]+1600,frame.center[2]-Math.sin(a)*(frame.width+2400)],size:[1100,2600,1100],color:[.4,.55,.65],yaw:((frame.crossYaw%360)+540)%360-180,emission:.08,colliding:false});render();report('Landmark added beside the stage. Preview and inspect its clearance before saving.');
    });
    draft.landmarks.forEach((item,index)=>renderLandmark(section,item,index));
  }
  function renderLandmark(parent,item,index) {
    const block=el('details',null,'xeno-landmark-card');block.dataset.landmarkId=item.id;block.append(el('summary',(index+1)+' · '+item.type+' · '+item.id));parent.append(block);
    const grid=el('div',null,'xeno-grid');block.append(grid);
    for(const key of ['position','size']) {
      const label=el('label',key==='position'?'Position / course units':'Size / course units'),row=el('div',null,'xeno-vector');
      ['X','Y','Z'].forEach((axis,i)=>{const n=el('input');n.type='number';n.value=item[key][i];n.step=50;n.min=key==='size'?1:-1000000;n.max=key==='size'?250000:1000000;n.setAttribute('aria-label','Landmark '+(index+1)+' '+key+' '+axis);n.onchange=()=>{item[key][i]=Number(n.value);};row.append(n);});label.append(row);grid.append(label);
    }
    input(grid,'Landmark '+(index+1)+' colour','color',colorToHex(item.color),value=>{item.color=hexToColor(value);});
    input(grid,'Landmark '+(index+1)+' yaw','number',item.yaw,value=>{item.yaw=value;},{min:-360,max:360,step:5});
    input(grid,'Landmark '+(index+1)+' emission','number',item.emission,value=>{item.emission=value;},{min:0,max:4,step:.05});
    button(block,'Remove landmark',()=>{draft.landmarks.splice(index,1);render();});
  }
  return {
    loadCourse(){const c=getContext();draft=c?.courseHash?compositionStore.get(c.courseHash):null;render();report(compositionStore.snapshot().warning);},
    get draft(){return draft?structuredClone(draft):null;},
    dispose(){disposed=true;panel.remove();},
  };
}
