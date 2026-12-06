import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const port = 4181;
const viewport = {width: Number(process.env.WEBSURF_QA_WIDTH || 1440), height: Number(process.env.WEBSURF_QA_HEIGHT || 900)};
const server = spawn(process.execPath, ['tools/serve.mjs', ...(process.env.WEBSURF_STATIC_ROOT ? [process.env.WEBSURF_STATIC_ROOT] : [])],
  {env: {...process.env, PORT: String(port), HOST: '127.0.0.1'}, stdio: ['ignore', 'pipe', 'inherit']});
let browser;
const evidence = {scope: 'Actual application in hosted Chromium/WebGL; not owner-device or subjective acceptance', startedAt: new Date().toISOString(), viewport, renderDensity: process.env.WEBSURF_QA_DENSITY || 'application default', courses: [], errors: [], requestsOutsideHost: []};
try {
  await mkdir('artifacts', {recursive: true});
  await once(server.stdout, 'data');
  browser = await chromium.launch({headless: true, args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const context = await browser.newContext({viewport});
  if (process.env.WEBSURF_QA_DENSITY) await context.addInitScript(density => {
    if (location.protocol === 'http:') localStorage.setItem('websurf-settings-v2', JSON.stringify({version: 2, pixelRatio: density}));
  }, Number(process.env.WEBSURF_QA_DENSITY));
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    evidence.requestsOutsideHost.push(url.origin); return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => evidence.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') evidence.errors.push(message.text()); });
  await page.goto('http://127.0.0.1:' + port + '/index.html?test=1');
  await page.waitForFunction(() => Boolean(window.websurfTest));
  const catalog = await page.evaluate(() => websurfTest.catalog);
  assert.ok(catalog.length >= 18);
  assert.deepEqual(catalog.slice(0, 18).map(c => c.id), ['training-ridge','canyon','velocity','tenfold-junction','river-terraces','garden-descent','machine-drop','fruit-chambers','vegetable-foundry','glass-river','cathedral','switchyard','momentum-garden','helix','needle','foundry-ii','tidal-bowl','pendulum']);
  console.log('Application initialized; capturing original reference');
  await page.screenshot({path: 'artifacts/game-training.png'});
  for (const c of catalog) {
    await page.selectOption('#course', String(c.index));
    const state = await page.evaluate(() => websurfTest.step(20));
    assert.ok(state.triangles > 0, c.name + ' collision geometry');
    assert.ok(state.position.every(Number.isFinite) && state.velocity.every(Number.isFinite), c.name + ' finite state');
    const render = await page.evaluate(() => websurfTest.renderState());
    assert.ok(render.calls > 0 && render.triangles > 0 && render.courseChildren > 0, c.name + ' visible render work');
    evidence.courses.push({id: c.id, triangles: state.triangles, calls: render.calls, visibleTriangles: render.triangles, dynamicObjects: render.dynamicObjects, position: state.position});
  }
  console.log('All ' + catalog.length + ' courses compiled, stepped and rendered');
  await page.selectOption('#course', '9'); await page.click('#overview');
  await page.screenshot({path: 'artifacts/game-glass-river.png'});
  await page.selectOption('#course', '15'); await page.click('#overview');
  await page.screenshot({path: 'artifacts/game-foundry.png'});
  await page.selectOption('#course', '0');
  await page.click('#play');
  await page.waitForFunction(() => document.pointerLockElement?.id === 'surf-canvas' && document.body.classList.contains('riding'));
  await page.keyboard.down('d'); await page.waitForFunction(() => websurfTest.state().tick >= 45); await page.keyboard.up('d');
  const moving = await page.evaluate(() => websurfTest.state());
  assert.ok(moving.tick >= 45 && moving.position[2] < -100, 'launch and fixed ticks move the player');
  evidence.keyboardInput = await page.evaluate(() => {
    const frames = websurfTest.replay().frames;
    return {strafeTicks: frames.reduce((sum, row) => sum + (row[2] === 1 ? row[0] : 0), 0)};
  });
  assert.ok(evidence.keyboardInput.strafeTicks > 0, 'physical key events must reach recorded simulation inputs');
  console.log('Real keyboard input recorded:', evidence.keyboardInput.strafeTicks, 'strafe ticks');
  await page.mouse.move(740, 440);
  await page.screenshot({path: 'artifacts/game-riding.png'});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.pointerLockElement && websurfTest.state().run.status === 'assisted');
  assert.equal((await page.evaluate(() => websurfTest.state())).run.status, 'assisted', 'pointer release cannot preserve ranked status');
  await page.click('#reset');
  assert.equal((await page.evaluate(() => websurfTest.state())).run.status, 'ready');
  await page.selectOption('#course', '9');
  evidence.glassRiverWitness = await page.evaluate(async () => {
    let state = websurfTest.state();
    for (let tick = 0; tick < 3960 && !state.done; tick++) {
      const yaw = state.contact === 'SURF' ? Math.atan2(state.normal[2], -state.normal[0]) : state.yaw;
      state = websurfTest.step(1, {strafe: 1, yaw}, tick % 30 === 0);
      if (tick % 30 === 0) await new Promise(requestAnimationFrame);
    }
    websurfTest.step(0);
    state = await websurfTest.whenVerified();
    return {scope: 'Accelerated normal-input controller in actual game; no state injection; render once per 30 simulation ticks and at finish', ticks: state.tick, done: state.done, falls: state.falls, invalid: state.invalid, clean: state.run.clean, result: state.run.result};
  });
  assert.equal(evidence.glassRiverWitness.done, true, 'full Glass River input witness finishes in the actual game');
  assert.equal(evidence.glassRiverWitness.falls, 0);
  assert.equal(evidence.glassRiverWitness.invalid, false);
  assert.equal(evidence.glassRiverWitness.result.clean, true, 'actual-game finish verifies before PB');
  console.log('Glass River actual-game finish verified:', evidence.glassRiverWitness.ticks, 'ticks');
  await page.screenshot({path: 'artifacts/game-finish.png'});
  const pbBeforeSpectating = await page.evaluate(() => localStorage.getItem('websurf-runs-v2'));
  await page.click('#analyse-run'); await page.waitForURL('**/replay-theatre.html?session=1');
  await page.waitForFunction(() => !document.querySelector('#play-replay').disabled);
  assert.match(await page.locator('#course-name').textContent(), /Glass River/);
  assert.equal(await page.evaluate(() => localStorage.getItem('websurf-runs-v2')), pbBeforeSpectating);
  const persistedFinish = await page.evaluate(async () => {const {openAttemptLibrary} = await import('./attempt-library.mjs'); const library = await openAttemptLibrary(); const entries = await library.list(),status=library.status; library.close(); return {status,entries,finish:entries.find(entry => entry.identity.courseId === 'glass-river' && entry.finished)};});
  evidence.attemptPersistence={status:persistedFinish.status,entries:persistedFinish.entries.map(({id,status,ticks,finished,recordingAvailable,identity})=>({id,status,ticks,finished,recordingAvailable,courseId:identity.courseId}))};
  const savedFinish=persistedFinish.finish;
  assert.ok(savedFinish,'Missing durable finished Glass River attempt: '+JSON.stringify(evidence.attemptPersistence));
  assert.equal(persistedFinish.status.durable,true,'Attempt retrieval uses IndexedDB, not memory');
  assert.equal(savedFinish.status, 'finished'); assert.equal(savedFinish.recordingAvailable, true); assert.equal(savedFinish.ticks, evidence.glassRiverWitness.ticks);
  await page.screenshot({path: 'artifacts/game-replay-handoff.png'});
  await page.goto('http://127.0.0.1:' + port + '/index.html?course=glass-river&test=1'); await page.waitForFunction(() => Boolean(window.websurfTest));
  assert.match(await page.locator('#ghost-status').textContent(), /PB ghost/);
  const fullIdentity = (await page.evaluate(() => websurfTest.state())).identity.key;
  await page.locator('#practice-options summary').click(); await page.selectOption('#practice-stage', '1'); await page.selectOption('#practice-face', '-1'); await page.fill('#practice-speed', '800');
  await page.click('#start-practice'); await page.waitForFunction(() => document.pointerLockElement && websurfTest.state().tick >= 12); await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.pointerLockElement);
  const practice = await page.evaluate(() => websurfTest.state());
  assert.equal(practice.run.status, 'assisted'); assert.match(practice.identity.courseId, /^practice-/); assert.notEqual(practice.identity.key, fullIdentity);
  await page.screenshot({path: 'artifacts/game-stage-practice.png'});
  await page.click('#return-course'); const restored = await page.evaluate(() => websurfTest.state());
  assert.equal(restored.identity.key, fullIdentity); assert.equal(restored.run.status, 'ready'); assert.equal(restored.tick, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('websurf-runs-v2')), pbBeforeSpectating);
  await page.selectOption('#practice-stage', '1'); await page.click('#start-practice'); await page.waitForFunction(() => document.pointerLockElement && websurfTest.state().tick >= 10); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.pointerLockElement);
  await page.evaluate(() => {const original = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) {if (this === sessionStorage && key === 'websurf-theatre-transfer-v1') throw new DOMException('Qualification: blocked session storage', 'QuotaExceededError'); return original.call(this, key, value);};});
  await page.locator('#options summary').click(); await page.click('#inspect-attempt'); await page.waitForURL('**/replay-theatre.html?attempt=*');
  await page.waitForFunction(() => !document.querySelector('#play-replay').disabled); assert.match(await page.locator('#run-context').textContent(), /assisted/);
  assert.equal(await page.evaluate(() => localStorage.getItem('websurf-runs-v2')), pbBeforeSpectating);
  const savedPractice = await page.evaluate(async () => {const {openAttemptLibrary} = await import('./attempt-library.mjs'); const library = await openAttemptLibrary(); const id = new URLSearchParams(location.search).get('attempt'), entry = await library.get(id); library.close(); return {status: entry.status, finished: entry.finished, ticks: entry.ticks};});
  assert.equal(savedPractice.status, 'assisted'); assert.equal(savedPractice.finished, false); assert.ok(savedPractice.ticks >= 10);
  evidence.replayHandoff = {finished: true, partialPractice: true, sourceAssistanceVisible: true, PBUnchanged: true, finishPersisted: true, blockedSessionStorageDurableFallback: true, savedPractice};
  evidence.sectionPractice = {separateIdentity: true, assisted: true, fullCourseRestored: true, PBUnchanged: true};
  await page.goto('http://127.0.0.1:' + port + '/index.html?course=glass-river&test=1'); await page.waitForFunction(() => Boolean(window.websurfTest));
  await page.setViewportSize({width: 980, height: 720});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({path: 'artifacts/game-compact.png'});
  console.log('Game screenshots and compact layout captured');
  await page.setViewportSize(viewport);
  await page.goto('http://127.0.0.1:' + port + '/lab.html');
  await page.click('#step'); assert.match(await page.locator('#stats').textContent(), /Tick 1/);
  await page.goto('http://127.0.0.1:' + port + '/workshop.html?test=1');
  await page.waitForFunction(() => Boolean(window.workshopTest));
  for (let i = 0; i < catalog.length; i++) {
    await page.selectOption('#template', String(i));
    assert.equal(await page.evaluate(() => workshopTest.validate().valid), true);
  }
  await page.click('#save'); assert.match(await page.locator('#status').textContent(), /Saved locally/);
  await page.click('#play'); await page.waitForURL('**/index.html?workshop=1');
  await page.waitForFunction(() => !document.querySelector('#play').disabled);
  assert.equal(await page.locator('#course').inputValue(), 'custom');
  console.log('Laboratory and Workshop playtest roundtrip passed');
  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(evidence.requestsOutsideHost, []);
  evidence.status = 'PASS'; evidence.browser = browser.version();
  evidence.commit = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  evidence.sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {encoding: 'utf8'}).trim());
  evidence.keyboardPointerLock = 'PASS'; evidence.workshopPlaytest = 'PASS';
  console.log('Chromium application PASS: ' + catalog.length + ' courses, visible WebGL, recorded keyboard/pointer input, full Glass River verified finish, replay handoff, partial practice inspection, pause/reset, Laboratory, all Workshop templates, save/playtest, no external runtime requests');
} catch (error) {
  evidence.status = 'FAIL'; evidence.failure = {name: error.name, message: error.message};
  throw error;
} finally {
  evidence.finishedAt = new Date().toISOString();
  await writeFile('artifacts/application-browser.json', JSON.stringify(evidence, null, 2) + '\n');
  await browser?.close(); server.kill();
}
