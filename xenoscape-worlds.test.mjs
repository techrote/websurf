import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {XENOSCAPE_PRESETS,XENOSCAPE_CATALOGUE,getXenoscapePreset} from './xenoscape-catalogue.mjs';
import {xenoscapeExpeditions,XENOSCAPE_EXPEDITION_IDS} from './xenoscape-expeditions.mjs';
import {XENOSCAPE_COURSE_VISUALS,getXenoscapeCourseVisuals,sampleXenoscapeRegion,xenoscapePathProgress,validateXenoscapeVisuals,buildXenoscapePath} from './xenoscape-course-visuals.mjs';
import {validateXenoProfile,blendXenoProfiles} from './xenofx-profile.mjs';
import {courses,getCourse,compileCourse} from './courses.mjs';
import {diagnoseCourse} from './map-schema.mjs';
import {hashData} from './replay.mjs';
import {createSimulation} from './simulation.mjs';

test('29 environmental compositions plus Classic validate and differ structurally',()=>{
  assert.equal(XENOSCAPE_PRESETS.length,30);assert.equal(XENOSCAPE_CATALOGUE.length,30);
  assert.equal(new Set(XENOSCAPE_PRESETS.map(p=>p.id)).size,30);
  const fingerprints=new Set();
  for(const source of XENOSCAPE_PRESETS) {
    const profile=validateXenoProfile(source),copy=getXenoscapePreset(profile.id);
    assert.equal(profile.id,source.id);assert.equal(profile.temporal.feedback,false,'feedback is opt-in for fast movement');
    assert.deepEqual(copy,source);copy.name='local copy';assert.notEqual(getXenoscapePreset(source.id).name,copy.name);
    fingerprints.add(JSON.stringify({sky:profile.sky.family,clouds:[profile.clouds.enabled,profile.clouds.density,profile.clouds.coverage,profile.clouds.scale,profile.clouds.size],
      volume:[profile.volume.enabled,profile.volume.source,profile.volume.secondary,profile.volume.quantization,profile.volume.warp,profile.volume.size],material:profile.material.style}));
  }
  assert.equal(fingerprints.size,30,'composition diversity includes geometry/field structure, not just color');
  assert.equal(new Set(XENOSCAPE_PRESETS.map(p=>p.sky.family)).size,6);
  assert.equal(new Set(XENOSCAPE_PRESETS.filter(p=>p.volume.enabled).map(p=>p.volume.source)).size,6);
  assert.equal(new Set(XENOSCAPE_PRESETS.map(p=>p.material.style)).size,10);
  assert.equal(new Set(XENOSCAPE_PRESETS.map(p=>p.material.pattern)).size,4,'four donor Noixtur channel families are authored');
  assert.equal(new Set(XENOSCAPE_PRESETS.map(p=>p.material.blend)).size,7,'material operators differ across environments');
  assert.equal(getXenoscapePreset('classic').enabled,false);
  assert.throws(()=>getXenoscapePreset('unknown'),/Unknown/);
});

test('Cell Membranes retains the donor artistic control values independently of quality',()=>{
  const clouds=getXenoscapePreset('cellular-heavens').clouds;
  for(const [key,value] of Object.entries({density:4,coverage:1,scale:5.85,altitude:.58,detail:0,windSpeed:.15,raySteps:16,lightSteps:1,shadowDark:20,sunIntensity:20,height:5,cacheResolution:128,cacheInterval:1,cacheSmooth:.95}))assert.equal(clouds[key],value,key);
});

test('authored sRGB colors enter the HDR contract as linear light',()=>{
  const horizon=getXenoscapePreset('digital-abyss').sky.horizon;
  assert.ok(Math.abs(horizon[1]-.04091519690685319)<1e-12,'#39 sRGB channel decodes before HDR synthesis');
  assert.ok(horizon[0]<.005&&horizon[2]<.07,'dark stellar palettes retain their intended radiance');
});

test('the original 34 course documents keep their accepted exact content and indices',()=>{
  const originals=courses.slice(0,34).map(c=>getCourse(c.id));
  assert.equal(createHash('sha256').update(JSON.stringify(originals)).digest('hex'),'8ad1284f28ac1a2c8e1e4c63cbf3eceff6820df50948588d78275155b216e5ea');
  assert.deepEqual(courses.slice(34).map(c=>c.id),XENOSCAPE_EXPEDITION_IDS);
});

test('all five predecessor expeditions retain their exact authored document hashes',()=>{
  const inherited={
    'cellular-descent':'5feb1f8fff8b701c99f963f09c29e34d528747bb6b21cfe65d78891f8ce21abb',
    'planetfall':'051550df739f5300346f88048f99faf7170f719c9990141eba61c437534aab89',
    'nebular-gorge':'1c81ab2da217c6b2f0f69d919dd5aea33d4183dcfb82a9c8754762875985145d',
    'infinite-cathedral':'851dfa12bed0f959e6e9c8418c041ce4cd7f0807d17d5809c06b1a75be83066b',
    'spectral-watershed':'65fdb37c459355404f5b33190dd625c92913ffc284ca1647fe43eaddd3f44913'
  };
  // Historical witness hashes refer to normalized course documents, not raw authoring inputs.
  for(const [id,expected] of Object.entries(inherited))assert.equal(createHash('sha256').update(JSON.stringify(getCourse(id))).digest('hex'),expected,id);
});

test('new route stage dimensions stay within the unchanged authoritative schema',()=>{
  for(const document of xenoscapeExpeditions.slice(5,10)){
    assert.equal(document.stages.length,18);
    for(const stage of document.stages){
      assert.ok(stage.slice(0,3).every(v=>Math.abs(v)<=12000),document.id+' origin');
      assert.ok(stage[4]>=200&&stage[4]<=5000,document.id+' stage length');
    }
    assert.ok(document.stages.reduce((s,v)=>s+v[4],0)>70000);
  }
});

test('fourteen expeditions use bounded ordinary geometry, downward grades and zero portals',()=>{
  assert.equal(xenoscapeExpeditions.length,14);
  assert.deepEqual(XENOSCAPE_EXPEDITION_IDS.slice(5),['abyssal-river','cellular-scar','prism-watershed','terminal-cathedral','cloudfall-expanse','open-valley-descent','amber-switchbacks','prismatic-longwater','celestial-escarpment']);
  for(const document of xenoscapeExpeditions) {
    const result=diagnoseCourse(document),compiled=compileCourse(document);
    assert.equal(result.valid,true,document.id+': '+result.errors.join('; '));
    assert.deepEqual(result.warnings,[],document.id+' geometry warnings');
    assert.equal(result.flow.portalLinks,0);assert.equal(result.flow.compiledPortalCount,0);
    assert.equal(result.flow.routes.length,1);assert.ok(result.flow.routes[0].authoredRampLength>50000);
    assert.ok(result.stats.triangles<(['open-valley-descent','amber-switchbacks','prismatic-longwater','celestial-escarpment'].includes(document.id)?5000:3000));assert.ok(result.stats.joinedSeams>=9);
    assert.equal(document.objects.length,0,'monumental visual landmarks are outside the collision document');
    assert.ok(document.stages.every((stage,index)=>!index||stage[1]<document.stages[index-1][1]));
    assert.ok(document.stageProperties.every(p=>p.drop>0&&p.linkMode==='physical'));
    assert.equal(compiled.objects.filter(o=>o.kind==='finish').length,1);
    assert.deepEqual(compiled,compileCourse(JSON.parse(JSON.stringify(document))));
  }
});

test('regional sidecars are content-bound, detached, bounded and presentation-only',()=>{
  for(const document of xenoscapeExpeditions) {
    const before=JSON.stringify(document),sidecar=getXenoscapeCourseVisuals(document.id,{courseHash:hashData(document)});
    validateXenoscapeVisuals(sidecar);assert.equal(sidecar.courseHash,hashData(document));
    assert.equal(getXenoscapeCourseVisuals(document.id,{courseHash:'different-course'}),null);
    assert.ok(sidecar.landmarks.length>=50&&sidecar.landmarks.length<=160);
    assert.ok(sidecar.landmarks.every(landmark=>landmark.colliding===false));
    sidecar.regions[0].name='changed';assert.notEqual(getXenoscapeCourseVisuals(document.id).regions[0].name,'changed');
    assert.equal(JSON.stringify(document),before);assert.equal(compiledVisualKinds(document).length,0);
  }
  function compiledVisualKinds(document){return compileCourse(document).objects.filter(object=>object.id?.includes('landmark'));}
  assert.equal(getXenoscapeCourseVisuals('training-ridge'),null);
  const bad=getXenoscapeCourseVisuals('planetfall');bad.landmarks[0].colliding=true;assert.throws(()=>validateXenoscapeVisuals(bad),/visual-only/);
});

test('regional document validation rejects malformed path and landmark associations',()=>{
  for(const mutate of [s=>s.path[0].position[0]=NaN,s=>s.path[2].distance=-1,s=>s.length=Infinity,s=>s.path=[],s=>s.regions[0].at=.1,
    s=>s.landmarks[0].regionId='missing',s=>s.landmarks[1].id=s.landmarks[0].id,s=>s.landmarks[0].emission=Infinity,s=>s.transitionWidth=1]) {
    const sidecar=getXenoscapeCourseVisuals('cellular-descent');mutate(sidecar);assert.throws(()=>validateXenoscapeVisuals(sidecar),/Xenoscape|landmark|Landmark/);
  }
  for(const summary of courses){const path=buildXenoscapePath(getCourse(summary.id));assert.ok(path.path.length>=2&&Number.isFinite(path.length)&&path.length>0);}
});

test('spatial progress follows world coordinates and regional transitions are continuous',()=>{
  for(const sidecar of Object.values(XENOSCAPE_COURSE_VISUALS)) {
    let previous=-1;
    for(const point of sidecar.path) {
      const progress=xenoscapePathProgress(sidecar,point.position,{stageIndex:point.stageIndex});
      assert.ok(progress+1e-10>=previous,'world-space route does not run backwards');previous=progress;
      assert.ok(progress>=0&&progress<=1);
    }
    assert.equal(sampleXenoscapeRegion(sidecar,null,{routeProgress:0}).presetId,sidecar.regions[0].presetId);
    assert.equal(sampleXenoscapeRegion(sidecar,null,{routeProgress:1}).presetId,sidecar.regions.at(-1).presetId);
    for(const region of sidecar.regions.slice(1)) {
      const a=sampleXenoscapeRegion(sidecar,null,{routeProgress:region.at-1e-7}),b=sampleXenoscapeRegion(sidecar,null,{routeProgress:region.at+1e-7});
      assert.equal(a.nextPresetId,region.presetId);assert.equal(b.nextPresetId,region.presetId);
      assert.ok(Math.abs(a.blend-b.blend)<.00001);assert.ok(Math.abs(a.blend-.5)<.00001);
      const profile=blendXenoProfiles(getXenoscapePreset(a.presetId),getXenoscapePreset(a.nextPresetId),a.blend);validateXenoProfile(profile);
    }
    assert.equal(xenoscapePathProgress(sidecar,[NaN,0,0]),0);
  }
});

test('catalogue sampling cannot change renderer-free simulation state or course identity',()=>{
  const document=getCourse('training-ridge'),identity=hashData(document),compiled=compileCourse(document);
  function run(withVisuals){const simulation=createSimulation(compiled,{hz:66});for(let tick=0;tick<240;tick++){
    if(withVisuals){const profile=getXenoscapePreset(XENOSCAPE_PRESETS[tick%25].id);validateXenoProfile(profile);for(const sidecar of Object.values(XENOSCAPE_COURSE_VISUALS))sampleXenoscapeRegion(sidecar,simulation.state.position);}
    simulation.step({strafe:tick%2?1:-1,yaw:.12});
  }return simulation.state;}
  assert.deepEqual(run(true),run(false));assert.equal(hashData(document),identity);
});

test('Open Valley admits the exact successful document and preserves all 44 predecessors',()=>{
 const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
 assert.equal(courses.length,48);
 assert.equal(hash(courses.slice(0,44).map(c=>getCourse(c.id))),'38c1fc88b63bd8409bc83c6826aa61b4c0f2cc7ce21e8f964fa077ca320d29f6');
 const doc=getCourse('open-valley-descent'),d=diagnoseCourse(doc);
 assert.equal(hash(doc),'20c69a6c7d6171e3351beab58cde84ac8f15f735e77f9aba1a5617197a33dfe7');
 assert.equal(doc.stages.length,58);assert.equal(d.stats.triangles,4224);assert.equal(d.stats.joinedSeams,57);
 const sidecar=getXenoscapeCourseVisuals(doc.id,{courseHash:hashData(doc)});
 assert.equal(sidecar.regions.length,7);assert.equal(sidecar.landmarks.length,113);
 assert.ok(sidecar.landmarks.every(l=>l.colliding===false));
 assert.ok(sidecar.length>227000);
});
