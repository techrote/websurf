import {courses, getCourse, compileCourse} from './courses.mjs';
import {courseFlowSummary} from './course-flow.mjs';
import {normalizeDocument} from './map-schema.mjs';
import {createSimulation, PHYSICS_VERSION} from './simulation.mjs';
import {createWorldRenderer} from './render-world.mjs';
import {createRunTracker, createRunStore, makeRunIdentity, formatTime, formatDuration, formatDelta} from './run-system.mjs';
import {GhostTrack, validateReplay, verifyReplayAsync, canonicalStringify} from './replay.mjs';
import {DEFAULT_SETTINGS, loadSettings, saveSettings, bindKey, movementInput, keyLabel} from './settings.mjs';
import {createRenderPacer, createFrameMeter, frameSource} from './frame-pacing.mjs';
import {summariseSamples} from './graphics-config.mjs';
import {CLASSIC_MOVEMENT,PROFILE_BOUNDS,isClassicMovement,validateMovementProfile,gameSimulationOptions} from './movement-profile.mjs';
import {createAudioFeedback} from './audio.mjs';
import {createPresentationBuffer} from './presentation.mjs';
import {stageTheatreReplay, makeReplayBundle} from './replay-session.mjs';
import {openCourseCollection} from './course-collection.mjs';
import {coursePayloadFromLocation, decodeCoursePayload, makeCourseLink} from './course-sharing.mjs';
import {makeStagePractice, cleanRunsAllowed} from './stage-practice.mjs';
import {createMovementFeedback} from './movement-feedback.mjs';
import {openAttemptLibrary, captureAttempt} from './attempt-library.mjs';
import {DEMONSTRATION_IDS} from './course-demonstration.mjs';
import {readRaceReplay, verifyRaceReplay} from './replay-race.mjs';
import {createXenoSession} from './xenofx-session.mjs';
import {distribution} from './xenofx-runtime.mjs';
import {createXenoscapeLandmarks} from './xenoscape-landmarks.mjs';
import {XENOSCAPE_PRESETS, getXenoscapePreset} from './xenoscape-catalogue.mjs';
import {getXenoscapeCourseVisuals, sampleXenoscapeRegion} from './xenoscape-course-visuals.mjs';

const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const loaded = loadSettings();
let settings = loaded.settings;
let activeMovement = validateMovementProfile(settings.movementProfile);
$('rate').value = String(settings.tickRate);
const startupAA = settings.antialias;
const requestedBackend = ['auto','webgl','webgpu'].includes(query.get('renderer')) ? query.get('renderer') : settings.rendererBackend;
const world = createWorldRenderer({container: $('world'), pixelRatio: settings.pixelRatio, resolutionScale: settings.resolutionScale, antialias: startupAA, backend: requestedBackend});
const decorations = createXenoscapeLandmarks(world.scene);
const audio = createAudioFeedback(settings);
const store = createRunStore();
const attemptLibrary = openAttemptLibrary();
let attemptMessage = 0, inspectingAttempt = false, pendingAttempt = Promise.resolve(null);
const pressed = new Set();
let documentMap, compiled, sim, run, identity, simOptions, ghostTrack = null;
let previousReplay = null, importedReplay = null, currentIndex = 0, customMap = null, customSource = 'Workshop';
let practiceBase = null;
let lookYaw = 0, lookPitch = 0, overview = false, rebinding = null;
let accumulator = 0, last = performance.now(), frameAverage = 16.67, tickAverage = 0;
let latestSplit = '', splitUntil = 0, resultShown = false, movementFeedback;
let renderStats = {}, frameSamples = [], simulationSamples = [], cpuFrameSamples = [], renderCpuSamples=[], renderCpuAverage=0;
let frameDistribution=summariseSamples([]),lastDistribution=-Infinity;
const renderPacer = createRenderPacer(), frameMeter = createFrameMeter(performance.now());
let rates = {callbackHz: 0, submissionHz: 0, tickHz: 0}, lastHUD = -Infinity;
let startupWarning = '';
let raceTarget = null, raceLoadController = null;
let runEpoch = 0, finishPanelDismissed = false, finishSoundPlayed = false;
let ghostImport = null, ghostImportGeneration = 0, ghostImportSettledGeneration = 0;
document.body.dataset.raceStatus = 'idle';
document.body.dataset.finishStatus = 'idle';
document.body.dataset.ghostImportStatus = 'idle';
let captureReady = false;
const presentation = createPresentationBuffer();
const isPlaying = () => captureReady && document.pointerLockElement === world.canvas && !document.hidden;
const notice = text => { $('notice').textContent = text || ''; };
const xeno = createXenoSession({container: $('xenofx-editor'), world, presets: XENOSCAPE_PRESETS,
  getPreset: getXenoscapePreset, getCourseVisuals: getXenoscapeCourseVisuals, sampleRegion: sampleXenoscapeRegion,
  backend: requestedBackend, onDecorations: descriptors => decorations.load(descriptors),
  getPresentationContext: () => ({physics:PHYSICS_VERSION,simulationHz:identity?.hz,pacing:{...rates,fpsLimit:settings.fpsLimit,scheduler:settings.frameScheduler},cpuCallbackWorkMs:distribution(cpuFrameSamples),simulationTickWorkMs:distribution(simulationSamples),settings:{pixelRatio:settings.pixelRatio,antialias:settings.antialias,fov:settings.fov,sensitivity:settings.sensitivity,reducedMotion:settings.reducedMotion,interpolateMovement:settings.interpolateMovement},runStatus:run?.snapshot().status}),
  onBackend: async mode => { pause('Renderer changed during the run'); settings.rendererBackend = mode; preferencesChanged(); xeno.invalidate('renderer-switch'); const result = await world.setBackend(mode); updateContextStatus(); return {reason: result.backendReason || ('Active renderer: ' + result.activeBackend)}; }});
if (query.has('environment')) { const selected = getXenoscapePreset(query.get('environment')); if (selected) xeno.setProfile(selected, {persist: false}); }
if (query.has('quality')) { const profile = xeno.editor.profile; profile.quality = query.get('quality'); xeno.setProfile(profile, {persist: false}); }
$('open-xenofx').onclick = () => { $('xenofx-panel').open = true; $('xenofx-panel').scrollIntoView({block: 'start', behavior: settings.reducedMotion ? 'instant' : 'smooth'}); };

function attemptStatus(text) {
  for (const id of ['attempt-status', 'result-attempt-status']) $(id).textContent = text;
}

// Snapshot synchronously at a run boundary; persistence never reads a later
// simulation or holds the fixed-tick loop while IndexedDB finishes its write.
function keepAttempt({label = 'Latest attempt', replay = null} = {}) {
  if (!run?.ticks) return Promise.resolve(null);
  const token = ++attemptMessage;
  let captured;
  try {
    captured = captureAttempt({course: documentMap, replay: replay || JSON.parse(run.exportReplay()), run: run.snapshot(), label: documentMap.name + ' / ' + label});
  } catch (error) {
    attemptStatus('Attempt could not be kept: ' + error.message);
    return Promise.resolve({ok: false, warning: error.message});
  }
  attemptStatus('Keeping this attempt…');
  pendingAttempt = attemptLibrary.then(library => library.put(captured)).catch(error => ({ok: false, warning: 'Attempt storage failed: ' + error.message})).then(saved => {
    if (token === attemptMessage) attemptStatus(saved.warning || (saved.recordingStored ? 'Recent attempt kept. Open Replay Theatre to revisit the line.' : 'Attempt summary kept; export the current inputs to retain its recording.'));
    return saved;
  });
  return pendingAttempt;
}

function download(name, contents, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([contents], {type}));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function populateCourses() {
  $('course').replaceChildren();
  for (const [label, predicate] of [
    ['Physical flow / recommended', c => !c.portalArchive && !c.legacy && c.mode !== 'lab'],
    ['Original physical references', c => !c.portalArchive && c.legacy && c.mode !== 'lab'],
    ['Experimental LAB / assisted', c => !c.portalArchive && c.mode === 'lab'],
    ['Portal archive / historical layouts', c => c.portalArchive]
  ]) {
    const group = document.createElement('optgroup'); group.label = label;
    for (const c of courses.filter(predicate)) group.append(new Option(c.name + (c.portalArchive ? ' · portals' : ''), String(c.index)));
    $('course').append(group);
  }
  if (customMap) $('course').append(new Option(customSource + ' / ' + (customMap.name || 'Custom course'), 'custom'));
  $('catalog-count').textContent = courses.length + ' courses + Workshop';
}

function updateMetadata() {
  const metadata = currentIndex === 'custom' ? documentMap : courses[currentIndex];
  $('caption-name').textContent = metadata.name || 'Workshop course';
  $('course-caption').querySelector('.eyebrow').textContent = documentMap.runPolicy === 'practice' ? 'SECTION PRACTICE / ASSISTED' : compiled.mode === 'lab' ? 'EXPERIMENTAL LAB / ASSISTED' : currentIndex === 'custom' ? customSource.toUpperCase() + ' / CUSTOM COURSE' : metadata.portalArchive ? 'PORTAL ARCHIVE / HISTORICAL LINE' : metadata.legacy ? 'ORIGINAL / REFERENCE COURSE' : 'SURF RENAISSANCE / PHYSICAL LINE';
  $('course-description').textContent = metadata.description || 'Your course, compiled from the same bounded geometry used in the Workshop.';
  $('course-info').replaceChildren();
  const difficulty = metadata.difficulty || {}, flow=courseFlowSummary(documentMap);
  const tags = [difficulty.label || 'Custom', documentMap.stages.length + ' stages', flow.portalFree?'No portals':flow.portalLinks+' portal links'+(flow.freePortals?' + '+flow.freePortals+' standalone':''),
    difficulty.precision ? 'Precision ' + difficulty.precision + '/5' : '',
    documentMap.runPolicy === 'practice' ? 'Practice · no clean PB' : compiled.mode === 'lab' ? 'LAB · no clean PB' : 'Local clean-run PB'];
  for (const text of tags.filter(Boolean)) {
    const tag = document.createElement('span'); tag.textContent = text;
    tag.title = 'Difficulty is authored intent, not a proof of human skill requirement.';
    if (text.startsWith('LAB')) tag.className = 'lab-tag';
    $('course-info').append(tag);
  }
  $('menu-title').textContent = 'Find your flow.';
  $('menu-description').textContent = metadata.challenge || 'Follow the face. Carry your momentum. Chase your own line.';
  $('course').value = String(currentIndex);
  const practiceSource = practiceBase?.course || documentMap;
  const selectedStage = documentMap.practice?.stage || 0;
  $('practice-stage').replaceChildren(...practiceSource.stages.map((_, i) => new Option('Stage ' + (i + 1), String(i))));
  $('practice-stage').value = String(Math.min(selectedStage, practiceSource.stages.length - 1));
  $('practice-speed').value = String(documentMap.practice?.speed ?? practiceSource.launch ?? 650);
  $('practice-face').value = String(documentMap.practice?.side ?? 1);
  $('return-course').hidden = !practiceBase;
  $('edit-course').textContent = practiceBase ? 'Edit full course ↗' : 'Edit this course ↗';
  updateExampleLink();
}

function updateExampleLink() {
  const link = $('watch-example');
  link.hidden = !isClassicMovement(activeMovement) || currentIndex === 'custom' || !DEMONSTRATION_IDS.includes(documentMap.id);
  link.href = 'replay-theatre.html?example=' + encodeURIComponent(documentMap.id) + '&hz=' + $('rate').value;
}

function chooseGhost() {
  ghostTrack = null;
  const selected = $('ghost').value;
  if (raceTarget && raceTarget.identity.key === identity.key && !$('ghost').querySelector('option[value="target"]')) $('ghost').append(new Option('Target line / verified', 'target'));
  const replay = selected === 'imported' ? importedReplay : selected === 'previous' ? previousReplay : selected === 'pb' ? store.getReplay(identity) : null;
  if (selected === 'target' && raceTarget?.identity.key === identity.key) ghostTrack = raceTarget.ghost;
  else if (replay) {
    try { ghostTrack = new GhostTrack(replay, identity); }
    catch (error) { notice('Ghost unavailable: ' + error.message); }
  }
  $('ghost-status').textContent = ghostTrack ? (selected === 'target' ? 'Target · ' + raceTarget.status : (selected === 'pb' ? 'PB' : selected === 'previous' ? 'Previous' : 'Imported') + ' ghost') : selected === 'off' ? 'Ghost off' : 'No compatible ghost yet';
  $('watch-pb').disabled = !store.getReplay(identity);
}

function removeRaceTarget({hide = true} = {}) {
  raceTarget = null;
  const selected = $('ghost').value === 'target';
  $('ghost').querySelector('option[value="target"]')?.remove();
  if (selected) $('ghost').value = settings.ghost;
  if (hide) $('target-line').hidden = true;
  if (document.body.dataset.raceStatus !== 'idle') document.body.dataset.raceStatus = 'removed';
  if (identity) chooseGhost();
}

function cancelRaceTarget() {
  if (!raceLoadController) return;
  raceLoadController.abort(); $('cancel-target').disabled = true;
  $('target-description').textContent = 'Cancelling target verification. A fresh course will remain available.';
}

async function loadRaceTarget() {
  const controller = new AbortController(); raceLoadController = controller;
  document.body.dataset.raceStatus = 'loading';
  $('target-line').hidden = false; $('target-label').textContent = 'Loading target line';
  $('target-description').textContent = 'Reading the exact course and recorded inputs.';
  $('cancel-target').hidden = false; $('cancel-target').disabled = false; $('remove-target').hidden = true;
  for (const id of ['course', 'rate', 'ghost']) $(id).disabled = true;
  try {
    const aborted = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve({ok:false, cancelled:true, reason:'Target-line loading cancelled.'}), {once:true}));
    const read = await Promise.race([readRaceReplay({search: location.search, loadAttempt: async id => (await attemptLibrary).get(id)}), aborted]);
    if (!read.ok) throw Error(read.reason);
    document.body.dataset.raceStatus = 'verifying';
    $('target-label').textContent = 'Checking target inputs'; $('target-progress').hidden = false;
    const checked = await verifyRaceReplay(read.handoff, {numericRuntime: navigator.userAgent, signal: controller.signal,
      onProgress: ({tick, total}) => { if (controller.signal.aborted) return; $('target-progress').max = Math.max(1,total); $('target-progress').value = tick; $('target-description').textContent = 'Replaying ' + tick.toLocaleString() + ' / ' + total.toLocaleString() + ' ticks. You can cancel this check.'; }});
    if (!checked.ok || controller.signal.aborted) throw Error(checked.reason || 'Target-line verification cancelled.');
    raceTarget = checked.target;
    $('target-label').textContent = 'Race a verified line';
    $('target-description').textContent = raceTarget.description + ' · ' + raceTarget.hz + ' Hz. This optional ghost does not change your own run eligibility.';
    document.body.dataset.raceStatus = 'ready';
    return raceTarget;
  } catch (error) {
    raceTarget = null; document.body.dataset.raceStatus = controller.signal.aborted ? 'cancelled' : 'rejected';
    $('target-label').textContent = controller.signal.aborted ? 'Target check cancelled' : 'Target unavailable';
    $('target-description').textContent = error.message + ' Training Ridge is ready below.';
    return null;
  } finally {
    raceLoadController = null; $('target-progress').hidden = true; $('cancel-target').hidden = true; $('remove-target').hidden = false;
    for (const id of ['course', 'rate', 'ghost']) $(id).disabled = false;
  }
}

function prepareRun() {
  run?.cancelVerification('A new run was prepared');
  runEpoch++;
  simOptions = gameSimulationOptions(compiled,Number($('rate').value),activeMovement);
  sim = createSimulation(compiled, simOptions);
  movementFeedback = createMovementFeedback({hz: simOptions.hz}); movementFeedback.reset(sim.state);
  // Conservative numeric-runtime partition. A browser identifier is not proof of
  // equivalence; every clean finish and imported ghost still verifies its inputs.
  identity = makeRunIdentity({course: documentMap, courseId: documentMap.id || 'workshop', physicsVersion: PHYSICS_VERSION, hz: simOptions.hz, settings: {...simOptions, numericRuntime: navigator.userAgent}});
  // Capture this recording's world/options before another selection can replace them.
  const verificationWorld = compiled, verificationOptions = {...simOptions};
  run = createRunTracker({identity, store, simulationFactory: () => createSimulation(verificationWorld, verificationOptions), ranked: cleanRunsAllowed(documentMap), verificationMode: 'async'});
  run.reset(sim.state);
  if (documentMap.runPolicy === 'practice') run.assist('Section practice start');
  presentation.reset(sim.state);
  xeno.invalidate('new-run');
  lookYaw = sim.state.yaw; lookPitch = sim.state.pitch;
  accumulator = 0; latestSplit = ''; resultShown = false; finishPanelDismissed = false; finishSoundPlayed = false;
  document.body.dataset.finishStatus = 'idle'; $('finish-verification').hidden = true;
  document.body.dataset.ghostImportStatus = 'idle'; $('ghost-import-check').hidden = true;
  $('view-result').hidden = true;
  $('results').hidden = true; $('menu').hidden = false;
  $('play').disabled = false; $('play').textContent = 'Ride the line ↗';
  $('split-toast').classList.remove('visible');
  chooseGhost();
  updateHUD();
}

function selectCourse(index, {practice = false, exactDocument = null, preserveTarget = false} = {}) {
  run?.cancelVerification('Course changed before verification completed');
  cancelGhostImport('Course changed');
  keepAttempt({label: 'Previous line'});
  pressed.clear();
  if (!preserveTarget) removeRaceTarget();
  if (!practice) { if (practiceBase) clearPracticeRequest(); practiceBase = null; }
  currentIndex = index === 'custom' ? 'custom' : Number.isInteger(index) ? index : Number(index);
  // Verified portable targets retain their original optional fields. Adding
  // normalisation defaults here would change their established course identity.
  documentMap = exactDocument ? structuredClone(exactDocument) : currentIndex === 'custom' ? customSource === 'Target line' ? structuredClone(customMap) : normalizeDocument(customMap) : getCourse(currentIndex);
  compiled = compileCourse(documentMap);
  previousReplay = null; importedReplay = null; overview = false;
  const importedOption = $('ghost').querySelector('option[value="imported"]'); importedOption?.remove();
  $('ghost').value = settings.ghost;
  world.load(compiled, currentIndex === 'custom' ? documentMap : courses[currentIndex]);
  xeno.loadCourse(documentMap);
  prepareRun(); updateMetadata();
  $('overview').textContent = 'Course overview';
  if (run.storageWarning) notice(run.storageWarning);
  else notice(compiled.mode === 'lab' ? 'LAB course: experimental movement is always assisted.' : '');
  world.render(sim.state, renderOptions());
}

function reset() {
  if (!sim) return;
  runEpoch++;
  run.cancelVerification('Restarted before verification completed');
  cancelGhostImport('Run restarted');
  if (run.ticks) {
    try { previousReplay = JSON.parse(run.exportReplay()); }
    catch { previousReplay = null; }
    keepAttempt({label: 'Before restart', replay: previousReplay});
  }
  sim.reset(); run.reset(sim.state);
  movementFeedback.reset(sim.state);
  if (documentMap.runPolicy === 'practice') run.assist('Section practice start');
  presentation.reset(sim.state);
  xeno.invalidate('respawn');
  lookYaw = sim.state.yaw; lookPitch = sim.state.pitch;
  accumulator = 0; resultShown = false; latestSplit = ''; overview = false; finishPanelDismissed = false; finishSoundPlayed = false;
  document.body.dataset.finishStatus = 'idle'; $('finish-verification').hidden = true;
  $('view-result').hidden = true;
  $('results').hidden = true; $('menu').hidden = false;
  $('play').textContent = 'Ride the line ↗'; $('menu-title').textContent = 'Find your flow.';
  $('overview').textContent = 'Course overview'; $('split-toast').classList.remove('visible');
  chooseGhost(); updateHUD();
}

async function play() {
  if (sim.state.done) reset();
  cancelGhostImport('A new ride started');
  overview = false; $('overview').textContent = 'Course overview';
  captureReady = false;
  try {
    await audio.unlock();
    await world.canvas.requestPointerLock();
  } catch (error) {
    captureReady = false;
    notice('Mouse capture was not granted. Click Ride the line again, or check this browser’s pointer-lock permission.');
  }
}

function pause(reason = 'Paused during the run') {
  captureReady = false;
  pressed.clear(); accumulator = 0; run?.pause(reason); audio.pause();
  if (document.pointerLockElement === world.canvas) document.exitPointerLock();
  document.body.classList.remove('riding');
  if (sim?.state.tick && !sim.state.done) {
    $('menu-title').textContent = 'Take a breath.';
    $('play').textContent = 'Continue · assisted ↗';
    notice('This run is paused and assisted. Restart for a clean attempt.');
  }
}

function finishRun() {
  const tracker = run, epoch = runEpoch;
  captureReady = false; pressed.clear(); accumulator = 0;
  document.body.classList.remove('riding');
  if (document.pointerLockElement === world.canvas) document.exitPointerLock();
  audio.event('finish'); audio.pause(); finishSoundPlayed = true;
  $('view-result').hidden = false;
  if (!tracker.verifying) { showResults(); return; }
  document.body.dataset.finishStatus = 'verifying';
  $('results').hidden = false; $('menu').hidden = true;
  $('result-kind').textContent = 'FINISH / CHECKING INPUTS';
  $('result-title').textContent = 'Line complete.';
  $('result-time').textContent = formatDuration(tracker.ticks / identity.hz);
  $('result-description').textContent = 'Checking the recorded inputs before this finish can become a clean personal best. You can export the recording or cancel the check.';
  $('result-stats').replaceChildren(); $('split-list').replaceChildren(); $('loss-summary').textContent = '';
  $('result-attempt-status').textContent = 'Your complete input recording is available to export.';
  $('finish-verification').hidden = false; $('cancel-finish-check').disabled = false;
  drawSpeedChart(tracker.speedTrace); updateFinishProgress();
  keepAttempt({label:'Finished line / verification pending'});
  void tracker.whenVerified().then(() => {
    if (run !== tracker || runEpoch !== epoch) return;
    showResults(); updateHUD();
  });
}

function updateFinishProgress() {
  if (!run?.verifying) return;
  const progress = run.verificationProgress || {tick:0,total:run.ticks};
  $('finish-progress').max = Math.max(1,progress.total); $('finish-progress').value = progress.tick;
  $('finish-progress-label').textContent = 'Checking ' + progress.tick.toLocaleString() + ' / ' + progress.total.toLocaleString() + ' ticks';
}

function cancelFinishCheck() {
  if (run?.cancelVerification('Cancelled by the player; the recording remains available to export')) {
    showResults(); updateHUD();
  }
}

function showResults() {
  if (resultShown || !run.result) return;
  resultShown = true; const r = run.result;
  document.body.dataset.finishStatus = r.clean ? 'verified' : r.status === 'invalid' ? 'invalid' : 'assisted';
  $('finish-verification').hidden = true;
  keepAttempt({label: 'Finished line'});
  if (document.pointerLockElement === world.canvas) document.exitPointerLock();
  if (r.newBest || !finishSoundPlayed) audio.event(r.newBest ? 'pb' : 'finish'); audio.pause();
  $('results').hidden = finishPanelDismissed; $('menu').hidden = !finishPanelDismissed;
  $('result-kind').textContent = r.verification?.cancelled ? 'FINISH / VERIFICATION CANCELLED' : r.newBest ? 'PERSONAL BEST / VERIFIED' : r.clean ? 'CLEAN FINISH / VERIFIED' : r.status === 'invalid' ? 'INVALID RUN / PRACTICE' : 'ASSISTED FINISH / PRACTICE';
  $('result-title').textContent = r.newBest ? 'Your new line.' : 'Line complete.';
  $('result-time').textContent = formatDuration(r.time);
  $('result-description').textContent = r.clean ? 'Input replay matched the authoritative simulation. ' + (r.newBest ? 'This is your fastest compatible clean run.' : 'Keep your momentum and chase the next split.') : (r.reason || 'Practice runs are kept separate from clean personal bests.');
  if (!r.durable && r.clean) $('result-description').textContent += ' Browser storage is unavailable; export this replay to keep it.';
  $('result-stats').replaceChildren();
  for (const [label, value] of [['Peak speed', Math.round(r.maxSpeed) + ' u/s'], ['Falls', r.falls], ['PB delta', formatDelta(r.delta)]]) {
    const item = document.createElement('span'); item.textContent = label; const valueNode = document.createElement('b'); valueNode.textContent = String(value); item.append(valueNode); $('result-stats').append(item);
  }
  $('split-list').replaceChildren();
  for (const split of r.splits) {
    const row = document.createElement('div'); row.className = 'split-row';
    for (const [i, text] of [split.label, formatTime(split.time), formatDelta(split.delta)].entries()) {
      const cell = document.createElement('span'); cell.textContent = text; if (i === 2) cell.className = 'delta' + (split.delta > 0 ? ' behind' : ''); row.append(cell);
    }
    $('split-list').append(row);
  }
  $('loss-summary').textContent = r.losses.length ? r.losses.length + ' substantial speed losses recorded. First at ' + formatDuration(r.losses[0].tick / identity.hz, 2) + ' (' + r.losses[0].contact.toLowerCase() + ').' : 'A continuous line: no large single-tick horizontal speed losses.';
  drawSpeedChart(r.speedTrace);
  previousReplay = run.replay;
}

function drawSpeedChart(data = []) {
  const canvas = $('speed-chart'), w = Math.max(200, canvas.clientWidth), h = 105, scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * scale; canvas.height = h * scale;
  const context = canvas.getContext('2d'); context.scale(scale, scale);
  context.font = '9px system-ui'; context.fillStyle = '#a3b6c1'; context.fillText('HORIZONTAL SPEED / u/s', 0, 10);
  if (data.length < 2) return;
  const maxSpeed = Math.max(1, ...data.map(p => p[1])), duration = Math.max(.01, data.at(-1)[0]);
  context.strokeStyle = '#adcbd51f'; context.lineWidth = 1;
  for (let y = 30; y <= 90; y += 30) { context.beginPath(); context.moveTo(0, y); context.lineTo(w, y); context.stroke(); }
  context.beginPath(); data.forEach(([t, s], i) => { const x = t / duration * (w - 4), y = 93 - s / maxSpeed * 70; i ? context.lineTo(x, y) : context.moveTo(x, y); });
  context.strokeStyle = '#a8e4d8'; context.lineWidth = 1.8; context.stroke();
  context.fillText(Math.round(maxSpeed) + ' peak', w - 70, 10); context.fillText(formatDuration(duration, 2), w - 55, 104);
}

function tick(explicitInput) {
  if (sim.state.done) return;
  const input = explicitInput || movementInput(pressed, settings, lookYaw, lookPitch);
  const started = performance.now(); sim.step(input);
  presentation.advance(sim.state);
  movementFeedback.update(sim.state);
  const elapsed = performance.now() - started;
  tickAverage = tickAverage * .94 + elapsed * .06;
  simulationSamples.push(elapsed); if (simulationSamples.length > 1200) simulationSamples.shift();
  run.update(input, sim.state);
  lookYaw = sim.state.yaw; lookPitch = sim.state.pitch;
  for (const event of sim.state.events) {
    if (['boost', 'teleport', 'checkpoint', 'split'].includes(event.type)) audio.event(event.type);
    if (['teleport', 'recover', 'respawn', 'fall'].includes(event.type)) xeno.invalidate(event.type);
  }
  const split = run.snapshot().lastSplit;
  if (split && split.id !== latestSplit) {
    latestSplit = split.id; splitUntil = performance.now() + 3200;
    $('split-toast').textContent = split.label + ' / ' + formatDuration(split.time) + (split.delta !== null ? ' / ' + formatDelta(split.delta) : '');
    $('split-toast').classList.add('visible');
  }
  if (sim.state.done) finishRun();
}

function updateHUD() {
  if (!run) return;
  const r = run.snapshot(), state = sim.state, feedback = movementFeedback.snapshot(), speed = Math.hypot(state.velocity[0], state.velocity[2]);
  $('time').textContent = formatTime(r.time);
  $('run-state').textContent = r.status === 'running' ? 'CLEAN RUN' : r.verifying ? 'CHECKING REPLAY' : r.status.toUpperCase();
  $('run-state').className = 'status-badge ' + r.status;
  $('inspect-attempt').disabled = !run.ticks || inspectingAttempt;
  $('pb').textContent = (r.best ? 'PB ' + formatTime(r.best.ticks / identity.hz) + ' / ' + identity.hz + ' Hz' : 'Personal best — / ' + identity.hz + ' Hz') + (identity.movementProfile?' · Custom':'');
  $('speed').textContent = Math.round(speed); $('speed-fill').style.width = Math.min(100, speed / 28) + '%';
  $('speed-gain').textContent = isPlaying() && feedback.trend !== 'steady' ? (feedback.delta > 0 ? '+' : '−') + Math.abs(feedback.delta).toFixed(0) : '';
  $('speed-gain').className = feedback.trend;
  $('speed-gain').title = 'Horizontal speed change over ' + feedback.deltaSeconds.toFixed(2) + ' seconds';
  $('contact').textContent = feedback.contactGlyph + ' ' + feedback.contactLabel; $('surface').textContent = feedback.surfaceLabel;
  const eventLabel = feedback.event && !['split', 'checkpoint'].includes(feedback.event.type) ? feedback.event.label : '';
  if ($('movement-event').textContent !== eventLabel) $('movement-event').textContent = eventLabel;
  $('route-progress').textContent = r.splits.length + ' splits' + (r.assists ? ' · assisted' : '');
  $('run-counts').textContent = state.falls + ' falls · ' + state.teleports + ' teleports';
  $('frame-metric').textContent = frameAverage.toFixed(1) + ' ms / callback';
  $('pacing-metric').textContent = rates.callbackHz.toFixed(0) + ' callbacks/s · ' + rates.submissionHz.toFixed(0) + ' submissions/s · ' + rates.tickHz.toFixed(0) + ' ticks/s';
  $('sim-metric').textContent = tickAverage.toFixed(3) + ' ms / tick';
  if(performance.now()-lastDistribution>=1000){lastDistribution=performance.now();frameDistribution=summariseSamples(frameSamples);}
  $('frame-distribution').textContent=frameDistribution.count?frameDistribution.p50.toFixed(1)+' / '+frameDistribution.p95.toFixed(1)+' ms callback p50/p95':'— callback p50/p95';
  $('submit-metric').textContent=renderCpuAverage.toFixed(2)+' CPU ms / submission';
  $('resolution-metric').textContent=(renderStats.bufferWidth||'—')+' × '+(renderStats.bufferHeight||'—')+' · '+identity.hz+' Hz · '+(identity.movementProfile?'Custom':'Classic');
  $('dof-status').textContent=renderStats.dof?.reason||'Off';
  $('geometry-metric').textContent = (state.metrics.candidates || 0) + ' candidates · ' + (renderStats.calls || 0) + ' draws';
  updateFinishProgress();
  if (performance.now() > splitUntil) $('split-toast').classList.remove('visible');
}

function renderOptions(renderTick = sim.state.tick) {
  return {yaw: lookYaw, pitch: lookPitch, fov: settings.fov, effects: settings.effects, reducedMotion: settings.reducedMotion,
    cameraHeightOffset: settings.cameraHeightOffset, fogStrength: settings.fogStrength,
    dofEnabled:settings.dofEnabled,dofFocus:settings.dofFocus,dofStrength:settings.dofStrength,dofQuality:settings.dofQuality,
    ghost: ghostTrack?.atTick(renderTick), routes: $('routes').checked, overview, ...xeno.renderOptions()};
}

function scheduleFrame() {
  // Timer mode experiments with submission cadence, not actual scanout.
  // Only one callback is outstanding; hidden/paused tabs return to RAF.
  if (frameSource(settings.frameScheduler, isPlaying() && !sim.state.done, document.hidden) === 'timer') {
    setTimeout(() => frame(performance.now()), 4);
  } else requestAnimationFrame(frame);
}

function frame(now) {
  const cpuStarted = performance.now();
  // RAF timestamps may briefly precede a timer timestamp when modes switch.
  now = Math.max(now, last);
  scheduleFrame();
  const elapsed = Math.max(0, (now - last) / 1000); last = now;
  if (elapsed < .5) { frameAverage = frameAverage * .95 + elapsed * 1000 * .05; frameSamples.push(elapsed * 1000); if (frameSamples.length > 240) frameSamples.shift(); }
  let steps = 0;
  if (isPlaying() && !sim.state.done) {
    if (elapsed > .25) run.pause('Frame backlog exceeded 250 ms');
    accumulator += Math.min(.25, elapsed);
    const dt = 1 / identity.hz;
    while (accumulator >= dt && steps < 16 && !sim.state.done) { tick(); accumulator -= dt; steps++; }
    if (accumulator >= dt) { run.pause('Simulation catch-up budget exhausted'); accumulator = 0; }
  } else accumulator = 0;
  audio.update(sim.state, isPlaying() && !sim.state.done);
  xeno.advance(now, sim.state, {hidden: document.hidden, reducedMotion: settings.reducedMotion});
  const requestedRender = !document.hidden && renderPacer.shouldRender(now, settings.fpsLimit);
  let submitted = false;
  if (requestedRender) {
    const view = presentation.sample(accumulator * identity.hz, settings.interpolateMovement !== false && isPlaying() && !sim.state.done);
    const drawStarted = performance.now();
    decorations.update(world.camera, xeno.runtime.quality());
    const startRender = performance.now();
    const submission = world.render(view, renderOptions(view.fractionalTick)); submitted = submission?.submitted !== false; renderStats = world.stats();
    const cpuMs = performance.now() - startRender; renderCpuSamples.push(cpuMs); if (renderCpuSamples.length > 240) renderCpuSamples.shift();
    renderCpuAverage = renderCpuAverage * .95 + cpuMs * .05;
    xeno.observe(performance.now() - drawStarted, now, renderStats);
    window.__websurfRendered = {...renderStats, camera: world.camera.position.toArray()};
  }
  rates = frameMeter.observe(now, submitted, steps);
  if (now - lastHUD >= 50) { lastHUD = now; updateHUD(); }
  cpuFrameSamples.push(performance.now()-cpuStarted);if(cpuFrameSamples.length>1200)cpuFrameSamples.shift();
}

function preferencesChanged() {
  const saved = saveSettings(settings); settings = saved.settings;
  document.documentElement.style.setProperty('--hud-scale', settings.hudScale);
  document.body.classList.toggle('reduced-motion', settings.reducedMotion);
  world.setResolutionSettings(settings.pixelRatio,settings.resolutionScale); audio.setOptions(settings);
  $('telemetry').hidden=!settings.showTelemetry;
  updateContextStatus();
  if (saved.warning) notice(saved.warning);
}

function updateContextStatus() {
  const stats = world.stats();
  const actual = world.renderer?.getContext?.()?.getContextAttributes?.()?.antialias;
  $('context-status').textContent = (stats.activeBackend || 'webgl').toUpperCase() + ' · antialiasing: ' + (stats.activeBackend === 'webgpu' ? (stats.backend?.antialiasMethod || 'off') + ' · 1 geometry sample' : actual == null ? 'unknown' : actual ? 'MSAA on' : 'off') +
    (settings.antialias !== startupAA ? ' · preference changed; reload to apply' : '');
}
function displayPreferences() {
  for (const key of ['sensitivity', 'fov', 'effects', 'hudScale', 'pixelRatio', 'resolutionScale', 'dofFocus', 'dofStrength', 'cameraHeightOffset', 'fogStrength', 'volume', 'windVolume', 'contactVolume', 'eventVolume']) {
    $(key).value = settings[key]; $(key + '-value').textContent = key === 'sensitivity' ? (settings[key] * 1000).toFixed(1) : settings[key];
    $(key).oninput = () => { settings[key] = Number($(key).value); $(key + '-value').textContent = key === 'sensitivity' ? (settings[key] * 1000).toFixed(1) : settings[key]; preferencesChanged(); };
  }
  $('fpsLimit').value = String(settings.fpsLimit);
  $('fpsLimit').onchange = () => { settings.fpsLimit = Number($('fpsLimit').value); preferencesChanged(); };
  $('dofQuality').value=settings.dofQuality;
  $('dofQuality').onchange=()=>{settings.dofQuality=$('dofQuality').value;preferencesChanged();};
  $('frameScheduler').value = settings.frameScheduler;
  $('frameScheduler').onchange = () => { settings.frameScheduler = $('frameScheduler').value; preferencesChanged(); };
  $('reset-graphics').onclick = () => {
    for (const key of ['fpsLimit','frameScheduler','pixelRatio','resolutionScale','showTelemetry','dofEnabled','dofFocus','dofStrength','dofQuality','fogStrength','effects','antialias','hudScale']) settings[key] = DEFAULT_SETTINGS[key];
    preferencesChanged(); displayPreferences();
  };
  $('reset-camera').onclick = () => {
    for (const key of ['cameraHeightOffset','fov','interpolateMovement']) settings[key] = DEFAULT_SETTINGS[key];
    preferencesChanged(); displayPreferences();
  };
  updateContextStatus();
  for (const key of ['audio', 'reducedMotion', 'interpolateMovement', 'antialias', 'showTelemetry', 'dofEnabled']) {
    $(key).checked = settings[key];
    $(key).onchange = async () => { settings[key] = $(key).checked; preferencesChanged(); if (key === 'audio' && settings.audio) await audio.unlock(); };
  }
  $('telemetry').hidden=!settings.showTelemetry;
  displayKeymap();
  document.documentElement.style.setProperty('--hud-scale', settings.hudScale);
  document.body.classList.toggle('reduced-motion', settings.reducedMotion);
}

function displayKeymap() {
  $('keymap').replaceChildren();
  for (const [action, code] of Object.entries(settings.keymap)) {
    const button = document.createElement('button'); button.type = 'button';
    button.textContent = action; const label = document.createElement('b'); label.textContent = keyLabel(code); button.append(label);
    button.onclick = () => { rebinding = action; label.textContent = 'Press a key…'; notice('Choose a key for ' + action + '. Esc cancels.'); };
    $('keymap').append(button);
  }
  $('restart-key').textContent = keyLabel(settings.keymap.restart);
  $('controls-help').textContent = keyLabel(settings.keymap.left) + ' / ' + keyLabel(settings.keymap.right) + ' strafe into the face · mouse to steer · ' + keyLabel(settings.keymap.jump) + ' ground jump';
}

document.addEventListener('keydown', event => {
  if (event.code === 'Escape' && raceLoadController) { event.preventDefault(); cancelRaceTarget(); return; }
  if (event.code === 'Escape' && ghostImport) { event.preventDefault(); cancelGhostImport('Cancelled by the player'); return; }
  if (rebinding) {
    event.preventDefault();
    if (event.code === 'Escape') { rebinding = null; displayKeymap(); notice('Binding unchanged.'); return; }
    const result = bindKey(settings, rebinding, event.code);
    if (result.ok) { settings = result.settings; rebinding = null; preferencesChanged(); displayKeymap(); notice('Key binding saved.'); } else notice(result.reason);
    return;
  }
  if (event.target instanceof HTMLElement && event.target.matches('input,select,textarea,button,summary,a') && !isPlaying()) return;
  if (Object.values(settings.keymap).includes(event.code) && isPlaying()) event.preventDefault();
  pressed.add(event.code);
  if (event.code === settings.keymap.restart && !event.repeat) reset();
  if (event.code === 'Escape') pause();
});
document.addEventListener('keyup', event => pressed.delete(event.code));
document.addEventListener('mousemove', event => {
  if (!isPlaying()) return;
  lookYaw -= event.movementX * settings.sensitivity;
  lookPitch = Math.max(-1.5, Math.min(1.5, lookPitch - event.movementY * settings.sensitivity));
});
document.addEventListener('pointerlockchange', () => {
  // A capture can queue a cursor-warp mousemove before this acknowledgement.
  // Ignore only that transition; all acknowledged relative deltas remain raw.
  captureReady = document.pointerLockElement === world.canvas && !document.hidden;
  pressed.clear(); accumulator = 0;
  document.body.classList.toggle('riding', isPlaying());
  if (!isPlaying()) pause('Mouse released during the run');
  else { notice(''); $('results').hidden = true; }
});
document.addEventListener('pointerlockerror', () => { captureReady = false; notice('Mouse capture was not granted. Click Ride the line to retry.'); });
window.addEventListener('blur', () => pause('Window lost focus'));
document.addEventListener('visibilitychange', () => { xeno.invalidate('visibility-change'); if (document.hidden) pause('Tab hidden during the run'); });
window.addEventListener('pagehide', () => { raceLoadController?.abort(); runEpoch++; run?.cancelVerification('Page left before verification completed'); cancelGhostImport('Page left'); attemptLibrary.then(library => library.close()); });
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  attemptLibrary.then(library => library.reopen());
  last = performance.now(); accumulator = 0;
  xeno.invalidate('page-restored');
  // A restored history page keeps its cancelled recording and must not keep
  // showing the pending progress panel after the old completion was discarded.
  if (sim?.state.done && run?.result) showResults();
  updateHUD();
});
window.addEventListener('resize', () => { world.resize(); xeno.invalidate('resize'); if (! $('results').hidden && run?.result) drawSpeedChart(run.result.speedTrace); });
function bindRenderCanvas(canvas) { canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); pause('Graphics context lost'); xeno.invalidate('context-loss'); notice('The graphics context was lost. The renderer is attempting recovery.'); }); }
bindRenderCanvas(world.canvas);
world.onCanvasChange?.(canvas => { bindRenderCanvas(canvas); captureReady = false; pressed.clear(); accumulator = 0; xeno.invalidate('renderer-switch'); updateContextStatus(); });
$('play').onclick = play;
$('reset').onclick = reset;
$('retry').onclick = () => { reset(); play(); };
$('close-results').onclick = () => { finishPanelDismissed = true; $('results').hidden = true; $('menu').hidden = false; $('play').textContent = 'Ride again ↗'; };
$('view-result').onclick = () => { finishPanelDismissed = false; $('results').hidden = false; $('menu').hidden = true; updateFinishProgress(); };
$('cancel-finish-check').onclick = cancelFinishCheck;
$('cancel-ghost-import').onclick = () => cancelGhostImport('Cancelled by the player');
$('course').onchange = () => selectCourse($('course').value);
$('cancel-target').onclick = cancelRaceTarget;
$('remove-target').onclick = () => { removeRaceTarget(); notice('Target ghost removed. Your course and current run are unchanged.'); };
function changeMovement(reason) {
  run?.cancelVerification(reason+' before verification completed');
  cancelGhostImport(reason);
  keepAttempt({label:'Before '+reason.toLowerCase()});
  removeRaceTarget();
  previousReplay = null; importedReplay = null;
  $('ghost').querySelector('option[value="imported"]')?.remove();
  $('ghost').value = settings.ghost;
  prepareRun(); updateExampleLink(); displayMovementPreferences();
  notice(reason+'. Fresh attempt; PBs and replays are partitioned by effective physics.');
}
function displayMovementPreferences() {
  for(const key of Object.keys(PROFILE_BOUNDS)) $('movement-'+key).value=String(activeMovement[key]);
  $('movement-active').textContent=isClassicMovement(activeMovement)?'Classic · stock movement':'Custom · separate physics identity';
}
function applyMovement(profile) {
  if(isPlaying()||raceLoadController){notice('Pause the ride or finish target loading before changing movement.');return;}
  try {
    const next=validateMovementProfile(profile);
    const changed=Object.keys(PROFILE_BOUNDS).some(key=>activeMovement[key]!==next[key]);
    activeMovement=next;settings.movementProfile={...next};preferencesChanged();
    if(changed)changeMovement('Movement profile changed');
    else displayMovementPreferences();
  } catch(error) {notice(error.message);}
}
$('apply-movement').onclick=()=>applyMovement(Object.fromEntries(Object.keys(PROFILE_BOUNDS).map(key=>[key,$('movement-'+key).valueAsNumber])));
$('reset-movement').onclick=()=>applyMovement(CLASSIC_MOVEMENT);
$('rate').onchange = () => {
  settings.tickRate=Number($('rate').value); preferencesChanged();
  changeMovement('Tick rate changed');
};
$('ghost').onchange = () => { cancelGhostImport('Ghost selection changed'); if (!['imported', 'target'].includes($('ghost').value)) { settings.ghost = $('ghost').value; preferencesChanged(); } chooseGhost(); };
$('overview').onclick = () => { overview = !overview; xeno.invalidate('camera-cut'); $('overview').textContent = overview ? 'Back to first person' : 'Course overview'; };
$('start-practice').onclick = () => {
  try {
    const source = practiceBase?.course || documentMap;
    const variant = makeStagePractice(source, {stage: Number($('practice-stage').value), side: Number($('practice-face').value), speed: Number($('practice-speed').value)});
    practiceBase ||= {course: structuredClone(documentMap), index: currentIndex, customMap: customMap && structuredClone(customMap), customSource};
    customMap = variant; customSource = 'Section practice'; populateCourses(); selectCourse('custom', {practice: true});
    notice('Section practice is assisted. Restarts repeat this entry; return to the full course for a clean attempt.');
    play();
  } catch (error) { notice(error.message); }
};
$('return-course').onclick = () => {
  if (!practiceBase) return;
  const base = practiceBase; practiceBase = null; customMap = base.customMap; customSource = base.customSource;
  clearPracticeRequest();
  populateCourses(); selectCourse(base.index); notice(cleanRunsAllowed(documentMap) ? 'Full course restored. Your next attempt can be clean.' : 'Full course restored. This course remains assisted.');
};
$('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { notice('Fullscreen is unavailable in this browser context.'); } };
$('edit-course').onclick = () => {
  try { localStorage.setItem('websurf-workshop', JSON.stringify(practiceBase?.course || documentMap)); location.href = 'workshop.html'; }
  catch { notice('The Workshop draft could not be saved. Export or free browser storage before editing this course.'); }
};
$('keep-course').onclick = async () => {
  let collection;
  try {
    collection = await openCourseCollection({fallback: false}); const saved = await collection.save(documentMap);
    notice(saved.added ? 'Course saved to your collection.' : 'This exact course is already in your collection.');
  } catch (error) { notice('Course could not be saved: ' + error.message); }
  finally { collection?.close(); }
};
$('share-course').onclick = async () => {
  try {
    const link = await makeCourseLink(documentMap); $('game-share-url').value = link; $('game-share').hidden = false;
    $('game-share-url').focus(); $('game-share-url').select(); notice('The complete course is in this link. Copy it to share; recipients keep their existing drafts.');
  } catch (error) { notice(error.message); }
};
$('export-records').onclick = () => download('websurf-personal-bests.json', store.export());
$('clear-pb').onclick = () => { run.cancelVerification('PB cleared before verification completed'); run.clearPB(); chooseGhost(); updateHUD(); notice('PB reset for this course, physics version and tick rate.'); };
$('export-replay').onclick = () => { try { download('websurf-' + (documentMap.id || 'workshop') + '-' + identity.hz + 'hz-replay.json', run.exportReplay()); } catch (error) { notice(error.message); } };
async function inspectAttempt() {
  if (inspectingAttempt) return;
  inspectingAttempt = true;
  $('analyse-run').disabled = true; $('inspect-attempt').disabled = true;
  try {
    if (!run.ticks) throw Error('Ride a few ticks before inspecting an attempt.');
    if (run.verifying) run.cancelVerification('Opened in Replay Theatre before the PB check completed');
    if (!sim.state.done) pause('Attempt opened in Replay Theatre');
    const replay = JSON.parse(run.exportReplay());
    const transfer = stageTheatreReplay({replay, course: documentMap, context: {label: documentMap.name + ' / latest attempt', source: 'Game result', status: run.result?.status || run.status, reason: run.result?.reason || ''}});
    let saved = await keepAttempt({label: 'Inspected line', replay});
    // A busy renderer may have coincided with a transient storage failure.
    // Attempt one explicit durable recovery before leaving this document.
    // The theatre's session-transfer fallback remains available.
    if (saved?.ok && !saved.durable && saved.id) {
      saved = await (await attemptLibrary).recoverDurable(saved.id);
      if (saved.warning) attemptStatus(saved.warning);
    }
    if (transfer.ok) location.href = transfer.href;
    else if (saved?.ok && saved.durable && saved.recordingStored) location.href = 'replay-theatre.html?attempt=' + encodeURIComponent(saved.id);
    else throw Error(transfer.reason + ' Export the run and course to inspect it from a file.');
  } catch (error) { notice(error.message); if (!$('results').hidden) $('result-description').textContent = error.message; }
  finally { inspectingAttempt = false; $('analyse-run').disabled = false; $('inspect-attempt').disabled = !run.ticks; }
}
$('analyse-run').onclick = inspectAttempt;
$('inspect-attempt').onclick = inspectAttempt;
$('recent-attempts').onclick = async event => { event.preventDefault(); await pendingAttempt; location.href = 'replay-theatre.html'; };
$('watch-example').onclick = async event => { event.preventDefault(); const href = event.currentTarget.href; pause('Opened an example line'); await keepAttempt({label: 'Before example playback'}); location.href = href; };
$('export-bundle').onclick = () => {
  try { download('websurf-' + (documentMap.id || 'workshop') + '-run-and-course.json', JSON.stringify(makeReplayBundle({replay: JSON.parse(run.exportReplay()), course: documentMap, result: run.result}), null, 2)); }
  catch (error) { $('result-description').textContent = error.message; }
};
$('watch-pb').onclick = () => { if (store.getReplay(identity)) location.href = 'replay-theatre.html?pb=' + encodeURIComponent(identity.key); };
function cancelGhostImport(reason) {
  const job = ghostImport;
  if (!job) return false;
  job.controller.abort(); ghostImport = null; ghostImportSettledGeneration = job.generation;
  document.body.dataset.ghostImportStatus = 'cancelled';
  $('ghost-import-progress').hidden = true; $('cancel-ghost-import').hidden = true;
  $('ghost-import-status').textContent = 'Ghost import cancelled: ' + reason + '. Your previous ghost is unchanged.';
  return true;
}

$('replay-import').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  event.target.value = '';
  cancelGhostImport('Replaced by a newer file');
  const controller = new AbortController(), generation = ++ghostImportGeneration;
  const job = {controller, generation, identity: structuredClone(identity), progress:null};
  const importWorld = compiled, importOptions = {...simOptions};
  ghostImport = job;
  const current = () => ghostImport === job && ghostImportGeneration === generation && !controller.signal.aborted && identity.key === job.identity.key;
  document.body.dataset.ghostImportStatus = 'reading';
  $('ghost-import-check').hidden = false; $('ghost-import-progress').hidden = true; $('cancel-ghost-import').hidden = false;
  $('ghost-import-status').textContent = 'Reading ' + file.name + '. You can replace or cancel this import.';
  try {
    if (file.size > 3_000_000) throw new Error('Replay exceeds 3 MB');
    const text = await file.text();
    if (!current()) return;
    const replay = validateReplay(text, job.identity);
    document.body.dataset.ghostImportStatus = 'verifying'; $('ghost-import-progress').hidden = false;
    const verified = await verifyReplayAsync(replay, () => createSimulation(importWorld, importOptions), job.identity, {
      signal: controller.signal, chunkTicks: 256, sliceMs: 4,
      onProgress: ({tick,total}) => {
        if (!current()) return;
        job.progress = {tick,total};
        $('ghost-import-progress').max = Math.max(1,total); $('ghost-import-progress').value = tick;
        $('ghost-import-status').textContent = 'Checking ' + tick.toLocaleString() + ' / ' + total.toLocaleString() + ' recorded ticks.';
      }
    });
    if (!current()) return;
    if (!verified.ok) throw new Error(verified.reason);
    importedReplay = replay;
    if (!$('ghost').querySelector('option[value="imported"]')) $('ghost').append(new Option('Imported / verified', 'imported'));
    $('ghost').value = 'imported'; chooseGhost(); notice('Imported ghost verified against this course and physics. It does not change your PB.');
    document.body.dataset.ghostImportStatus = 'ready'; $('ghost-import-status').textContent = 'Verified ghost ready. Your own run and PB eligibility are unchanged.';
  } catch (error) {
    if (!current()) return;
    document.body.dataset.ghostImportStatus = 'rejected'; $('ghost-import-status').textContent = 'Ghost import rejected: ' + error.message;
    notice('Ghost import rejected: ' + error.message);
  } finally {
    if (current()) { ghostImportSettledGeneration = generation; ghostImport = null; $('ghost-import-progress').hidden = true; $('cancel-ghost-import').hidden = true; }
  }
};

const sharedCourse = coursePayloadFromLocation();
const practiceQueryKeys = ['practiceStage', 'practiceSide', 'practiceSpeed'];
function clearPracticeRequest() {
  const address = new URL(location.href);
  for (const key of practiceQueryKeys) address.searchParams.delete(key);
  if (address.search !== location.search) history.replaceState(null, '', address);
}
const requestedRace = query.has('race') || query.has('race-attempt');
if (requestedRace) {
  const target = await loadRaceTarget();
  if (target) {
    const builtin = courses.find(course => course.id === target.course.id && canonicalStringify(getCourse(course.id)) === canonicalStringify(target.course));
    if (builtin) currentIndex = builtin.index;
    else { customMap = structuredClone(target.course); customSource = 'Target line'; currentIndex = 'custom'; }
    $('rate').value = String(target.hz);
    activeMovement=validateMovementProfile(target.identity.movementProfile??CLASSIC_MOVEMENT);
  }
} else if (sharedCourse) {
  try { customMap = await decodeCoursePayload(sharedCourse); customSource = 'Shared'; currentIndex = 'custom'; }
  catch (error) { startupWarning = 'Shared course unavailable: ' + error.message + '. Training ridge is loaded.'; }
} else if (query.has('local')) {
  let collection;
  try {
    collection = await openCourseCollection({fallback: false}); const saved = await collection.get(query.get('local'));
    if (!saved) throw Error('This course is no longer saved in this browser');
    customMap = saved.course; customSource = 'Collection'; currentIndex = 'custom';
  } catch (error) { startupWarning = 'Saved course unavailable: ' + error.message + '. Training ridge is loaded.'; }
  finally { collection?.close(); }
} else if (query.has('workshop')) {
  try {
    const raw = localStorage.getItem('websurf-workshop');
    if (!raw || raw.length > 750_000) throw new Error('Saved draft is missing or too large');
    customMap = normalizeDocument(JSON.parse(raw)); currentIndex = 'custom';
  } catch (error) { startupWarning = 'Workshop map unavailable: ' + error.message + '. Training ridge is loaded.'; }
} else if (query.has('course')) {
  const requested = query.get('course'), selected = courses.find(c => c.id === requested) || courses[Number(requested)];
  if (selected) currentIndex = selected.index;
}
// The Workshop persists its original document. A selected-stage handoff creates
// a temporary, explicitly assisted variant only after the full draft is loaded.
if (!requestedRace && query.get('workshop') === '1' && customMap && customSource === 'Workshop' && practiceQueryKeys.some(key => query.has(key))) {
  try {
    if (practiceQueryKeys.some(key => query.getAll(key).length !== 1 || !query.get(key).trim())) throw Error('Choose one stage, face and finite launch speed.');
    const source = structuredClone(customMap);
    const variant = makeStagePractice(source, {stage:Number(query.get('practiceStage')),side:Number(query.get('practiceSide')),speed:Number(query.get('practiceSpeed'))});
    practiceBase = {course:source,index:'custom',customMap:source,customSource:'Workshop'};
    customMap = variant; customSource = 'Section practice';
  } catch (error) {
    clearPracticeRequest(); startupWarning = 'Section practice unavailable: ' + error.message + ' The full Workshop draft is ready.';
  }
}
if (!requestedRace && ['66', '100'].includes(query.get('hz'))) $('rate').value = query.get('hz');
populateCourses(); displayPreferences(); displayMovementPreferences(); selectCourse(currentIndex, {practice:Boolean(practiceBase),exactDocument: raceTarget?.course, preserveTarget: requestedRace});
if (practiceBase) notice('Section practice is ready. Press Ride the line to start; this entry is assisted and your full Workshop draft is preserved.');
if (raceTarget) {
  if (identity.key !== raceTarget.identity.key) { removeRaceTarget({hide:false}); $('target-label').textContent = 'Target unavailable'; $('target-description').textContent = 'The loaded course identity differs from this recording. Choose another target in the theatre.'; document.body.dataset.raceStatus = 'rejected'; }
  else { $('ghost').value = 'target'; chooseGhost(); notice('Target ready. Press Ride the line to start your own run.'); }
}
if (startupWarning || loaded.warning) notice([startupWarning, loaded.warning].filter(Boolean).join(' '));

// Deliberately opt-in qualification API. It does not change production inputs.
if (query.has('test')) {
  window.websurfTest = {
    catalog: courses,
    select: selectCourse,
    reset,
    state() { return structuredClone({...sim.state, run: run.snapshot(), identity}); },
    movement() { return {...activeMovement}; },
    async whenVerified() {
      const tracker = run, epoch = runEpoch;
      await tracker.whenVerified();
      if (run !== tracker || runEpoch !== epoch) return null;
      updateHUD();
      return structuredClone({...sim.state, run:run.snapshot(), identity});
    },
    step(n = 1, input = {}, draw = true) {
      for (let i = 0; i < Math.min(6000, n) && !sim.state.done; i++) tick({forward: 0, strafe: 0, jump: false, yaw: lookYaw, pitch: lookPitch, ...input});
      // Accelerated input witnesses can batch authoritative ticks between draws,
      // just as the real frame loop does. This changes no simulation/run inputs.
      if (draw) { updateHUD(); world.render(sim.state, renderOptions()); }
      return structuredClone({...sim.state, triangles: sim.state.metrics.triangles, run: run.snapshot()});
    },
    setState(value) { sim.setState(value); presentation.reset(sim.state); movementFeedback.reset(sim.state); xeno.invalidate('qualification-camera-cut'); run.invalidate('Qualification state injection'); },
    feedback() { return movementFeedback.snapshot(); },
    pause,
    view(value) { overview = value === 'overview'; xeno.invalidate('camera-cut'); world.render(sim.state, renderOptions()); },
    renderState() { return {...world.stats(), camera: world.camera.position.toArray()}; },
    replay() { return JSON.parse(run.exportReplay()); },
    ghostImport() { return structuredClone({status:document.body.dataset.ghostImportStatus,generation:ghostImportGeneration,settledGeneration:ghostImportSettledGeneration,progress:ghostImport?.progress || null,selected:$('ghost').value,importedIdentity:importedReplay?.identity || null,importedTicks:importedReplay?.ticks || 0}); },
    target() { return structuredClone({status:document.body.dataset.raceStatus,available:!!raceTarget,selected:$('ghost').value === 'target',identity:raceTarget?.identity || null,description:raceTarget?.description || '',source:raceTarget?.source || '',context:raceTarget?.context || null,hz:raceTarget?.hz || null,duration:raceTarget?.duration || null,ghost:ghostTrack?.atTick(sim.state.tick) || null}); },
    metrics() { return {frameMs: [...frameSamples], cpuFrameMs:[...cpuFrameSamples], simulationMs: [...simulationSamples], renderCpuMs:[...renderCpuSamples], frameDistribution:{...frameDistribution}, renderer: world.stats(), xenofx: xeno.snapshot(), decorations: decorations.stats(), physics: PHYSICS_VERSION, hz: identity.hz, pacing: {...rates, fpsLimit: settings.fpsLimit, scheduler: settings.frameScheduler}}; },
    async backend(mode) { const result = await world.setBackend(mode); xeno.invalidate('renderer-switch'); return result; },
    async environment(value) { const profile = typeof value === 'string' ? getXenoscapePreset(value) : value; xeno.setProfile(profile, {persist: false}); await world.environmentReady; world.render(sim.state, renderOptions()); return xeno.snapshot(); },
    async whenEnvironmentReady() { await world.ready; await world.environmentReady; return world.stats(); }
  };
}
requestAnimationFrame(frame);
