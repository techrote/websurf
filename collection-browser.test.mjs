import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium, firefox} from 'playwright';

const engine = process.env.WEBSURF_COLLECTION_BROWSER || 'chromium';
assert.ok(['chromium', 'firefox'].includes(engine));
const server = spawn(process.execPath, ['tools/serve.mjs'], {env: {...process.env, PORT: '0', HOST: '127.0.0.1'}, stdio: ['ignore', 'pipe', 'pipe']});
let browser;
try {
  const [chunk] = await once(server.stdout, 'data'), origin = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]; assert.ok(origin);
  browser = await (engine === 'firefox' ? firefox : chromium).launch({headless: true, ...(engine === 'chromium' ? {args: ['--disable-gpu', '--disable-webgl']} : {firefoxUserPrefs: {'webgl.disabled': true}})});
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}}), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/collection.html'); await page.locator('.course-card').first().waitFor();
  const report = await page.evaluate(async () => {
    const {openCourseCollection, COLLECTION_FORMAT} = await import('./course-collection.mjs');
    const {getCourse, courses} = await import('./courses.mjs');
    const {encodeCoursePayload, decodeCoursePayload} = await import('./course-sharing.mjs');
    const name = 'websurf-collection-qualification', now = () => '2026-12-01T00:00:00Z', limits = {courses: 2, bytes: 1_000_000};
    let collection = await openCourseCollection({name, fallback: false, now, limits});
    const first = await collection.save(getCourse(0));
    const independent = await openCourseCollection({name, fallback: false, now, limits});
    const outcomes = await Promise.allSettled([collection.save(getCourse(1)), independent.save(getCourse(2))]);
    const afterConcurrent = await collection.list();
    let rejected = false;
    try { await collection.import({format: COLLECTION_FORMAT, version: 1, courses: [getCourse(3), {...getCourse(4), stages: []}]}); } catch { rejected = true; }
    const beforeClose = await collection.export(); collection.close(); independent.close();
    collection = await openCourseCollection({name, fallback: false, now, limits});
    const reopened = await collection.export(), stored = await collection.get(first.key);
    stored.course.name = 'Mutated returned copy';
    const isolated = (await collection.get(first.key)).course.name === getCourse(0).name;
    await collection.favorite(first.key, true); const favorite = (await collection.get(first.key)).favorite;
    let codec = [];
    for (const compress of [false, true]) {
      const payload = await encodeCoursePayload(getCourse(9), {compress}), roundtrip = await decodeCoursePayload(payload);
      codec.push({prefix: payload.slice(0, 5), length: payload.length, correct: roundtrip.id === getCourse(9).id && roundtrip.stages.length === getCourse(9).stages.length});
    }
    const persistent = collection.persistent; collection.close();
    return {catalog: courses.length, persistent, concurrentSucceeded: outcomes.filter(o => o.status === 'fulfilled').length, count: afterConcurrent.length, invalidBatchRejected: rejected, reopenedUnchanged: reopened === beforeClose, copyIsolated: isolated, favorite, codec};
  });
  assert.equal(report.persistent, true); assert.equal(report.concurrentSucceeded, 1); assert.equal(report.count, 2);
  assert.equal(report.invalidBatchRejected, true); assert.equal(report.reopenedUnchanged, true); assert.equal(report.copyIsolated, true); assert.equal(report.favorite, true); assert.ok(report.codec.every(c => c.correct));
  assert.equal(await page.locator('.course-card').count(), report.catalog);
  await page.locator('#search').fill('glass river'); assert.equal(await page.locator('.course-card').count(), 1);
  await page.getByRole('button', {name: 'Keep a copy', exact: true}).click(); await page.locator('#collection-message').filter({hasText: 'Saved Glass River'}).waitFor();
  await page.locator('#search').fill(''); await page.locator('#category').selectOption('saved'); assert.equal(await page.locator('.course-card').count(), 1);
  await page.getByRole('button', {name: 'Favorite Glass River', exact: true}).click(); await page.getByRole('button', {name: 'Unfavorite Glass River', exact: true}).waitFor();
  await page.getByRole('button', {name: 'Share', exact: true}).click(); await page.waitForFunction(() => document.querySelector('#share-url').value.startsWith('http'));
  const shareURL = await page.locator('#share-url').inputValue(); assert.ok(new URL(shareURL).hash.startsWith('#course=ws2.'));
  await page.getByRole('button', {name: 'Close share dialog'}).click();
  const file = await page.evaluate(async () => {const {getCourse} = await import('./courses.mjs'); const c = getCourse(10); c.name = '<img src=x onerror=alert(1)> literal name'; return JSON.stringify(c);});
  await page.locator('#course-import').setInputFiles({name: 'course.json', mimeType: 'application/json', buffer: Buffer.from(file)});
  await page.locator('#collection-message').filter({hasText: 'Imported 1 new'}).waitFor(); assert.equal(await page.locator('.course-card').count(), 2); assert.equal(await page.locator('.course-card img').count(), 0);
  await page.locator('#course-import').setInputFiles({name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{invalid')});
  await page.locator('#collection-message').filter({hasText: 'not valid JSON'}).waitFor(); assert.equal(await page.locator('.course-card').count(), 2);
  const card = page.locator('[data-course-id="glass-river"]'); await card.getByRole('button', {name: 'Remove', exact: true}).click(); await page.locator('#undo-bar').waitFor();
  assert.equal(await page.locator('.course-card').count(), 1); await page.getByRole('button', {name: 'Undo remove', exact: true}).click(); await card.waitFor();
  assert.equal(await page.locator('.course-card').count(), 2);
  const download = page.waitForEvent('download'); await page.getByRole('button', {name: 'Export saved collection', exact: true}).click(); assert.equal((await download).suggestedFilename(), 'websurf-course-collection.json');
  await page.reload(); await page.locator('.course-card').first().waitFor(); await page.locator('#category').selectOption('saved'); assert.equal(await page.locator('.course-card').count(), 2);
  await page.evaluate(() => {window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true})); window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}));});
  await page.getByRole('button', {name: 'Unfavorite Glass River', exact: true}).click(); await page.getByRole('button', {name: 'Favorite Glass River', exact: true}).waitFor();
  await page.locator('#category').selectOption('all');
  const evidence = {...report, browser: engine, version: browser.version(), UI: {search: true, save: true, favorite: true, share: true, import: true, invalidImportAtomic: true, literalNames: true, removeUndo: true, export: true, reload: true, persistedPageLifecycle: 'synthetic pagehide/pageshow with actual database close/reopen'}, scope: 'Real browser IndexedDB, Compression Streams, JSON files and collection UI. WebGL disabled; no movement or physical-browser feel claim.'};
  await mkdir('docs/evidence/course-collection', {recursive: true});
  await page.locator('.course-image svg').first().waitFor();
  await page.screenshot({path: 'docs/evidence/course-collection/' + engine + '-desktop.png', fullPage: false});
  await page.setViewportSize({width: 390, height: 844});
  evidence.compactOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); assert.equal(evidence.compactOverflow, false);
  await page.screenshot({path: 'docs/evidence/course-collection/' + engine + '-compact.png', fullPage: false});
  // Exercise the actual game loader and simulation without claiming a WebGL
  // observation in this deliberately GPU-disabled persistence gate.
  // Use the collection page's context so both pages share the same local data.
  const player = await page.context().newPage();
  player.on('pageerror', error => errors.push(error.message));
  await player.route('**/render-world.mjs', route => route.fulfill({contentType: 'text/javascript', body: `export function createWorldRenderer({container}){const canvas=document.createElement('canvas');container.append(canvas);return {canvas,camera:{position:{toArray:()=>[0,0,0]}},load(){},render(){},resize(){},setPixelRatio(){},stats(){return {drawCalls:0,triangles:0,geometries:0,textures:0}},dispose(){canvas.remove()}}}` }));
  const loading = await page.evaluate(async () => {const {openCourseCollection} = await import('./course-collection.mjs'); const collection = await openCourseCollection(); const record = (await collection.list()).find(row => row.course.id === 'glass-river'); collection.close(); localStorage.setItem('websurf-workshop', 'existing draft sentinel'); return {key: record.key, PB: localStorage.getItem('websurf-runs-v2')};});
  await player.goto(origin + '/index.html?local=' + loading.key + '&hz=100&test=1'); await player.waitForFunction(() => window.websurfTest);
  let state = await player.evaluate(() => websurfTest.state()); assert.equal(state.identity.hz, 100); assert.equal(state.identity.courseId, 'glass-river');
  assert.equal(await player.locator('#caption-name').textContent(), 'Glass River');
  const capturedIdentity = state.identity.key;
  await player.evaluate(() => {websurfTest.step(24, {strafe: 1}); websurfTest.pause('Attempt-storage qualification'); websurfTest.reset();});
  await player.waitForFunction(async key => {const {openAttemptLibrary} = await import('./attempt-library.mjs'); const library = await openAttemptLibrary(); const entry = (await library.list()).find(row => row.identity.key === key && row.ticks === 24); library.close(); return Boolean(entry);}, capturedIdentity);
  const keptAttempt = await player.evaluate(async key => {
    const {openAttemptLibrary} = await import('./attempt-library.mjs'), {verifyReplay} = await import('./replay.mjs'), {compileCourse} = await import('./courses.mjs'), {createSimulation} = await import('./simulation.mjs');
    const library = await openAttemptLibrary(), rows = await library.list(), summary = rows.find(row => row.identity.key === key && row.ticks === 24), entry = await library.get(summary.id), course = compileCourse(entry.bundle.course);
    library.close(); const verified = verifyReplay(entry.bundle.replay, () => createSimulation(course, {hz: entry.identity.hz, launch: course.launch, gravity: 800, killY: course.killY}), entry.identity);
    return {status: entry.status, ticks: entry.ticks, savedPosition: entry.bundle.replay.final.position, newRunTick: websurfTest.state().tick, verified: verified.ok};
  }, capturedIdentity);
  assert.equal(keptAttempt.status, 'assisted'); assert.equal(keptAttempt.ticks, 24); assert.equal(keptAttempt.newRunTick, 0); assert.equal(keptAttempt.verified, true);
  evidence.gameAttemptCapture = {...keptAttempt, renderer: 'canvas stub; actual game capture and native persistence'};
  const shared = new URL(shareURL); shared.searchParams.set('test', '1'); shared.searchParams.set('hz', '66');
  await player.goto(shared.href); await player.waitForFunction(() => window.websurfTest); state = await player.evaluate(() => websurfTest.state());
  assert.equal(state.identity.hz, 66); assert.equal(state.identity.courseId, 'glass-river');
  await player.goto(origin + '/index.html?local=course2-0000000000000000&test=1'); await player.waitForFunction(() => window.websurfTest);
  assert.match(await player.locator('#notice').textContent(), /Saved course unavailable/);
  await player.goto(origin + '/index.html?test=1#course=malformed'); await player.waitForFunction(() => window.websurfTest);
  assert.match(await player.locator('#notice').textContent(), /Shared course unavailable/);
  const untouched = await player.evaluate(() => ({draft: localStorage.getItem('websurf-workshop'), PB: localStorage.getItem('websurf-runs-v2')}));
  assert.equal(untouched.draft, 'existing draft sentinel'); assert.equal(untouched.PB, loading.PB);
  evidence.gameLoading = {saved: true, shared: true, tickRate: true, missingAndMalformedFallback: true, draftAndPBUnchanged: true, renderer: 'canvas stub; actual game loader and simulation'};
  await player.close();
  await page.evaluate(async () => {
    const {openCourseCollection, COLLECTION_FORMAT} = await import('./course-collection.mjs'), {getCourse} = await import('./courses.mjs');
    const collection = await openCourseCollection(), base = getCourse(0), extra = Array.from({length: 62}, (_, i) => ({...base, id: 'shelf-' + i, name: 'Shelf specimen ' + String(i).padStart(2, '0')}));
    await collection.import({format: COLLECTION_FORMAT, version: 1, courses: extra}); collection.close();
  });
  await page.setViewportSize({width: 1440, height: 1000}); await page.reload(); await page.locator('.course-card').first().waitFor(); await page.locator('#category').selectOption('saved');
  await page.locator('.course-image svg').first().waitFor();
  const dense = await page.evaluate(() => ({cards: document.querySelectorAll('.course-card').length, previews: document.querySelectorAll('.course-image svg').length}));
  assert.equal(dense.cards, 64); assert.ok(dense.previews > 0 && dense.previews < dense.cards / 2, 'offscreen saved-course geometry remains lazy');
  await page.locator('#search').fill('Shelf specimen 61'); assert.equal(await page.locator('.course-card').count(), 1); await page.locator('.course-image svg').waitFor();
  evidence.denseCollection = {...dense, searchable: true, limit: 64};
  assert.deepEqual(errors, []); evidence.errors = errors;
  await writeFile('docs/evidence/course-collection/' + engine + '.json', JSON.stringify(evidence, null, 2) + '\n'); console.log(JSON.stringify(evidence, null, 2));
  console.log('Collection browser PASS: ' + engine);
} finally { await browser?.close(); server.kill(); }
