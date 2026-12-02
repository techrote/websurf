import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {normaliseXenoProfile, exportXenoProfile} from './xenofx-profile.mjs';
const port = Number(process.env.WEBSURF_XENO_PORT || 4190), requested = process.argv.find(arg=>arg.startsWith('--backend='))?.slice(10) || process.env.WEBSURF_XENO_BACKEND || 'webgpu';
const directory = process.env.WEBSURF_XENO_EVIDENCE || 'artifacts/xenoscape-integration-' + requested;
const server = spawn(process.execPath, ['tools/serve.mjs', ...(process.env.WEBSURF_STATIC_ROOT ? [process.env.WEBSURF_STATIC_ROOT] : [])], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1'}, stdio: ['ignore', 'pipe', 'pipe']});
let browser;
const evidence = {startedAt: new Date().toISOString(), source: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(), requested,
  sourceDirty: Boolean(execFileSync('git', ['status', '--porcelain'], {encoding: 'utf8'}).trim()),
  scope: 'Hosted Chromium software rendering. No owner Windows, Firefox GPU or physical display acceptance.', viewport: {width: 960, height: 640}, profiles: [], errors: [], externalRequests: []};
try {
  await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Xenoscape test server timeout')), 10000); server.stdout.once('data', () => {clearTimeout(timer); resolve();}); server.once('exit', code => {clearTimeout(timer); reject(Error('Server exited ' + code));}); });
  browser = await chromium.launch({headless: true, args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(requested === 'webgpu' ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] : [])]});
  evidence.browser = await browser.version();
  const context = await browser.newContext({viewport: evidence.viewport, acceptDownloads: true});
  await context.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('websurf-settings-v2', JSON.stringify({version: 2, pixelRatio: 1, fpsLimit: 30})); });
  const page = await context.newPage();
  page.on('pageerror', error => evidence.errors.push(error.message)); page.on('console', event => {if (event.type() === 'error') evidence.errors.push(event.text());});
  await page.route('**/*', route => { const url = new URL(route.request().url()); if (url.hostname === '127.0.0.1') return route.continue(); evidence.externalRequests.push(url.href); return route.abort(); });
  await page.goto(`http://127.0.0.1:${port}/index.html?test=1&renderer=${requested}&environment=classic`);
  await page.waitForFunction(() => Boolean(window.websurfTest), null, {timeout: 60000});
  evidence.initial = await page.evaluate(() => websurfTest.whenEnvironmentReady());
  assert.equal(evidence.initial.activeBackend, requested, 'requested hosted backend genuinely initializes');
  assert.equal(await page.locator('#world > canvas').count(), 1);
  await page.click('#open-xenofx'); assert.ok(await page.locator('#xeno-preset option').count() >= 25);
  await page.selectOption('#xeno-preset', 'xenocanyon'); await page.selectOption('#xeno-quality', 'performance');
  await page.evaluate(() => websurfTest.whenEnvironmentReady()); await page.waitForFunction(() => websurfTest.metrics().xenofx.profile.quality === 'performance');
  assert.equal((await page.evaluate(() => websurfTest.metrics())).xenofx.profile.id, 'xenocanyon');
  await page.locator('.xeno-management > summary').click();
  await page.fill('#xeno-profile-name', 'Hosted integration profile'); await page.getByRole('button', {name: 'Save', exact: true}).click();
  await page.waitForFunction(() => document.getElementById('xeno-status').textContent.includes('saved'));
  const savedId = await page.locator('#xeno-preset').inputValue(); assert.match(savedId, /^user-/);
  await page.getByRole('button', {name: 'Duplicate', exact: true}).click();
  const duplicateId = await page.locator('#xeno-preset').inputValue(); assert.notEqual(savedId, duplicateId);
  await page.fill('#xeno-profile-name', 'Renamed hosted profile'); await page.getByRole('button', {name: 'Rename', exact: true}).click();
  assert.equal(await page.locator('#xeno-profile-name').inputValue(), 'Renamed hosted profile');
  await page.locator('#xeno-import').setInputFiles({name: 'malformed.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"websurf-xenofx","version":98}')});
  await page.waitForFunction(() => document.getElementById('xeno-status').textContent.includes('rejected'));
  assert.equal(await page.locator('#xeno-preset').inputValue(), duplicateId, 'failed import is atomic');
  const imported = normaliseXenoProfile({id: 'fixture', name: 'Imported host profile', enabled: true, quality: 'competitive', sky: {family: 'aurora'}});
  await page.locator('#xeno-import').setInputFiles({name: 'fixture.xenofx.json', mimeType: 'application/json', buffer: Buffer.from(exportXenoProfile(imported))});
  await page.waitForFunction(() => document.getElementById('xeno-profile-name').value === 'Imported host profile');
  const courseIdentity = (await page.evaluate(() => websurfTest.state())).identity.key;
  await page.getByRole('button', {name: 'Use for this course', exact: true}).click();
  assert.equal((await page.evaluate(() => websurfTest.state())).identity.key, courseIdentity, 'visual binding leaves run identity unchanged');
  await page.goto(`http://127.0.0.1:${port}/index.html?test=1&renderer=${requested}`); await page.waitForFunction(() => Boolean(window.websurfTest)); await page.evaluate(() => websurfTest.whenEnvironmentReady());
  assert.equal((await page.evaluate(() => websurfTest.metrics())).xenofx.profile.name, 'Imported host profile');
  evidence.profileManagement = {save: true, duplicate: true, rename: true, malformedImportAtomic: true, validImport: true, courseBinding: true, reload: true};
  const classic = await page.evaluate(async () => { await websurfTest.environment('classic'); websurfTest.reset(); websurfTest.step(240, {strafe: 1, yaw: -.4}, false); return {state: websurfTest.state(), replay: websurfTest.replay()}; });
  for (const id of ['cellular-heavens', 'nebular-river', 'digital-abyss', 'phase-cathedral']) {
    const started = performance.now(); await page.evaluate(id => websurfTest.environment(id), id);
    const current = await page.evaluate(() => { websurfTest.reset(); websurfTest.step(240, {strafe: 1, yaw: -.4}, false); return {state: websurfTest.state(), replay: websurfTest.replay()}; });
    assert.deepEqual(current.state.position, classic.state.position, id + ' position independent of presentation');
    assert.deepEqual(current.state.velocity, classic.state.velocity, id + ' velocity independent of presentation');
    assert.equal(current.state.identity.key, classic.state.identity.key, id + ' run identity unchanged');
    assert.deepEqual(current.replay.frames, classic.replay.frames, id + ' recorded inputs unchanged');
    const rendered = await page.evaluate(() => { websurfTest.step(0); return websurfTest.renderState(); });
    assert.equal(rendered.environment.error, '', id + ' FX factory initialized'); assert.equal(rendered.activeBackend, requested); assert.ok(rendered.calls > 0, id + ' foreground draws remain present');
    evidence.profiles.push({id, initializationMs: performance.now() - started, rendered});
  }
  evidence.simulationIndependence = {ticks: 240, profiles: evidence.profiles.length, exactPosition: true, exactVelocity: true, exactInputRecording: true, sameRunIdentity: true};
  const before = await page.evaluate(() => websurfTest.metrics().xenofx.generation);
  await page.evaluate(() => websurfTest.reset()); assert.ok(await page.evaluate(() => websurfTest.metrics().xenofx.generation) > before, 'respawn invalidates history');
  await page.setViewportSize({width: 1000, height: 700}); await page.waitForFunction(() => websurfTest.renderState().width === 1000);
  await page.evaluate(() => websurfTest.environment('classic')); evidence.disabled = await page.evaluate(() => websurfTest.renderState());
  assert.equal(evidence.disabled.environment.enabled, false); assert.equal(evidence.disabled.environment.effects, null, 'disabled effects release their resource owner');
  await mkdir(directory, {recursive: true}); await page.screenshot({path: directory + '/integrated-editor.png'});
  evidence.historyInvalidation = {respawn: true, resize: true}; assert.deepEqual(evidence.externalRequests, []); assert.deepEqual(evidence.errors, []);
  evidence.result = 'PASS'; console.log('Xenoscape integrated ' + requested + ' application PASS');
} catch (error) { evidence.result = 'FAIL'; evidence.failure = error.stack; throw error; }
finally { await mkdir(directory, {recursive: true}); await writeFile(directory + '/qualification.json', JSON.stringify(evidence, null, 2) + '\n'); await browser?.close(); server.kill(); }
