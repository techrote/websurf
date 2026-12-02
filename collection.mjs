import {courses, getCourse, compileCourse} from './courses.mjs';
import {courseFlowSummary} from './course-flow.mjs';
import {openCourseCollection, parseCoursePack, COLLECTION_FORMAT, COLLECTION_LIMITS} from './course-collection.mjs';
import {makeCourseLink} from './course-sharing.mjs';
import {renderCoursePreview} from './course-preview.mjs';
import {createRunStore, makeRunIdentity, formatDuration} from './run-system.mjs';
import {PHYSICS_VERSION} from './simulation.mjs';
import {cleanRunsAllowed} from './stage-practice.mjs';
import {hashData} from './replay.mjs';

const $ = id => document.getElementById(id), themes = ['Alpine', 'Canyon', 'River', 'Foundry', 'Glass', 'Garden'];
let collection, saved = [], removed = null, shared = null, busy = false, dragDepth = 0, suspended = false, reopening = null;
let store, runIndex = new Map(), candidateCourses = new Set();
const pbCache = new Map(), previewCache = new Map();
const builtin = courses.map(course => ({key: 'builtin-' + course.id, course: getCourse(course.index), index: course.index, local: false,portalArchive:course.portalArchive})).sort((a,b)=>catalogOrder(a)-catalogOrder(b));
function catalogOrder(item){return item.portalArchive?3:item.course.mode==='lab'?2:item.course.legacy?1:0;}
const message = (text, error = false) => { $('collection-message').textContent = text; $('collection-message').style.color = error ? 'var(--amber)' : 'var(--mint)'; };
const element = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const previewObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting && entry.target.isConnected && entry.target.courseItem) { mountPreview(entry.target, entry.target.courseItem); previewObserver.unobserve(entry.target); }
}, {rootMargin: '180px'}) : null;
function mountPreview(container, item) {
  let svg = previewCache.get(item.key);
  if (!svg) { svg = renderCoursePreview(item.course); previewCache.set(item.key, svg); if (previewCache.size > 32) previewCache.delete(previewCache.keys().next().value); }
  container.querySelector('.preview-placeholder')?.remove(); container.prepend(svg.cloneNode(true)); delete container.courseItem;
}
function refreshRunRecords() {
  store = createRunStore(); pbCache.clear();
  const records = store.list().map(record => ({identity: record.identity, time: record.time, ticks: record.ticks, replay: Boolean(record.replay)}));
  runIndex = new Map(records.map(record => [record.identity.key, record]));
  candidateCourses = new Set(records.filter(record => record.identity.physicsVersion === PHYSICS_VERSION).map(record => record.identity.courseHash + '/' + record.identity.hz));
}
function download(name, text) { const url = URL.createObjectURL(new Blob([text], {type: 'application/json'})), anchor = element('a'); anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function action(label, handler, className) { const button = element('button', className, label); button.onclick = () => runAction(handler); return button; }
async function runAction(handler) { if (busy) return; busy = true; try { if (reopening) await reopening; else if (suspended) await reopenCollection(); await handler(); } catch (error) { message(error.message, true); } finally { busy = false; } }
async function refresh() {
  saved = (await collection.list()).map(record => ({...record, local: true}));
  $('collection-count').textContent = courses.length + ' authored / ' + saved.length + ' saved';
  $('collection-storage').textContent = collection.persistent ? (saved.reduce((sum, record) => sum + record.bytes, 0) / 1000).toFixed(1) + ' KB of 12 MB · saved in this browser' : 'Session collection · export to keep your courses';
  $('storage-warning').textContent = collection.warning;
  $('export-collection').disabled = !saved.length; render();
}
function bestFor(course, key) {
  const cacheKey = key + '/' + $('rate').value;
  if (pbCache.has(cacheKey)) return pbCache.get(cacheKey);
  // Most cards have no record. Avoid compiling their collision worlds merely
  // to display an empty PB label; search and rate changes reuse cached results.
  if (!candidateCourses.has(hashData(course) + '/' + $('rate').value)) { pbCache.set(cacheKey, null); return null; }
  const compiled = compileCourse(course), hz = Number($('rate').value);
  const options = {hz, launch: compiled.launch, gravity: 800, killY: compiled.killY};
  const identity = makeRunIdentity({course, courseId: course.id || 'workshop', physicsVersion: PHYSICS_VERSION, hz, settings: {...options, numericRuntime: navigator.userAgent}});
  const result = runIndex.get(identity.key) || null; pbCache.set(cacheKey, result); return result;
}
function card(item, number) {
  const course = item.course, card = element('article', 'course-card'); card.dataset.courseId = course.id || item.key;
  const image = element('div', 'course-image'); image.append(element('span', 'preview-placeholder', 'Geometry preview'), element('span', 'course-number', String(number + 1).padStart(2, '0') + ' / ' + themes[course.theme].toUpperCase()));
  image.courseItem = item; if (previewObserver) previewObserver.observe(image); else mountPreview(image, item);
  image.append(element('span', 'course-mode' + (course.mode === 'lab' ? ' lab' : ''), item.local ? 'SAVED COURSE' : item.portalArchive ? 'PORTAL ARCHIVE' : course.mode === 'lab' ? 'EXPERIMENTAL LAB' : course.legacy ? 'ORIGINAL REFERENCE' : 'PHYSICAL FLOW'));
  const body = element('div', 'course-body'), heading = element('div', 'course-heading'); heading.append(element('h2', '', course.name));
  if (item.local) { const favorite = action(item.favorite ? '★' : '☆', async () => { await collection.favorite(item.key, !item.favorite); await refresh(); }, 'favorite'); favorite.setAttribute('aria-label', (item.favorite ? 'Unfavorite ' : 'Favorite ') + course.name); favorite.setAttribute('aria-pressed', String(item.favorite)); heading.append(favorite); }
  body.append(heading, element('p', '', course.description || 'An editable line from the Course Workshop.'));
  const tags = element('div', 'course-tags'), flow=courseFlowSummary(course);
  for (const tag of [course.difficulty?.label || 'Custom', course.stages.length + ' stages', flow.portalFree?'No portals':flow.portalLinks+' portal links'+(flow.freePortals?' + '+flow.freePortals+' standalone':''), course.stages.reduce((n, stage) => n + (stage[7].length > 1 ? 1 : 0), 0) + ' branches']) tags.append(element('span', '', tag));
  body.append(tags);
  const best = cleanRunsAllowed(course) ? bestFor(course, item.key) : null, pb = element('div', 'course-pb' + (best ? '' : ' empty'));
  pb.append(element('span', '', course.runPolicy === 'practice' ? 'Section practice / assisted' : course.mode === 'lab' ? 'LAB / assisted experiments' : best ? 'Clean PB · ' + formatDuration(best.time) : 'Fresh line · no compatible PB'));
  if (best?.replay) { const watch = element('a', '', 'Watch ↗'); watch.href = 'replay-theatre.html?pb=' + encodeURIComponent(best.identity.key); pb.append(watch); }
  body.append(pb);
  const actions = element('div', 'card-actions'), ride = element('a', 'button ride', 'Ride →'); ride.href = (item.local ? 'index.html?local=' + item.key : 'index.html?course=' + course.id) + '&hz=' + $('rate').value;
  if (item.local && !collection.persistent) ride.onclick = event => { event.preventDefault(); runAction(async () => { const url = new URL(await makeCourseLink(course)); url.searchParams.set('hz', $('rate').value); location.href = url.href; }); };
  actions.append(ride);
  actions.append(action('Edit', () => { localStorage.setItem('websurf-workshop', JSON.stringify(course)); location.href = 'workshop.html'; }));
  actions.append(action('Share', async () => {
    shared = course; $('share-title').textContent = course.name; $('share-url').value = ''; $('share-message').textContent = 'Preparing course link…'; $('share-dialog').showModal();
    try { $('share-url').value = await makeCourseLink(course); $('share-message').textContent = 'Select the link to copy it, or download the course JSON.'; }
    catch (error) { $('share-message').textContent = error.message; }
  }));
  if (item.local) {
    actions.append(action('JSON', () => download((course.id || 'websurf-course') + '.json', JSON.stringify(course, null, 2)), 'subtle'));
    actions.append(action('Remove', async () => { await collection.remove(item.key); removed = item; $('undo-bar').hidden = false; await refresh(); }, 'subtle'));
  } else actions.append(action('Keep a copy', async () => { const result = await collection.save(course); await refresh(); message(result.added ? 'Saved ' + course.name + ' to your collection.' : course.name + ' is already in your collection.'); }, 'subtle'));
  body.append(actions); card.append(image, body); return card;
}
function render() {
  previewObserver?.disconnect();
  const search = $('search').value.trim().toLocaleLowerCase(), category = $('category').value;
  const rows = [...builtin, ...saved].filter(item => {
    const course = item.course;
    if (search && ![course.name, course.description, themes[course.theme], course.difficulty?.label].filter(Boolean).join(' ').toLocaleLowerCase().includes(search)) return false;
    if (category === 'saved') return item.local;
    if (category === 'favorites') return item.local && item.favorite;
    if (category === 'new') return !item.local && !item.portalArchive && !course.legacy && course.mode !== 'lab';
    if (category === 'flow') return courseFlowSummary(course).portalFree && course.mode !== 'lab';
    if (category === 'archive') return !item.local && item.portalArchive;
    if (category === 'reference') return !item.local && course.legacy;
    if (category === 'technical') return course.mode !== 'lab' && (course.difficulty?.precision >= 4 || course.difficulty?.transfers >= 4 || /advanced|technical|expert/i.test(course.difficulty?.label || ''));
    if (category === 'lab') return course.mode === 'lab';
    return true;
  });
  $('course-grid').replaceChildren(...rows.map(card)); $('visible-count').textContent = rows.length + ' ' + (rows.length === 1 ? 'course' : 'courses'); $('empty').hidden = rows.length > 0;
}
async function importFiles(files) {
  if (!files.length) return;
  if (files.length > COLLECTION_LIMITS.courses || [...files].reduce((sum, file) => sum + file.size, 0) > COLLECTION_LIMITS.bytes + 100_000) throw Error('Choose up to 64 course files, totaling at most 12 MB.');
  const prepared = [];
  for (const file of files) prepared.push(...parseCoursePack(await file.text()).map(item => item.course));
  const result = await collection.import({format: COLLECTION_FORMAT, version: 1, courses: prepared});
  await refresh(); $('category').value = 'saved'; render(); message('Imported ' + result.added + ' new courses. ' + result.existing + ' already saved.');
}
$('search').oninput = render; $('category').onchange = render; $('rate').onchange = render;
$('course-import').onchange = event => { const files = [...event.target.files]; event.target.value = ''; runAction(() => importFiles(files)); };
$('export-collection').onclick = () => runAction(async () => download('websurf-course-collection.json', await collection.export()));
$('undo-remove').onclick = () => runAction(async () => { if (!removed) return; const record = await collection.save(removed.course); if (removed.favorite) await collection.favorite(record.key, true); removed = null; $('undo-bar').hidden = true; await refresh(); message('Course restored.'); });
$('download-shared').onclick = () => { if (shared) download((shared.id || 'websurf-course') + '.json', JSON.stringify(shared, null, 2)); };
$('copy-link').onclick = async () => { if (!$('share-url').value) return; try { await navigator.clipboard.writeText($('share-url').value); $('share-message').textContent = 'Course link copied.'; } catch { $('share-url').focus(); $('share-url').select(); $('share-message').textContent = 'Press Ctrl+C or Cmd+C to copy the selected link.'; } };
document.addEventListener('dragenter', event => { if ([...event.dataTransfer?.types || []].includes('Files')) { event.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; } });
document.addEventListener('dragover', event => { if ([...event.dataTransfer?.types || []].includes('Files')) event.preventDefault(); });
document.addEventListener('drop', event => { if (!event.dataTransfer?.files.length) return; event.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true; const files = [...event.dataTransfer.files]; runAction(() => importFiles(files)); });
async function reopenCollection() {
  if (reopening) return reopening;
  reopening = (async () => { collection?.close(); collection = await openCourseCollection(); suspended = false; refreshRunRecords(); await refresh(); })();
  try { await reopening; } catch (error) { message('Collection could not resume: ' + error.message, true); } finally { reopening = null; }
}
window.addEventListener('pagehide', () => { suspended = true; collection?.close(); previewObserver?.disconnect(); });
window.addEventListener('pageshow', event => { if (event.persisted || suspended) reopenCollection(); });
window.addEventListener('storage', event => { if (event.key === 'websurf-runs-v2' && !suspended) { refreshRunRecords(); render(); } });
try { refreshRunRecords(); collection = await openCourseCollection(); await refresh(); if (store.warning) message(store.warning, true); }
catch (error) { message('Course collection could not open: ' + error.message, true); }
