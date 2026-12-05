// Manual, bounded renderer campaign. Uses the shipped renderer/course modules;
// captures are real canvas output, never generated concept imagery.
import assert from 'node:assert/strict';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const sourceRoot=path.resolve(process.env.WEBSURF_XENO_SOURCE||process.cwd());
const backend=process.env.WEBSURF_XENO_BACKEND||'webgl';
assert.ok(['webgl','webgpu'].includes(backend));
const antialias=process.env.WEBSURF_XENO_AA!=='none';
const width=Number(process.env.WEBSURF_XENO_WIDTH||960),height=Number(process.env.WEBSURF_XENO_HEIGHT||540);
assert.ok(Number.isInteger(width)&&width>=640&&width<=1920&&Number.isInteger(height)&&height>=360&&height<=1080);
const directory=path.resolve(process.env.WEBSURF_XENO_EVIDENCE||path.join(sourceRoot,'docs/evidence/xenoscape-visuals',backend));
const args=['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ...(backend==='webgpu'?['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']:[])];
const selected=process.env.WEBSURF_XENO_CASES?.split(',').filter(Boolean);
const authoredCases=process.env.WEBSURF_XENO_CASE_FILE?JSON.parse(await readFile(path.resolve(process.env.WEBSURF_XENO_CASE_FILE),'utf8')):null;
if(authoredCases){assert.ok(Array.isArray(authoredCases)&&authoredCases.length>0&&authoredCases.length<=128);for(const row of authoredCases)assert.match(row.id,/^[a-z0-9-]{1,100}$/);}
const hash=content=>createHash('sha256').update(content).digest('hex');
async function sourceSnapshot() {
  const names=(await readdir(sourceRoot)).filter(name=>/\.(?:mjs|html|css)$/.test(name)&&!name.includes('.test.')).sort();
  const files=Object.fromEntries(await Promise.all(names.map(async name=>[name,hash(await readFile(path.join(sourceRoot,name)))])));
  return {commit:execFileSync('git',['rev-parse','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim(),files,digest:hash(JSON.stringify(files))};
}
const report={status:'RUNNING',scope:'Real shipped renderer and course geometry in hosted Chromium/SwiftShader. Fixed cameras and ordinary-input traversal states are presentation specimens. No physical GPU, owner Firefox, display-presentation, input-latency or human-playability claim.',
  startedAt:new Date().toISOString(),requestedBackend:backend,antialiasRequested:antialias,viewport:{width,height,deviceScaleFactor:1},args,sourceBefore:await sourceSnapshot(),
  harnessSHA256:hash(await readFile(new URL(import.meta.url))),caseManifestSHA256:authoredCases?hash(JSON.stringify(authoredCases)):null,cases:[],errors:[],externalRequests:[]};
await mkdir(directory,{recursive:true});
const server=spawn(process.execPath,['tools/serve.mjs'],{cwd:sourceRoot,env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser,page;
function escape(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function matchedComparison() {
  const matched=report.cases.filter(row=>row.kind==='Matched preset'),classic=matched.find(row=>row.preset==='classic');
  if(!classic||matched.length<2)return '';
  const candidates=matched.filter(row=>row!==classic),initial=candidates.find(row=>row.preset==='cellular-heavens')||candidates[0];
  const options=candidates.map(row=>`<option value="${escape(row.image)}"${row===initial?' selected':''}>${escape(row.title)}</option>`).join('');
  return `<section class="comparison"><div class="compare-heading"><div><div class="eyebrow">Same camera · same course · actual captures</div><h2>Compare with Classic WebSurf</h2></div><label>Environment <select id="compare-select">${options}</select></label></div><div class="compare-view"><img src="${escape(classic.image)}" alt="Classic WebSurf matched baseline"><img id="compare-image" src="${escape(initial.image)}" alt="Selected environmental composition"><div id="compare-line"></div><span class="compare-left" id="compare-name">${escape(initial.title)}</span><span class="compare-right">Classic</span></div><label class="compare-range">Reveal environment <input id="compare-range" type="range" min="0" max="100" value="50" aria-label="Environmental comparison reveal percentage"></label><p>Drag the reveal control to judge silhouettes, surf-face visibility and atmosphere against the identical accepted geometry. These screenshots are static evidence; the slider does not measure runtime performance.</p></section>`;
}
async function writeGallery() {
  const cards=report.cases.map(row=>`<article data-search="${escape(row.title+' '+row.kind+' '+row.course+' '+row.preset)}"><a href="${escape(row.image)}" target="_blank" rel="noreferrer"><img loading="lazy" src="${escape(row.image)}" alt="${escape(row.title)}"></a><div class="info"><span class="tag">${escape(row.kind)} · ${escape(row.activeBackend)}</span><h2>${escape(row.title)}</h2><p>${escape(row.description||'')}</p><dl><dt>Course</dt><dd>${escape(row.course)}</dd><dt>Preset / quality</dt><dd>${escape(row.preset)} / ${escape(row.quality)}</dd><dt>Simulation tick</dt><dd>${row.tick} · ${Math.round(row.speed)} u/s</dd><dt>Canvas</dt><dd>${row.stats.width} × ${row.stats.height}</dd></dl></div></article>`).join('\n');
  const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WebSurf Xenoscape · rendered evidence</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0c141d;color:#e7edf1;font:15px/1.5 system-ui,sans-serif}header{padding:38px max(24px,5vw);border-bottom:1px solid #30404b;background:#121f2a}h1{font-size:clamp(28px,4vw,48px);line-height:1.1;margin:8px 0 18px}header p{max-width:1000px;color:#afc0cc}.eyebrow,.tag{text-transform:uppercase;letter-spacing:.1em;font-size:11px;color:#9bd4c9}input{padding:12px 15px;border:1px solid #4c6375;border-radius:7px;background:#0a141c;color:inherit;min-width:280px;max-width:100%}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;padding:30px max(24px,5vw)}article{background:#16232d;border:1px solid #2e4352;border-radius:9px;overflow:hidden}article[hidden]{display:none}img{width:100%;height:auto;aspect-ratio:${width}/${height};object-fit:cover;display:block}.info{padding:18px}h2{font-size:19px;margin:7px 0}p{color:#bdcbd4}.info p{font-size:13px;min-height:3em}dl{display:grid;grid-template-columns:110px 1fr;font-size:12px;color:#b1c2cf;gap:4px}dt{color:#7794a9}dd{margin:0;overflow-wrap:anywhere}a{color:#b8ddff}code{overflow-wrap:anywhere}footer{padding:24px 5vw;color:#8fa8ba}</style><header><div class="eyebrow">Actual rendered evidence · Draft / HOLD</div><h1>WebSurf × Xenoscape</h1><p>${escape(report.scope)}</p><p><strong>${report.cases.length} captures · ${escape(report.browser||'')} · requested ${backend.toUpperCase()} · ${width} × ${height}</strong><br>Source <code>${escape(report.sourceBefore.commit)}</code>. Campaign status: <strong>${escape(report.status)}</strong>. <a href="qualification.json">Complete evidence and source hashes</a>.</p><input id="filter" type="search" placeholder="Filter environments, courses, quality…" aria-label="Filter evidence"></header><main class="grid">${cards}</main><footer>Click a capture for the original PNG. These images are direct browser screenshots. Environmental GPU budgets require owner hardware assessment.</footer><script>document.getElementById('filter').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('article').forEach(card=>card.hidden=!card.dataset.search.toLowerCase().includes(q));});</script></html>`;
  const comparison=matchedComparison(),comparisonStyle=`.comparison{margin:30px max(24px,5vw);padding:20px;background:#13222d;border:1px solid #304755;border-radius:9px}.compare-heading{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:15px;margin-bottom:18px}.compare-heading select{margin-left:8px;padding:10px;background:#0a141c;color:inherit;border:1px solid #526b7d;border-radius:5px;max-width:100%}.compare-view{position:relative;aspect-ratio:${width}/${height};overflow:hidden;border-radius:5px}.compare-view img{position:absolute;inset:0;width:100%;height:100%}#compare-image{clip-path:inset(0 50% 0 0)}#compare-line{position:absolute;top:0;bottom:0;left:50%;width:2px;background:white;box-shadow:0 0 6px #000}.compare-left,.compare-right{position:absolute;top:12px;padding:5px 9px;background:#07121bd9;border:1px solid #567080;border-radius:4px;font-size:12px}.compare-left{left:12px}.compare-right{right:12px}.compare-range{display:flex;align-items:center;gap:15px;padding-top:15px;font-size:13px}.compare-range input{flex:1;min-width:100px;margin:0;padding:0}.comparison>p{font-size:13px;margin-bottom:0}`;
  const comparisonScript=`const cs=document.getElementById('compare-select'),cr=document.getElementById('compare-range');if(cs){cs.addEventListener('change',()=>{document.getElementById('compare-image').src=cs.value;document.getElementById('compare-name').textContent=cs.selectedOptions[0].textContent;});cr.addEventListener('input',()=>{document.getElementById('compare-image').style.clipPath='inset(0 '+(100-Number(cr.value))+'% 0 0)';document.getElementById('compare-line').style.left=cr.value+'%';});}`;
  const navigable=comparison?html.replace('</header>','</header>'+comparison).replace('</style>',comparisonStyle+'</style>').replace('</script>',comparisonScript+'</script>'):html;
  await writeFile(path.join(directory,'index.html'),navigable);
  await writeFile(path.join(directory,'qualification.json'),JSON.stringify(report,null,2)+'\n');
}
try {
  const [chunk]=await once(server.stdout,'data'),origin=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];assert.ok(origin);
  browser=await chromium.launch({headless:true,args});report.browser=browser.version();
  page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  page.on('pageerror',error=>report.errors.push({kind:'pageerror',message:error.message}));
  page.on('console',message=>{if(message.type()==='error')report.errors.push({kind:'console',message:message.text()});});
  page.on('request',request=>{if(!request.url().startsWith(origin)&&!request.url().startsWith('data:'))report.externalRequests.push(request.url());});
  await page.route('**/xenoscape-capture.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;overflow:hidden;width:100vw;height:100vh;background:#08111b"></body></html>'}));
  await page.goto(origin+'/xenoscape-capture.html');
  const initialization=await page.evaluate(async ({backend,antialias})=>{
    const [{createWorldRenderer},catalogue,courses,simulation,guidance,profiles,visuals,{createXenoscapeLandmarks}]=await Promise.all([
      import('/render-world.mjs'),import('/xenoscape-catalogue.mjs'),import('/courses.mjs'),import('/simulation.mjs'),import('/route-guidance.mjs'),import('/xenofx-profile.mjs'),import('/xenoscape-course-visuals.mjs'),import('/xenoscape-landmarks.mjs')]);
    const view=createWorldRenderer({pixelRatio:1,antialias,backend});await view.ready;
    const landmarks=createXenoscapeLandmarks(view.scene);
    window.xenoCapture={view,landmarks,createWorldRenderer,createXenoscapeLandmarks,...catalogue,...courses,...simulation,...guidance,...profiles,...visuals};
    return {stats:view.stats(),profiles:catalogue.XENOSCAPE_CATALOGUE,expeditions:Object.keys(visuals.XENOSCAPE_COURSE_VISUALS),runtime:navigator.userAgent};
  },{backend,antialias});
  report.initialization=initialization;report.actualBackend=initialization.stats.activeBackend;
  assert.equal(report.actualBackend,backend,'Requested backend must really initialize for a labelled capture');
  const cases=(authoredCases||[
    ...initialization.profiles.map(profile=>({id:'preset-'+profile.id,kind:'Matched preset',title:profile.name,description:profile.description,preset:profile.id,course:'redstone-gorge',view:'scenic',quality:'balanced'})),
    ...initialization.expeditions.flatMap(course=>[{id:course+'-entry',kind:'Expedition traversal',title:course.replaceAll('-',' ')+' · entry',course,view:'route',routeFraction:.1,quality:'balanced'},
      {id:course+'-route',kind:'Expedition traversal',title:course.replaceAll('-',' ')+' · middle',course,view:'route',routeFraction:.38,quality:'balanced'},
      {id:course+'-exit',kind:'Expedition traversal',title:course.replaceAll('-',' ')+' · lower descent',course,view:'route',routeFraction:.86,quality:'balanced'},
      {id:course+'-overview',kind:'Expedition overview',title:course.replaceAll('-',' ')+' · overview',course,view:'overview',routeFraction:.68,quality:'balanced'}]),
    ...['classic','competitive','performance','balanced','immersive','extreme'].map(quality=>({id:'quality-'+quality,kind:'Quality comparison',title:'Cellular Heavens · '+quality,preset:'cellular-heavens',course:'cellular-descent',view:'scenic',quality})),
    {id:'isolated-sky',kind:'Effect isolation',title:'SkySynth alone',preset:'planetfall',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'sky'},
    {id:'isolated-clouds',kind:'Effect isolation',title:'Cell membranes alone',preset:'cellular-heavens',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'clouds'},
    {id:'isolated-volume',kind:'Effect isolation',title:'Nebular field alone',preset:'nebular-river',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'volume'},
    {id:'isolated-material',kind:'Effect isolation',title:'Spectral material alone',preset:'chromatic-rift',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'material'},
    {id:'material-ridge',kind:'Material comparison',title:'Ridge / Multiply · Xenocanyon',preset:'xenocanyon',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'material'},
    {id:'material-billow',kind:'Material comparison',title:'Billow / Multiply · Gas Giant',preset:'gas-giant',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'material'},
    {id:'material-perlin',kind:'Material comparison',title:'Perlin / Multiply · Cellular Heavens',preset:'cellular-heavens',course:'redstone-gorge',view:'scenic',quality:'balanced',isolation:'material'},
    {id:'debug-depth',kind:'Debug view',title:'Hardware depth · cellular route',preset:'cellular-heavens',course:'cellular-descent',view:'scenic',quality:'balanced',edits:[['debugView','depth']]},
    {id:'debug-volume',kind:'Debug view',title:'Cached field radiance · nebular river',preset:'nebular-river',course:'nebular-gorge',view:'scenic',quality:'balanced',edits:[['debugView','volume']]},
  ]).filter(row=>!selected||selected.includes(row.id));
  assert.ok(cases.length>0,'Campaign selection must contain at least one known case');
  for(const item of cases) {
    const result=await page.evaluate(async ({item,backend,antialias})=>{
      const api=xenoCapture;
      if(item.freshRenderer){api.landmarks.dispose();api.view.dispose();api.view=api.createWorldRenderer({pixelRatio:1,antialias,backend});await api.view.ready;api.landmarks=api.createXenoscapeLandmarks(api.view.scene);}
      const {view,landmarks}=api,document=api.getCourse(item.course),compiled=api.compileCourse(document),simulation=api.createSimulation(compiled,{hz:66,trace:false});
      const route=document.design?.routes?.[0]?.stages;
      let reachedStage=null,targetStage=null;
      if(item.routeFraction&&route){const controller=api.createRoutePursuit(document,route,api.courseGuidanceOptions(document,route)),target=Math.floor(document.stages.length*item.routeFraction);
        const grand=api.isGrandRoute?.(document.id)||document.id==='open-valley-descent',budget=grand?66*240:6000;
        while(controller.stage<target&&!simulation.state.done&&!simulation.state.falls&&!simulation.state.invalid&&simulation.state.tick<budget)simulation.step(controller.input(simulation.state));
        reachedStage=controller.stage;targetStage=target;
        if(grand&&(reachedStage<target||simulation.state.falls||simulation.state.invalid))throw Error('Grand route capture failed to reach its authored stage '+target);
      }
      const sidecar=api.getXenoscapeCourseVisuals(document.id),region=sidecar?api.sampleXenoscapeRegion(sidecar,simulation.state.position,reachedStage===null?{}:{stageIndex:reachedStage}):null;
      let source=api.getXenoscapePreset(item.preset||region?.presetId||sidecar?.defaultPresetId||'classic');
      if(!item.preset&&region?.nextPresetId)source=api.blendXenoProfiles(source,api.getXenoscapePreset(region.nextPresetId),region.blend);
      if(!item.preset&&sidecar)source.seed=sidecar.seed;
      const profile=api.normaliseXenoProfile({...source,quality:item.quality,animationSpeed:0});
      for(const [path,value] of item.edits||[])api.setXenoValue(profile,path,value);
      api.validateXenoProfile(profile);
      if(item.isolation){profile.clouds.enabled=item.isolation==='clouds';profile.volume.enabled=item.isolation==='volume';profile.material.style=item.isolation==='material'?profile.material.style:'classic';profile.optics.bloom=profile.optics.darkBloom=profile.optics.distortion=0;}
      const quality=api.getXenoQuality(profile);view.load(compiled,document);landmarks.load(profile.enabled&&quality.enabled?sidecar?.landmarks||[]:[]);
      await view.setEnvironment(profile,{quality});await view.environmentReady;
      const state=simulation.state,position=state.position;
      const options={environmentTime:12,environmentQuality:quality,fov:90,effects:0,reducedMotion:true,pitch:-.12,atmosphere:true,
        ...(item.view==='overview'?{overview:true}:item.view==='scenic'?{spectator:{mode:'free',position:[position[0]+1150,position[1]+1050,position[2]+1850],yaw:.12,pitch:-.24,fov:80}}:{})};
      // A rider-relative elevated chase viewpoint exposes the surrounding
      // geometry without pretending to be a first-person play capture.
      if(item.view==='route-chase'){
        const yaw=state.yaw||0;
        options.spectator={mode:'orbit',yaw:yaw+.30,pitch:.43,distance:2250,
          target:[position[0]-Math.sin(yaw)*600,position[1]+220,position[2]-Math.cos(yaw)*600],fov:82};
      }
      if(item.camera)options.spectator={mode:'free',...item.camera};
      const durations=[];
      for(let frame=0;frame<6;frame++){const started=performance.now();view.render(state,options);landmarks.update(view.camera,quality);if(view.renderer.isWebGPUWorldDriver)await view.renderer.readyForReview();else view.renderer.getContext().finish();durations.push(performance.now()-started);}
      const stats=view.stats();return {preset:profile.id,profile,quality:quality.tier,activeBackend:stats.activeBackend,stats,landmarks:landmarks.stats(),tick:state.tick,reachedStage,targetStage,speed:Math.hypot(...state.velocity),falls:state.falls,region,camera:view.camera.position.toArray(),presentation:options,settleWallMs:durations};
    },{item,backend,antialias});
    assert.equal(result.activeBackend,backend,item.id+' backend remained active');
    assert.equal(result.falls,0,item.id+' sampled traversal remains on its physical route');
    assert.equal(result.stats.environment?.error,'',item.id+' effect pipeline');
    const image=item.id+'.png';await page.screenshot({path:path.join(directory,image)});
    const bytes=await readFile(path.join(directory,image));report.cases.push({...item,...result,image,imageSHA256:hash(bytes),imageBytes:bytes.length});
    await writeGallery();console.log('CAPTURE',item.id,result.activeBackend,result.quality,bytes.length+' bytes');
  }
  report.sourceAfter=await sourceSnapshot();report.status=report.sourceBefore.digest===report.sourceAfter.digest?'PASS':'MIXED_SOURCE';
  assert.equal(report.externalRequests.length,0,'The campaign uses only local packaged resources');
  assert.equal(report.errors.length,0,'No browser/shader errors during captures');
  await page.evaluate(()=>{xenoCapture.landmarks.dispose();xenoCapture.view.dispose();});
  report.completedAt=new Date().toISOString();await writeGallery();
  console.log('Xenoscape visual campaign',report.status,report.cases.length,'captures:',directory);
} catch(error) {
  report.status='FAIL';report.failure=error.stack||String(error);report.completedAt=new Date().toISOString();
  if(page)await page.screenshot({path:path.join(directory,'failure.png')}).catch(()=>{});
  await writeGallery();throw error;
} finally {await browser?.close();server.kill();}
