/** Bounded identity cache for immutable GPU binding sets. Never keys on labels. */
export function createXenoBindingCache({limit=24}={}) {
  if(!Number.isInteger(limit)||limit<1||limit>64)throw Error('Invalid binding cache capacity');
  const pipelines=new Map();
  let hits=0,misses=0,evictions=0,clears=0;
  return {
    get(pipeline,resources,create){
      let entries=pipelines.get(pipeline);
      if(!entries){entries=[];pipelines.set(pipeline,entries);}
      const i=entries.findIndex(entry=>entry.resources.length===resources.length&&entry.resources.every((resource,j)=>resource===resources[j]));
      if(i>=0){const [entry]=entries.splice(i,1);entries.push(entry);hits++;return entry.group;}
      const group=create();misses++;entries.push({resources:[...resources],group});
      if(entries.length>limit){entries.shift();evictions++;}
      return group;
    },
    clear(){pipelines.clear();clears++;},
    stats(){return {hits,misses,evictions,clears,entries:[...pipelines.values()].reduce((n,a)=>n+a.length,0),limitPerPipeline:limit};},
  };
}
