import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { PHYSICS_VERSION } from './simulation.mjs';
import { EVALUATION_PROTOCOL, CHECKS } from './evaluator.mjs';
import { getCourse } from './courses.mjs';

const port = 4183;
const server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Evaluator test server did not start')), 10000);
    server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    server.once('exit', code => { clearTimeout(timer); reject(Error('Evaluator test server exited ' + code)); });
  });
  browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-webgl', '--disable-software-rasterizer'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push({ method: request.method(), url: request.url() }));
  await page.goto(`http://127.0.0.1:${port}/evaluator.html`);
  await page.waitForSelector('#check-reference input[value="not-evaluated"]');
  assert.equal(await page.locator('.check-card').count(), 10);
  assert.equal(await page.locator('#progress-count').textContent(), '0 / 10');
  assert.match(await page.locator('#evaluation-status').textContent(), /not started/);
  assert.match(await page.locator('.hold-badge').textContent(), /DRAFT.*HOLD/);
  assert.equal(await page.locator('#attestation').isDisabled(), true);
  assert.equal(await page.locator('#check-reference input[value="not-evaluated"]').isChecked(), true);
  for (const href of new Set(CHECKS.flatMap(check => check.links.map(([,href]) => href)))) {
    const url = new URL(href, `http://127.0.0.1:${port}/`);
    assert.equal((await page.request.get(url.href)).status(), 200, 'every evaluator link resolves locally');
    if (url.searchParams.has('course')) assert.ok(getCourse(url.searchParams.get('course')));
  }

  const note = 'AUTOMATED FORM FIXTURE: no physical surf evaluation was performed.';
  await page.locator('#candidate').fill('AUTOMATED UI FIXTURE — not owner acceptance');
  await page.locator('#check-reference textarea').fill(note);
  await page.locator('#check-reference input[value="pass"]').check();
  assert.equal(await page.locator('#progress-count').textContent(), '1 / 10');
  assert.match(await page.locator('#evaluation-status').textContent(), /not confirmed/);
  await page.waitForFunction(note => JSON.parse(localStorage.getItem('websurf-owner-evaluator-v1') || '{}').checks?.reference?.notes === note, note);
  await page.reload();
  await page.waitForSelector('#check-reference textarea');
  assert.equal(await page.locator('#check-reference textarea').inputValue(), note);
  assert.equal(await page.locator('#check-reference input[value="pass"]').isChecked(), true);
  assert.equal(await page.locator('#progress-count').textContent(), '1 / 10');

  await page.selectOption('#context', 'owner-desktop');
  assert.equal(await page.locator('#attestation').isEnabled(), true);
  await page.locator('#attestation').check();
  assert.match(await page.locator('#evaluation-status').textContent(), /Owner observations recorded/);
  await page.selectOption('#context', 'hosted-cloud');
  assert.equal(await page.locator('#attestation').isDisabled(), true);
  assert.equal(await page.locator('#attestation').isChecked(), false);
  assert.match(await page.locator('#evaluation-status').textContent(), /Hosted observations only/);
  await page.selectOption('#context', 'owner-desktop');
  assert.equal(await page.locator('#attestation').isChecked(), false, 'returning to desktop context does not infer attestation');
  await page.locator('#attestation').check();
  await page.selectOption('#recommendation', 'ready-for-owner-review');

  const downloadPromise = page.waitForEvent('download');
  await page.click('#download');
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^websurf-owner-evaluation-\d{4}-\d{2}-\d{2}\.json$/);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(report.format, 'websurf-owner-evaluation');
  assert.equal(report.disposition, 'DRAFT/HOLD');
  assert.equal(report.ownerAcceptance, 'NOT_GRANTED_BY_THIS_REPORT');
  assert.equal(report.physicalEvaluation.acceptanceGranted, false);
  assert.equal(report.physicalEvaluation.answered, 1);
  assert.equal(report.physicalEvaluation.complete, false);
  assert.equal(report.evaluation.checks.reference.notes, note);
  assert.equal(report.environment.physicsVersion, PHYSICS_VERSION);
  assert.equal(report.protocol, EVALUATION_PROTOCOL);
  assert.deepEqual(report.prompts, CHECKS.map(({id,title,instruction,question}) => ({id,title,instruction,question})), 'export retains the exact assessed prompts');
  assert.equal(report.environment.viewport.width, 1440);
  assert.ok(report.environment.userAgent.length > 0 && report.environment.devicePixelRatio > 0);

  page.once('dialog', dialog => dialog.accept());
  await page.click('#reset');
  assert.equal(await page.locator('#progress-count').textContent(), '0 / 10');
  assert.match(await page.locator('#evaluation-status').textContent(), /not started/);
  assert.equal(await page.locator('#attestation').isChecked(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'compact layout must not scroll horizontally');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => scrollTo(0, 0));
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/evaluator.png', fullPage: true });
  assert.equal(await page.locator('canvas').count(), 0, 'the evaluator never creates a graphics canvas');
  assert.equal(requests.some(request => /(?:game\.mjs|render-world\.mjs|three\.module\.js)/.test(request.url)), false, 'no game or WebGL module is loaded');
  assert.equal(requests.some(request => request.method !== 'GET'), false, 'form answers are never posted');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ browser: await browser.version(), webgl: 'disabled', checks: 10, initialNotEvaluated: true, persistence: true, attestationGating: true, exportNeverAccepts: true, compactOverflow: false, screenshot: 'artifacts/evaluator.png', errors }, null, 2));
  console.log('Owner evaluator static-browser UI qualification PASS');
} finally { await browser?.close(); server.kill(); }
