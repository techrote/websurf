import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const port = 4177, server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser, debugPage;
const fixture = { version: 2, id: 'product-qa-line', name: 'Product qualification line', theme: 0, mode: 'standard', launch: 1000,
  stages: [[0, 1000, 0, 0, 800, 400, 1.5, []]], stageProperties: [{ scenery: false, split: 'Halfway', finishDepth: 120 }], objects: [] };
try {
  await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Product test server did not start')), 10000); server.stdout.once('data', () => { clearTimeout(timer); resolve(); }); server.once('exit', code => { clearTimeout(timer); reject(Error('Product test server exited ' + code)); }); });
  browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  debugPage = page;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(fixture => {
    localStorage.setItem('websurf-workshop', JSON.stringify(fixture));
    if (window.AudioContext) { const Context = window.AudioContext; window.AudioContext = class extends Context { constructor(...args) { super(...args); window.audioTestContext = this; } }; }
  }, fixture);
  await page.goto(`http://127.0.0.1:${port}/index.html?workshop=1&test=1`);
  await page.waitForFunction(() => Boolean(window.websurfTest));
  const start = await page.evaluate(() => websurfTest.state()); assert.equal(start.run.status, 'ready');
  const finish = await page.evaluate(async () => { websurfTest.step(150); return websurfTest.whenVerified(); });
  assert.equal(finish.done, true); assert.equal(finish.run.result.clean, true); assert.equal(finish.run.verification.ok, true);
  assert.equal(finish.run.result.newBest, true); assert.equal(finish.run.result.resets, 0);
  assert.equal(await page.locator('#results').isVisible(), true); assert.match(await page.locator('#result-kind').textContent(), /PERSONAL BEST.*VERIFIED/);
  const replay = await page.evaluate(() => websurfTest.replay()), firstPB = finish.run.best.ticks;
  const downloadPromise = page.waitForEvent('download'); await page.click('#export-replay'); const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /66hz-replay\.json/); assert.equal(await download.failure(), null);
  await page.click('#close-results'); await page.click('#reset');
  await page.selectOption('#ghost', 'previous'); assert.match(await page.locator('#ghost-status').textContent(), /Previous ghost/);
  assert.equal((await page.evaluate(() => websurfTest.state())).identity.key, start.identity.key);
  await page.evaluate(() => { websurfTest.step(5); websurfTest.pause('Qualification pause'); });
  const assisted = await page.evaluate(async () => { websurfTest.step(150); return websurfTest.whenVerified(); }); assert.equal(assisted.done, true); assert.equal(assisted.run.result.clean, false);
  assert.equal(assisted.run.result.status, 'assisted'); assert.equal(assisted.run.best.ticks, firstPB);
  await page.click('#close-results'); await page.click('#reset');
  await page.selectOption('#rate', '100'); const changed = await page.evaluate(() => websurfTest.state());
  assert.notEqual(changed.identity.key, start.identity.key); assert.equal(changed.run.best, null); assert.equal(changed.tick, 0);
  const replayFile = { name: 'product-qa-replay.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replay)) };
  await page.locator('#replay-import').setInputFiles(replayFile);
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('Ghost import rejected'));
  assert.match(await page.locator('#notice').textContent(), /different course, physics version, tick rate or settings/);
  await page.selectOption('#rate', '66'); await page.locator('#replay-import').setInputFiles(replayFile);
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('Imported ghost verified'));
  assert.equal(await page.locator('#ghost').inputValue(), 'imported'); assert.match(await page.locator('#ghost-status').textContent(), /Imported ghost/);
  await page.locator('#options summary').click();
  await page.locator('#fov').evaluate(input => { input.value = '105'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#reducedMotion').check(); await page.locator('#audio').check();
  await page.waitForFunction(() => window.audioTestContext?.state === 'running');
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('websurf-settings-v2')));
  assert.equal(settings.fov, 105); assert.equal(settings.reducedMotion, true); assert.equal(settings.audio, true);
  assert.equal((await page.evaluate(() => websurfTest.state())).identity.key, start.identity.key, 'presentation options preserve physics identity');
  await page.selectOption('#fpsLimit','30');
  await page.selectOption('#frameScheduler','timer');
  await page.locator('#cameraHeightOffset').evaluate(input => { input.value = '24'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#fogStrength').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  const newGraphics = await page.evaluate(() => {
    websurfTest.view('first');
    const s = websurfTest.state(), r = websurfTest.renderState();
    return {offset: r.camera[1] - s.position[1], identity: s.identity.key, settings: JSON.parse(localStorage.getItem('websurf-settings-v2'))};
  });
  assert.equal(newGraphics.offset,24); assert.equal(newGraphics.identity,start.identity.key);
  await page.locator('#resolutionScale').fill('0.5');
  await page.waitForFunction(()=>websurfTest.renderState().pixelRatio<=.5);
  assert.equal((await page.evaluate(()=>websurfTest.state())).identity.key,start.identity.key);
  await page.locator('#showTelemetry').uncheck();assert.equal(await page.locator('#telemetry').isVisible(),false);
  await page.locator('#dofEnabled').check();await page.locator('#dofStrength').fill('0.8');
  await page.locator('#dofQuality').selectOption('high');
  const extra=await page.evaluate(()=>JSON.parse(localStorage.getItem('websurf-settings-v2')));
  assert.equal(extra.resolutionScale,.5);assert.equal(extra.showTelemetry,false);assert.equal(extra.dofEnabled,true);assert.equal(extra.dofStrength,.8);assert.equal(extra.dofQuality,'high');
  assert.equal(newGraphics.settings.fpsLimit,30); assert.equal(newGraphics.settings.frameScheduler,'timer'); assert.equal(newGraphics.settings.fogStrength,0);
  await page.locator('#antialias').uncheck(); assert.match(await page.locator('#context-status').textContent(), /reload to apply/);
  await page.click('#reset-graphics'); await page.click('#reset-camera');
  assert.equal(await page.locator('#fpsLimit').inputValue(),'0');
  assert.equal(await page.locator('#resolutionScale').inputValue(),'1');assert.equal(await page.locator('#showTelemetry').isChecked(),true);assert.equal(await page.locator('#dofEnabled').isChecked(),false);
  assert.equal(await page.locator('#frameScheduler').inputValue(),'refresh');
  assert.equal(await page.locator('#cameraHeightOffset').inputValue(),'0');
  await page.locator('#movement-gravity').fill('600');
  await page.locator('#movement-airAcceleration').fill('200');
  assert.equal((await page.evaluate(()=>websurfTest.state())).identity.key,start.identity.key,'unapplied draft is inert');
  await page.click('#apply-movement');
  const custom=await page.evaluate(()=>websurfTest.state());
  assert.equal(custom.tick,0); assert.notEqual(custom.identity.key,start.identity.key); assert.equal(custom.run.best,null);
  assert.equal(custom.identity.movementProfile.gravity,600);
  assert.equal(custom.identity.movementProfile.airAcceleration,200);
  await page.evaluate(()=>websurfTest.step(8));
  const customReplay=await page.evaluate(()=>websurfTest.replay());
  assert.equal(customReplay.identity.movementProfile.gravity,600);
  await page.click('#reset-movement');
  assert.equal((await page.evaluate(()=>websurfTest.state())).identity.key,start.identity.key);
  assert.equal((await page.evaluate(()=>websurfTest.state())).run.best.ticks,firstPB);
  // Re-import the Classic ghost so the existing later incompatible-rate check is meaningful.
  await page.locator('#replay-import').setInputFiles(replayFile);
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Imported ghost verified'));
  await page.locator('#keymap button').filter({ hasText: /^jump/ }).click(); await page.keyboard.press('j');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('websurf-settings-v2')).keymap.jump), 'KeyJ');
  await page.locator('#keymap button').filter({ hasText: /^jump/ }).click(); await page.keyboard.press('w');
  assert.match(await page.locator('#notice').textContent(), /already assigned/); await page.keyboard.press('Escape');
  await page.locator('#options summary').click();
  await page.selectOption('#rate', '100');
  assert.equal(await page.locator('#ghost option[value="imported"]').count(), 0, 'rate change clears the incompatible imported ghost');
  await page.selectOption('#course', '0'); await page.click('#play');
  await page.waitForFunction(() => document.pointerLockElement?.id === 'surf-canvas');
  await page.waitForFunction(() => websurfTest.state().tick > 2);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.pointerLockElement);
  assert.equal((await page.evaluate(() => websurfTest.state())).run.status, 'assisted');
  assert.match(await page.locator('#play').textContent(), /Continue.*assisted/);
  await page.click('#reset'); assert.equal((await page.evaluate(() => websurfTest.state())).run.status, 'ready');
  const fallback = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  fallback.on('pageerror', error => errors.push(error.message));
  await fallback.addInitScript(() => localStorage.setItem('websurf-workshop', '{malformed'));
  await fallback.goto(`http://127.0.0.1:${port}/index.html?workshop=1&test=1`);
  await fallback.waitForFunction(() => Boolean(window.websurfTest));
  assert.match(await fallback.locator('#notice').textContent(), /Workshop map unavailable/);
  assert.equal((await fallback.evaluate(() => websurfTest.state())).run.status, 'ready');
  await fallback.close();
  assert.deepEqual(errors, []);
  const result = { browser: await browser.version(), scope: 'Actual game UI and WebGL with an authored short Workshop fixture. No simulation state injection. Engineering evidence only, not owner acceptance.', fixture: fixture.name, finishTicks: finish.tick, verifiedPB: true, assistedExcluded: true, tickIdentity: true, replayImport: true, settingsIdentity: true, keymap: true, audioGesture: true, pointerLockPause: true, malformedWorkshopWarning: true, errors };
  if (process.env.WEBSURF_PRODUCT_EVIDENCE) { await mkdir(process.env.WEBSURF_PRODUCT_EVIDENCE, {recursive:true}); await writeFile(path.join(process.env.WEBSURF_PRODUCT_EVIDENCE, 'product-runtime.json'), JSON.stringify(result, null, 2) + '\n'); }
  console.log(JSON.stringify(result, null, 2));
  console.log('Game product workflow Chromium/WebGL PASS');
} catch (error) {
  if (debugPage) {
    console.log('Runtime failure state', JSON.stringify(await debugPage.evaluate(() => ({pointer: document.pointerLockElement?.id, classes: document.body.className, resultHidden: document.querySelector('#results')?.hidden, resultStyle: getComputedStyle(document.querySelector('#results')).display, menuHidden: document.querySelector('#menu')?.hidden, notice: document.querySelector('#notice')?.textContent, tick: window.websurfTest?.state().tick, runStatus: window.websurfTest?.state().run.status}))));
    if (process.env.WEBSURF_PRODUCT_EVIDENCE) { await mkdir(process.env.WEBSURF_PRODUCT_EVIDENCE, {recursive:true}); await debugPage.screenshot({path:path.join(process.env.WEBSURF_PRODUCT_EVIDENCE, 'product-runtime-failure.png')}); }
  }
  throw error;
} finally { await browser?.close(); server.kill(); }
