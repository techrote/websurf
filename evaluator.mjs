import { PHYSICS_VERSION } from './simulation.mjs';
import { BUILD_INFO } from './build-info.mjs';
import { XENOSCAPE_CHECKS } from './xenoscape-assessment.mjs';

export const EVALUATOR_KEY = 'websurf-owner-evaluator-v2';
export const EVALUATION_PROTOCOL = 'xenoscape-renaissance-001/v1';
export const CHECKS = Object.freeze([
  ...XENOSCAPE_CHECKS,
  { id: 'reference', title: 'Training Ridge reference', subtitle: 'Establish the familiar baseline',
    instruction: 'Ride Training Ridge at 66 Hz. Steer with the mouse, strafe into a face, leave its edge and restart. Repeat a short section at 100 Hz.',
    question: 'Does movement feel coherent? Note ramp adhesion, a seam catch, an unexpected stop or any difference you can reliably feel between tick rates.',
    links: [['Training Ridge', 'index.html?course=training-ridge']] },
  { id: 'conventional', title: 'A flowing conventional course', subtitle: 'Loom / Glass River',
    instruction: 'Start with Loom’s five connected sections. Follow its changing width and banking through several seams. Then compare one open transfer in Glass River. Use section practice to repeat a difficult entry.',
    question: 'Can you read the face and next transfer at speed? Do the connected seams preserve the line? Does labelled section practice get you back to learning quickly?',
    links: [['Loom', 'index.html?course=loom'], ['Glass River', 'index.html?course=glass-river'], ['Watch a Loom example', 'replay-theatre.html?example=loom']] },
  { id: 'technical', title: 'A technical line and physical branch', subtitle: 'Spiral Atrium / Braid Junction',
    instruction: 'Try Spiral Atrium’s continuous orbit and underpass. On Braid Junction, compare the broad outer route with the narrow express thread. Change your entry line deliberately.',
    question: 'Do success and failure follow from your inputs and the geometry? Can you see the fork and shared receiver early enough? Report a sticky edge, unexplained launch or unreadable arrival.',
    links: [['Spiral Atrium', 'index.html?course=spiral-atrium'], ['Braid Junction', 'index.html?course=braid-junction'], ['Needle', 'index.html?course=needle']] },
  { id: 'machinery', title: 'Moving machinery', subtitle: 'Counterweight / Foundry II',
    instruction: 'Ride Counterweight past its sliding gate, oscillating transfer face and flywheel. Restart and observe the same machinery phase. Try a near miss and a recovery ledge. Compare Foundry II if useful.',
    question: 'Do visible surfaces and collisions agree? Note tunnelling, trapping, sudden impulses, flicker or a stutter when a mechanism becomes visible.',
    links: [['Counterweight', 'index.html?course=counterweight'], ['Foundry II', 'index.html?course=foundry-ii']] },
  { id: 'competition', title: 'Clean PB, ghost and assisted exclusion', subtitle: 'Chase a compatible run',
    instruction: 'Finish Training Ridge or Loom, restart with its PB ghost, then inspect that run in the replay theatre. Choose Race this line for a fresh run against that recording. Compare a previous attempt and scrub a speed loss. Pause or recover in another run and confirm that it cannot replace a clean PB.',
    question: 'Does the ghost help without obscuring the ramp? Are splits, source assistance and PB changes understandable? Export/import a recording and inspect a contact; incompatible tick-rate or runtime comparisons should remain separate.',
    links: [['Training Ridge', 'index.html?course=training-ridge'], ['Loom', 'index.html?course=loom'], ['Replay theatre', 'replay-theatre.html']] },
  { id: 'workshop', title: 'Workshop edit → play → return', subtitle: 'Make one useful spatial change',
    instruction: 'Edit Counterweight or Loom. Drag an entry/exit width or bank handle, undo and redo, then attach an object to a stage and alter that stage. Copy a linked section, playtest, return and save it to the collection.',
    question: 'Can you select the intended face, judge depth and make a precise change? Do attachments follow as expected? Note lost edits, surprising transforms, camera friction or a slow edit/play loop.',
    links: [['Edit from Counterweight', 'index.html?course=counterweight'], ['Course Workshop', 'workshop.html'], ['Course collection', 'collection.html']] },
  { id: 'curves', title: 'Curved and compound geometry', subtitle: 'Inspect the face as you traverse it',
    instruction: 'Compare a Spiral Atrium arc with Loom’s matched profile transitions. Try Meridian’s longer two-orbit descent and bridge transfer. In the Lab, run the heading/speed entry study, select a measured cell and inspect its trajectory. Export a short CSV if a contact surprises you.',
    question: 'Does the visible surface communicate its slope and direction? Can you feel segmentation or an unexpected speed loss? Do the Lab’s contact, exit-plane and no-contact outcomes explain what happened?',
    links: [['Spiral Atrium', 'index.html?course=spiral-atrium'], ['Meridian Observatory', 'index.html?course=meridian'], ['Physics Lab', 'lab.html']] },
  { id: 'lab', title: 'Experimental LAB courses', subtitle: 'Springwell / Tidal Bowl',
    instruction: 'Try Springwell’s bounce receiver and raised return, then Tidal Bowl’s gravity chamber. Check that LAB play and its example recordings stay visibly separate from clean-run competition.',
    question: 'Which experiment deserves more work? Note confusing gravity, moving-face contact, unstable motion or a mechanic that adds little to the surfing.',
    links: [['Springwell · LAB', 'index.html?course=springwell'], ['Tidal Bowl · LAB', 'index.html?course=tidal-bowl'], ['Springwell example', 'replay-theatre.html?example=springwell']] },
  { id: 'firefox', title: 'Firefox on your real GPU', subtitle: 'Physical rendering and input check',
    instruction: 'Open this candidate in desktop Firefox. Play a reference and a new course, release/reacquire the mouse, resize or use fullscreen, and leave/return to the tab.',
    question: 'Does WebGL render correctly on your hardware? Note the Firefox version, visual faults, context loss, mouse response and stutters. Cloud module coverage does not substitute for this check.',
    links: [['Training Ridge', 'index.html?course=training-ridge'], ['Counterweight', 'index.html?course=counterweight']] },
  { id: 'chromium', title: 'Chromium comparison', subtitle: 'Repeat the same short route',
    instruction: 'Use Chrome, Edge or another desktop Chromium browser. Repeat the reference and new-course check at 66 Hz, then briefly at 100 Hz. Check fullscreen, focus recovery and local persistence.',
    question: 'How do mouse response, speed perception, readability and stutters compare with Firefox on the same machine? Record the browser/version; comparison classes remain separate where required.',
    links: [['Training Ridge', 'index.html?course=training-ridge'], ['Loom', 'index.html?course=loom']] },
]);
export const OBSERVATIONS = Object.freeze([
  ['feel', 'Movement feel'], ['contact', 'Ramp adhesion / seams'], ['mouse', 'Mouse response'],
  ['readability', 'Speed / spatial readability'], ['editor', 'Workshop usability'], ['stutters', 'Stutters / responsiveness'],
]);
export const CHECK_STATUSES = Object.freeze({ 'not-evaluated': 'Not evaluated', pass: 'Pass', 'needs-work': 'Needs work', blocked: 'Blocked' });
const ratings = { 'not-assessed': 'Not assessed', good: 'Good', 'usable-with-issues': 'Usable, with issues', 'needs-work': 'Needs work' };
const contexts = ['not-specified', 'owner-desktop', 'hosted-cloud'];
const recommendations = ['not-evaluated', 'continue-testing', 'changes-needed', 'ready-for-owner-review'];
const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const timestamp = (value, fallback) => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : fallback;
const storageDefault = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function evaluationBuild(build = BUILD_INFO) {
  const packaged = build?.kind === 'package' && /^[a-f0-9]{64}$/.test(build.contentDigest || '');
  return { kind: packaged ? 'package' : 'source',
    commit: packaged && /^[a-f0-9]{40}$/.test(build.commit || '') ? build.commit : null,
    contentDigest: packaged ? build.contentDigest : null,
    sourceDirty: packaged && typeof build.sourceDirty === 'boolean' ? build.sourceDirty : null,
    packageVersion: packaged ? text(build.packageVersion, 80) : null };
}
export function evaluationStorageKey(build = BUILD_INFO) {
  return [EVALUATOR_KEY, EVALUATION_PROTOCOL, PHYSICS_VERSION, evaluationBuild(build).contentDigest || 'source-checkout'].join('/');
}
export function newEvaluation(now = new Date().toISOString(), build = BUILD_INFO) {
  return { version: 1, createdAt: now, updatedAt: now, context: 'not-specified', physicalAttestation: false,
    candidate: evaluationBuild(build).commit || '', device: '', display: '', firefoxVersion: '', chromiumVersion: '',
    checks: Object.fromEntries(CHECKS.map(check => [check.id, { status: 'not-evaluated', notes: '' }])),
    observations: Object.fromEntries(OBSERVATIONS.map(([id]) => [id, 'not-assessed'])), recommendation: 'not-evaluated', summary: '' };
}
export function normaliseEvaluation(value, now = new Date().toISOString(), build = BUILD_INFO) {
  const result = newEvaluation(now, build), input = value && typeof value === 'object' ? value : {};
  result.createdAt = timestamp(input.createdAt, now); result.updatedAt = timestamp(input.updatedAt, now);
  result.context = contexts.includes(input.context) ? input.context : 'not-specified';
  result.physicalAttestation = result.context === 'owner-desktop' && input.physicalAttestation === true;
  for (const [key, limit] of [['candidate', 120], ['device', 240], ['display', 240], ['firefoxVersion', 100], ['chromiumVersion', 100], ['summary', 4000]]) if (typeof input[key] === 'string') result[key] = text(input[key], limit);
  for (const check of CHECKS) {
    const answer = input.checks?.[check.id];
    result.checks[check.id] = { status: answer && Object.hasOwn(CHECK_STATUSES, answer.status) ? answer.status : 'not-evaluated', notes: text(answer?.notes, 2000) };
  }
  for (const [id] of OBSERVATIONS) result.observations[id] = Object.hasOwn(ratings, input.observations?.[id]) ? input.observations[id] : 'not-assessed';
  result.recommendation = recommendations.includes(input.recommendation) ? input.recommendation : 'not-evaluated';
  return result;
}
export function summariseEvaluation(value) {
  const draft = normaliseEvaluation(value), counts = { pass: 0, 'needs-work': 0, blocked: 0, 'not-evaluated': 0 };
  for (const answer of Object.values(draft.checks)) counts[answer.status]++;
  const answered = CHECKS.length - counts['not-evaluated'];
  let physicalStatus = 'NOT_EVALUATED';
  if (answered && draft.context === 'hosted-cloud') physicalStatus = 'CLOUD_OBSERVATIONS_ONLY';
  else if (answered && draft.context === 'owner-desktop' && draft.physicalAttestation) physicalStatus = 'OWNER_OBSERVATIONS_RECORDED';
  else if (answered) physicalStatus = 'UNATTESTED_OBSERVATIONS';
  return { answered, total: CHECKS.length, complete: answered === CHECKS.length, counts, physicalStatus, acceptanceGranted: false, disposition: 'DRAFT/HOLD' };
}
export function captureEnvironment(source = globalThis, build = BUILD_INFO) {
  let timezone = 'unknown'; try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
  const finite = value => Number.isFinite(value) ? value : null;
  return { capturedAt: new Date().toISOString(), userAgent: text(source.navigator?.userAgent, 2000),
    devicePixelRatio: finite(source.devicePixelRatio), viewport: { width: finite(source.innerWidth), height: finite(source.innerHeight) },
    screen: { width: finite(source.screen?.width), height: finite(source.screen?.height) }, timezone, physicsVersion: PHYSICS_VERSION,
    build: evaluationBuild(build) };
}
export function exportEvaluation(value, environment = captureEnvironment(), build = BUILD_INFO) {
  const draft = normaliseEvaluation(value, new Date().toISOString(), build);
  return { format: 'websurf-owner-evaluation', version: 1, programme: 'XENOSCAPE-RENAISSANCE-001', disposition: 'DRAFT/HOLD',
    protocol: EVALUATION_PROTOCOL, package: evaluationBuild(build), prompts: CHECKS.map(({id,title,instruction,question}) => ({id,title,instruction,question})),
    ownerAcceptance: 'NOT_GRANTED_BY_THIS_REPORT', physicalEvaluation: summariseEvaluation(draft), environment,
    evidenceBoundary: 'Owner observations only when explicitly attested on physical hardware. Cloud functional/rendering evidence cannot establish subjective feel, owner-device latency or physical Firefox GPU acceptance.',
    evaluation: draft };
}
export function loadEvaluation(storage = storageDefault(), build = BUILD_INFO) {
  try {
    const raw = storage?.getItem(evaluationStorageKey(build));
    if (!raw) return { draft: newEvaluation(undefined, build), warning: storage ? '' : 'Browser storage is unavailable. Download JSON to keep your report.' };
    if (raw.length > 100000) throw new Error('Saved form is too large');
    const parsed = JSON.parse(raw); if (parsed?.version !== 1) throw new Error('Unsupported saved form');
    return { draft: normaliseEvaluation(parsed, undefined, build), warning: '' };
  } catch { return { draft: newEvaluation(undefined, build), warning: 'The saved form could not be read. A blank, not-evaluated report is open.' }; }
}
export function saveEvaluation(draft, storage = storageDefault(), build = BUILD_INFO) {
  try { if (!storage) throw new Error('No storage'); storage.setItem(evaluationStorageKey(build), JSON.stringify(normaliseEvaluation(draft, undefined, build))); return { saved: true, warning: '' }; }
  catch { return { saved: false, warning: 'Changes are kept in this tab only. Download JSON to keep your report.' }; }
}

function startEvaluator() {
  const $ = id => document.getElementById(id), loaded = loadEvaluation(); let draft = loaded.draft, saveTimer;
  const statusNodes = new Map(), statusInputs = new Map(), noteInputs = new Map(), ratingInputs = new Map();
  const element = (tag, className = '', content) => { const node = document.createElement(tag); if (className) node.className = className; if (content !== undefined) node.textContent = content; return node; };
  function showSave(message, warning = false) { $('save-status').textContent = message; $('save-status').classList.toggle('warning', warning); }
  function persist() {
    clearTimeout(saveTimer); const result = saveEvaluation(draft);
    showSave(result.saved ? 'Draft saved in this browser · ' + new Date(draft.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : result.warning, !result.saved);
  }
  function changed() { draft.updatedAt = new Date().toISOString(); updateSummary(); clearTimeout(saveTimer); saveTimer = setTimeout(persist, 250); }
  function updateSummary() {
    const state = summariseEvaluation(draft);
    $('progress-count').textContent = state.answered + ' / ' + state.total;
    $('progress-fill').style.width = state.answered / state.total * 100 + '%';
    $('pass-count').textContent = state.counts.pass; $('work-count').textContent = state.counts['needs-work']; $('blocked-count').textContent = state.counts.blocked;
    $('evaluation-status').textContent = ({ NOT_EVALUATED: 'Owner evaluation not started', CLOUD_OBSERVATIONS_ONLY: 'Hosted observations only', OWNER_OBSERVATIONS_RECORDED: 'Owner observations recorded', UNATTESTED_OBSERVATIONS: 'Physical evaluation not confirmed' })[state.physicalStatus];
    $('progress-detail').textContent = state.answered === 0 ? 'All ' + CHECKS.length + ' checks begin as not evaluated.' : state.complete ? 'All checks have an observation. Draft/HOLD remains in force.' : (state.total - state.answered) + ' checks still not evaluated.';
    $('attestation').disabled = draft.context !== 'owner-desktop'; $('attestation').checked = draft.physicalAttestation;
    for (const check of CHECKS) { const status = draft.checks[check.id].status, node = statusNodes.get(check.id); node.textContent = CHECK_STATUSES[status]; node.className = 'check-state ' + status; }
  }
  function makeChecks() {
    $('checks').replaceChildren();
    for (const [index, check] of CHECKS.entries()) {
      const card = element('details', 'check-card'); card.id = 'check-' + check.id; card.open = index === 0;
      const summary = element('summary'); summary.append(element('span', 'check-number', String(index + 1).padStart(2, '0')));
      const heading = element('span'); heading.append(element('span', 'check-title', check.title), element('span', 'check-subtitle', check.subtitle)); summary.append(heading);
      const status = element('span', 'check-state', 'Not evaluated'); statusNodes.set(check.id, status); summary.append(status, element('span', 'chevron', '+')); card.append(summary);
      const body = element('div', 'check-body'); body.append(element('p', 'check-instruction', check.instruction), element('p', 'check-question', check.question));
      const links = element('div', 'course-links');
      for (const [title, href] of check.links) { const link = element('a', '', title + ' ↗'); link.href = href; link.target = '_blank'; link.rel = 'noopener'; links.append(link); } body.append(links);
      const choices = element('fieldset', 'status-options'); choices.append(element('legend', '', 'Your observation'));
      const inputs = [];
      for (const [value, label] of Object.entries(CHECK_STATUSES)) {
        const choice = element('label', 'status-choice'), input = element('input'); input.type = 'radio'; input.name = 'status-' + check.id; input.value = value; input.checked = draft.checks[check.id].status === value;
        input.onchange = () => { draft.checks[check.id].status = value; changed(); }; choice.append(input, element('span', '', label)); choices.append(choice); inputs.push(input);
      }
      statusInputs.set(check.id, inputs); body.append(choices);
      const noteLabel = element('label', 'field', 'Notes / location / reproduction');
      const notes = element('textarea'); notes.rows = 2; notes.maxLength = 2000; notes.value = draft.checks[check.id].notes;
      notes.setAttribute('aria-label', check.title + ' notes'); notes.placeholder = 'A brief concrete observation is enough.';
      notes.oninput = () => { draft.checks[check.id].notes = notes.value; changed(); }; noteLabel.append(notes); noteInputs.set(check.id, notes); body.append(noteLabel);
      card.append(body); $('checks').append(card);
    }
  }
  function makeRatings() {
    $('ratings').replaceChildren();
    for (const [id, title] of OBSERVATIONS) {
      const label = element('label', 'field', title), select = element('select');
      for (const [value, title] of Object.entries(ratings)) select.append(new Option(title, value)); select.value = draft.observations[id];
      select.onchange = () => { draft.observations[id] = select.value; changed(); }; label.append(select); $('ratings').append(label); ratingInputs.set(id, select);
    }
  }
  const fields = { candidate: 'candidate', device: 'device', display: 'display', 'firefox-version': 'firefoxVersion', 'chromium-version': 'chromiumVersion', summary: 'summary' };
  function fillFields() {
    for (const [id, key] of Object.entries(fields)) $(id).value = draft[key];
    $('context').value = draft.context; $('recommendation').value = draft.recommendation; $('attestation').checked = draft.physicalAttestation;
    for (const check of CHECKS) { for (const input of statusInputs.get(check.id)) input.checked = input.value === draft.checks[check.id].status; noteInputs.get(check.id).value = draft.checks[check.id].notes; }
    for (const [id, input] of ratingInputs) input.value = draft.observations[id]; updateSummary();
  }
  function refreshEnvironment() {
    const environment = captureEnvironment(); $('viewport').textContent = environment.viewport.width + ' × ' + environment.viewport.height;
    $('dpr').textContent = environment.devicePixelRatio ?? 'Unknown'; $('physics-version').textContent = environment.physicsVersion; $('user-agent').textContent = environment.userAgent;
    const build = environment.build;
    $('build-identity').textContent = build.kind === 'package' ? 'Package ' + (build.packageVersion || '') + ' · commit ' + (build.commit?.slice(0, 12) || 'unversioned') + (build.sourceDirty ? ' · includes working-tree changes' : '') : 'Source checkout: enter a commit or label above. Packaged releases identify themselves automatically.';
    $('build-digest').textContent = build.contentDigest || 'No packaged content identity';
  }
  for (const [id, key] of Object.entries(fields)) $(id).oninput = () => { draft[key] = $(id).value; changed(); };
  $('context').onchange = () => { draft.context = $('context').value; if (draft.context !== 'owner-desktop') draft.physicalAttestation = false; changed(); };
  $('recommendation').onchange = () => { draft.recommendation = $('recommendation').value; changed(); };
  $('attestation').onchange = () => { draft.physicalAttestation = $('attestation').checked && draft.context === 'owner-desktop'; changed(); };
  $('download').onclick = () => {
    persist(); refreshEnvironment();
    const report = exportEvaluation(draft), contents = JSON.stringify(report, null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' })), link = element('a');
    link.href = url; link.download = 'websurf-owner-evaluation-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('reset').onclick = () => {
    if (!confirm('Start a blank evaluation in this browser? Download the current JSON first if you want to keep its notes.')) return;
    clearTimeout(saveTimer); draft = newEvaluation(); fillFields(); persist();
  };
  window.addEventListener('resize', refreshEnvironment); window.addEventListener('pagehide', persist);
  makeChecks(); makeRatings(); fillFields(); refreshEnvironment();
  if (loaded.warning) showSave(loaded.warning, true); else persist();
}
if (typeof document !== 'undefined' && document.getElementById('checks')) startEvaluator();
