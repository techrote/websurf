/** Course-flow classification and bounded route inventory. No physics or
 * documents are mutated; an omitted historical exit mode still means teleport. */
import {stageConnection,compileScene} from './scene-compiler.mjs';

// Cheap source summary for menus. The compiled audit below independently
// checks the actual stage-gate objects and their source/target identities.
export function courseFlowSummary(document) {
  let portalLinks=0,physicalLinks=0;
  document.stages.forEach((stage,i)=>{
    const count=stage[7].length;
    if(document.stageProperties?.[i]?.linkMode==='physical')physicalLinks+=count;
    else portalLinks+=count;
  });
  const freePortals=(document.objects||[]).filter(o=>o.kind==='teleport').length;
  return {portalLinks,physicalLinks,freePortals,portalFree:portalLinks===0&&freePortals===0};
}

export function auditCourseFlow(document,compiled=compileScene(document.stages,document.theme,document.objects||[],document),{routeLimit=64,visitLimit=4096}={}) {
  if(!Number.isInteger(routeLimit)||routeLimit<1||routeLimit>256||!Number.isInteger(visitLimit)||visitLimit<1||visitLimit>16384)throw Error('Invalid course-flow inventory budget');
  const portals=compiled.objects.filter(o=>o.kind==='teleport');
  const linkedPortals=new Map(),freePortals=[];
  for(const portal of portals) {
    if(Number.isInteger(portal.stage)&&Number.isInteger(portal.targetStage)) {
      const key=portal.stage+':'+portal.targetStage;
      if(!linkedPortals.has(key))linkedPortals.set(key,[]);
      linkedPortals.get(key).push(portal.id);
    } else freePortals.push(portal.id);
  }
  const links=[];
  document.stages.forEach((stage,from)=>stage[7].forEach(to=>{
    const ids=linkedPortals.get(from+':'+to)||[];
    if(ids.length)links.push({from,to,kind:'portal',ids});
    else {
      const c=stageConnection(document,from,to);
      links.push({from,to,kind:c.distance<.01&&c.edgeMismatch<.01?'seam':'transfer',distance:c.distance,horizontalGap:c.horizontalGap,verticalGap:c.verticalGap,edgeMismatch:c.edgeMismatch,headingDelta:c.headingDelta,pitchDelta:c.pitchDelta});
    }
  }));
  const byEdge=new Map(links.map(link=>[link.from+':'+link.to,link]));
  const routes=[];let cycles=0,truncated=false,visits=0;
  function visit(stage,path) {
    if(truncated)return;
    if(++visits>visitLimit){truncated=true;return;}
    if(path.includes(stage)){cycles++;return;}
    const next=[...path,stage],outgoing=document.stages[stage][7];
    if(outgoing.length){for(const target of outgoing)visit(target,next);return;}
    if(routes.length>=routeLimit){truncated=true;return;}
    const edges=next.slice(1).map((to,i)=>byEdge.get(next[i]+':'+to));
    let run=0,maxConsecutive=0;
    for(const edge of edges){run=edge.kind==='portal'?run+1:0;maxConsecutive=Math.max(maxConsecutive,run);}
    const portalCount=edges.filter(e=>e.kind==='portal').length;
    routes.push({stages:next,links:edges.length,portalCount,physicalCount:edges.length-portalCount,
      seamCount:edges.filter(e=>e.kind==='seam').length,transferCount:edges.filter(e=>e.kind==='transfer').length,
      portalDensity:edges.length?portalCount/edges.length:0,allPortal:edges.length>0&&portalCount===edges.length,maxConsecutive,
      authoredRampLength:next.reduce((sum,i)=>sum+document.stages[i][4],0),
      physicalGapDistance:edges.filter(e=>e.kind==='transfer').reduce((sum,e)=>sum+e.distance,0)});
  }
  visit(0,[]);
  const portalLinks=links.filter(l=>l.kind==='portal').length;
  return {portalFree:portals.length===0,portalLinks,physicalLinks:links.length-portalLinks,seams:links.filter(l=>l.kind==='seam').length,
    transfers:links.filter(l=>l.kind==='transfer').length,compiledPortalCount:portals.length,freePortals,links,routes,cycles,truncated,visits,
    minRoutePortals:routes.length?Math.min(...routes.map(r=>r.portalCount)):null,
    maxRoutePortals:routes.length?Math.max(...routes.map(r=>r.portalCount)):null,
    maxConsecutive:routes.length?Math.max(...routes.map(r=>r.maxConsecutive)):0,
    allPortalRoutes:routes.filter(r=>r.allPortal).length};
}

export function courseFlowWarnings(audit) {
  const warnings=[];
  if(audit.allPortalRoutes)warnings.push(audit.allPortalRoutes+' authored route(s) teleport at every ramp transition. Prefer real connected or airborne transfers.');
  else if(audit.maxConsecutive>=2)warnings.push('Consecutive portal transitions interrupt physical flow; use portals only for major section changes.');
  if(audit.routes.some(r=>r.links>=3&&r.portalDensity>.25))warnings.push('Portal-heavy route (>25% of authored links). Review whether each portal is essential.');
  if(audit.freePortals.length)warnings.push(audit.freePortals.length+' standalone portal volume(s): necessity is not inferred from stage topology. Playtest their purpose.');
  if(audit.truncated||audit.cycles)warnings.push('Route inventory is bounded or cyclic; portal density is partial, not a complete reachability result.');
  return warnings;
}
