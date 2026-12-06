import {normaliseXenoProfile, blendXenoProfiles} from './xenofx-profile.mjs';
import {createXenoProfileStore} from './xenofx-store.mjs';
import {createXenoRuntime} from './xenofx-runtime.mjs';
import {createXenoEditor} from './xenofx-editor.mjs';
import {hashData} from './replay.mjs';
import {createXenoCompositionStore, sampleXenoComposition} from './xenoscape-composition.mjs';
import {createXenoscapeAuthoring} from './xenoscape-authoring.mjs';
import {buildXenoscapePath, xenoscapePathProgress} from './xenoscape-course-visuals.mjs';
/** Connect presentation state to a renderer without touching run identity. */
export function createXenoSession({container, world, presets, getPreset, getCourseVisuals, sampleRegion, backend = 'auto', onBackend, onDecorations = () => {}, getPresentationContext = () => null}) {
  const store = createXenoProfileStore(), compositionStore = createXenoCompositionStore(), saved = store.snapshot(), runtime = createXenoRuntime(saved.draft || getPreset('classic'));
  let currentCourse = null, courseHash = null, sidecar = null, composition = null, path = null, lastState = null, previewProgress = null, previewTime = null;
  let regionKey = '', lastRegionAt = -Infinity, lastStatsAt = -Infinity, profileEpoch = 0, editor, authoring;
  function invalidate(reason) { runtime.invalidate(reason); world.resetHistory?.(reason); }
  function authoredProfile(id) {const profile=getPreset(id);if(Number.isInteger(sidecar?.seed))profile.seed=sidecar.seed;return profile;}
  function apply(profile, {reason = 'preset', reset = true} = {}) {
    const normalized = runtime.setProfile(profile, {reset}); profileEpoch++;
    world.setEnvironment?.(normalized, {quality: runtime.quality(), continuous: !reset});
    if (reset) world.resetHistory?.(reason);
    const label = document.getElementById('xeno-active-label'); if (label) label.textContent = normalized.enabled ? normalized.name : 'Classic WebSurf';
    return normalized;
  }
  function followCourse() {
    regionKey = ''; previewProgress = null;
    const bound = courseHash && store.getBinding(courseHash), progress = path && lastState ? xenoscapePathProgress(path,lastState.position,{stageIndex:lastState.stage}) : 0;
    const profile = bound ? store.get(bound) : composition ? sampleXenoComposition(composition,progress).profile : authoredProfile(sidecar?.defaultPresetId || 'classic');
    apply(profile, {reason: 'course-environment'}); editor.setProfile(profile, {mode: 'course'});
  }
  editor = createXenoEditor({container, presets, store, backend, onBackend, onChange(profile, detail) { regionKey = ''; apply(profile, {reason: detail.reason}); },
    onFollowCourse: followCourse, course: () => currentCourse && ({id: currentCourse.id, hash: courseHash}), onBinding: () => {regionKey = '';}});
  authoring = createXenoscapeAuthoring({container,presets,profileStore:store,compositionStore,getPreset:authoredProfile,getProfile:()=>runtime.profile,
    getContext:()=>currentCourse&&({document:currentCourse,courseHash,sidecar,stageIndex:lastState?.stage||0}),
    onApply(value,{persist=false,progress=null}={}) {
      const result = persist ? compositionStore.save(value) : {composition:value}; composition=structuredClone(result.composition);
      store.clearBinding(courseHash);store.setMode('course');previewProgress=progress;previewTime=lastState?.time;
      onDecorations(composition.landmarks);regionKey='';lastRegionAt=-Infinity;
      const initial=sampleXenoComposition(composition,progress??(path&&lastState?xenoscapePathProgress(path,lastState.position,{stageIndex:lastState.stage}):0));
      apply(initial.profile,{reason:'composition'});editor.setProfile(initial.profile,{mode:'course'});editor.setRegion(initial.regionName);return result;
    },
    onRemove(hash) {const result=compositionStore.remove(hash);composition=null;onDecorations(sidecar?.landmarks||[]);store.clearBinding(hash);store.setMode('course');followCourse();return result;},
  });
  apply(runtime.profile);
  return {
    editor, runtime, authoring,
    loadCourse(document) {
      currentCourse = document; courseHash = hashData(document); sidecar = getCourseVisuals(document.id, {courseHash});composition=compositionStore.get(courseHash);path=sidecar||buildXenoscapePath(document);lastState=null;previewProgress=null;
      onDecorations(composition?.landmarks||sidecar?.landmarks || []); regionKey = ''; lastRegionAt = -Infinity;authoring.loadCourse();
      if (editor.mode === 'course') followCourse(); else apply(editor.profile, {reason: 'course-change'}); invalidate('course-change');
    },
    advance(now, state, options = {}) {
      runtime.advance(now, options);lastState=state;
      if(previewProgress!==null&&Number.isFinite(state.time)&&state.time!==previewTime)previewProgress=null;
      if (editor.mode === 'course' && (sidecar||composition) && !store.getBinding(courseHash) && now - lastRegionAt >= 200) {
        lastRegionAt = now;
        if(composition) {
          const progress=previewProgress??xenoscapePathProgress(path,state.position,{stageIndex:state.stage}),region=sampleXenoComposition(composition,progress);
          if(region.key!==regionKey) {regionKey=region.key;const blended=apply(region.profile,{reason:'regional-composition',reset:false});editor.setProfile(blended,{mode:'course',refresh:false});editor.setRegion(region.regionName);}
          return;
        }
        const region = sampleRegion(sidecar, state.position, {stageIndex: state.stage}), mix = Math.round((region.blend || 0) * 32) / 32, key = [region.presetId, region.nextPresetId, mix].join(':');
        if (key !== regionKey) {
          regionKey = key; const source = authoredProfile(region.presetId), next = region.nextPresetId ? authoredProfile(region.nextPresetId) : source;
          const blended = apply(mix ? blendXenoProfiles(source, next, mix) : normaliseXenoProfile(source), {reason: 'regional-transition', reset: false});
          editor.setProfile(blended, {mode: 'course', refresh: false}); editor.setRegion(region.regionName);
        }
      }
    },
    renderOptions: () => ({environmentTime: runtime.time, environmentQuality: runtime.quality(), environmentGeneration: runtime.generation}),
    observe(costMs, now, stats) {
      const measured = stats?.backend?.gpuTiming?.latest;
      const gpuCost = measured && Number.isFinite(measured.environmentAndPresentationMs) ? {ms: measured.environmentAndPresentationMs, serial: (stats.backendGeneration || 0) + ':' + measured.sample} : null;
      if (runtime.observeSubmission(costMs, now, gpuCost)) world.setEnvironment?.(runtime.profile, {quality: runtime.quality(), continuous: true});
      if (now - lastStatsAt < 500) return; lastStatsAt = now;
      const actual = stats?.activeBackend || stats?.actualBackend || 'webgl', requested = stats?.requestedBackend || backend;
      editor.setBackend(requested, 'Requested ' + requested + ' · active ' + actual.toUpperCase() + (stats?.backendReason ? ' · ' + stats.backendReason : '') + (stats?.environment?.error ? ' · FX fallback: ' + stats.environment.error : ''));
      const telemetry = document.getElementById('xeno-metric'); if (telemetry) telemetry.textContent = actual.toUpperCase() + ' · ' + runtime.quality().tier + (runtime.profile.enabled ? ' · ' + runtime.profile.name : ' · Classic');
      editor.setDiagnostics({course: {id: currentCourse?.id, hash: courseHash}, composition:composition&&{name:composition.name,regions:composition.regions.length,landmarks:composition.landmarks.length}, session:getPresentationContext(), backend: {requested, actual, fallback: stats?.backendReason || null}, environment: stats?.environment, timing: runtime.snapshot(), gpu: stats?.backend?.gpuTiming || {available: false}, presentation: 'Callback and submission counts do not measure physical display presentation.'});
    },
    setProfile(profile, {mode = 'global', persist = true} = {}) { const next = normaliseXenoProfile(profile); if (persist) store.select(next, mode); editor.setProfile(next, {mode}); apply(next); return next; }, invalidate,
    snapshot: () => ({...runtime.snapshot(), profile: structuredClone(runtime.profile), courseHash, courseId: currentCourse?.id, mode: editor.mode, profileEpoch, composition:composition&&{name:composition.name,regions:composition.regions.length,landmarks:composition.landmarks.length,previewProgress}}),
    dispose() { authoring.dispose();editor.dispose(); },
  };
}
