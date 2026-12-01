import {normalizeDocument,validateDocument,LIMITS} from './map-schema.mjs';

/** Whole-document transactions make geometry, links, properties and undo atomic. */
export function createWorkshopModel(initial) {
  let document=normalizeDocument(initial),past=[],future=[];
  function replace(next,{history=true}={}) {
    validateDocument(next,{topology:false});
    if(JSON.stringify(next)===JSON.stringify(document)) return false;
    if(history) {past.push(structuredClone(document));if(past.length>80)past.shift();future=[];}
    document=structuredClone(next);return true;
  }
  function edit(change) {const next=structuredClone(document);change(next);return replace(next);}
  return {
    get document(){return document;},get canUndo(){return past.length>0;},get canRedo(){return future.length>0;},
    edit,replace,
    load(next){document=normalizeDocument(next);past=[];future=[];},
    undo(){if(!past.length)return false;future.push(document);document=past.pop();return true;},
    redo(){if(!future.length)return false;past.push(document);document=future.pop();return true;},
    removeStage(index){return edit(d=>{if(d.stages.length===1)throw Error('Keep at least one stage');if(!d.stages[index])throw Error('Unknown stage');d.stages.splice(index,1);d.stageProperties.splice(index,1);d.stages.forEach(s=>s[7]=s[7].filter(j=>j!==index).map(j=>j>index?j-1:j));if(index===0){delete d.spawn;delete d.yaw;}});},
    duplicateStage(index){let result;edit(d=>{if(d.stages.length>=LIMITS.stages)throw Error('Stage limit reached');const s=structuredClone(d.stages[index]);if(!s)throw Error('Unknown stage');s[0]=Math.min(12000,s[0]+300);s[2]=Math.max(-12000,s[2]-300);s[7]=[];d.stages.push(s);d.stageProperties.push(structuredClone(d.stageProperties[index]||{}));result=d.stages.length-1;});return result;},
    duplicateObjects(indices){let created=[];edit(d=>{if(d.objects.length+indices.length>LIMITS.objects)throw Error('Object limit reached');const ids=new Set(d.objects.map(o=>o.id));for(const i of indices){const o=structuredClone(d.objects[i]);if(!o)throw Error('Unknown object');o.x=Math.min(12000,o.x+100);let serial=1,id=(o.id||'object').slice(0,54)+'-copy';while(ids.has(id)){id='object-copy-'+serial++;}o.id=id;ids.add(o.id);d.objects.push(o);created.push(d.objects.length-1);}});return created;},
    deleteObjects(indices){return edit(d=>{const remove=new Set(indices);d.objects=d.objects.filter((_,i)=>!remove.has(i));});},
    linkStages(from,to){return edit(d=>{if(!d.stages[from]||!d.stages[to]||from===to)throw Error('Choose two different stages');const links=d.stages[from][7];if(links.includes(to))return;if(links.length===2)throw Error('A stage can link to at most two branches');links.push(to);});}
  };
}
