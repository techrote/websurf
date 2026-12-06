import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {rendererEvidenceSource} from './tools/renderer-evidence.mjs';

const port = 4286;
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  env: {...process.env, HOST: '127.0.0.1', PORT: String(port)}, stdio: ['ignore', 'pipe', 'pipe']
});
const evidence = {source: await rendererEvidenceSource('graphics-integration-browser.test.mjs'),
  scope: 'Graphics settings across actual WebGL/XenoFX/native WebGPU owner transitions. Hosted software adapter correctness, not physical GPU performance.'};
let browser;
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Graphics integration server did not start')), 10000);
    server.stdout.once('data', () => { clearTimeout(timeout); resolve(); });
    server.once('exit', code => { clearTimeout(timeout); reject(Error('Graphics integration server exited: ' + code)); });
  });
  browser = await chromium.launch({headless:true, args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader']});
  const page = await browser.newPage({viewport:{width:640, height:360}}), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/graphics-qa.html', route => route.fulfill({contentType:'text/html', body:'<!doctype html><body style="margin:0;overflow:hidden"></body>'}));
  await page.goto(`http://127.0.0.1:${port}/graphics-qa.html`);
  const result = await page.evaluate(async () => {
    const {createWorldRenderer} = await import('/render-world.mjs');
    const {compileCourse} = await import('/courses.mjs');
    const {createSimulation} = await import('/simulation.mjs');
    const {normaliseXenoProfile} = await import('/xenofx-profile.mjs');
    const view = createWorldRenderer({pixelRatio:1, resolutionScale:.5, backend:'webgl'});
    const compiled = compileCourse('training-ridge'), sim = createSimulation(compiled), state = JSON.stringify(sim.state);
    const options = {effects:0, environmentTime:1, dofEnabled:true, dofFocus:100, dofStrength:1, dofQuality:'high'};
    const draw = async () => { view.render(sim.state, options); await view.renderer.readyForReview?.(); return view.stats(); };
    view.load(compiled);
    const classic = await draw();
    await view.setEnvironment(normaliseXenoProfile({enabled:true, id:'graphics-merge-check', quality:'competitive', animationSpeed:0}));
    const environmental = await draw();
    await view.setEnvironment(null);
    const restored = await draw(), swaps = [];
    for (let cycle = 0; cycle < 2; cycle++) {
      await view.setBackend('webgpu');
      const native = await draw();
      view.setResolutionSettings(1, .75);
      const resized = await draw();
      await view.setBackend('webgl');
      const webgl = await draw();
      view.setResolutionSettings(1, .5);
      const back = await draw();
      swaps.push({native, resized, webgl, back, canvases:document.querySelectorAll('canvas').length});
    }
    const unchanged = state === JSON.stringify(sim.state);
    view.dispose(); view.dispose();
    return {classic, environmental, restored, swaps, unchanged, canvasesAfterDispose:document.querySelectorAll('canvas').length};
  });
  const resolution = (row, width, height) => {
    assert.deepEqual([row.bufferWidth, row.bufferHeight], [width, height]);
    assert.deepEqual(row.backend.renderingResolution, [width, height]);
  };
  assert.equal(result.classic.dof.active, true, result.classic.dof.reason);
  assert.equal(result.classic.backend.actualAntialias, false, 'DOF render target does not inherit default framebuffer MSAA');
  resolution(result.classic, 320, 180);
  assert.equal(result.environmental.environment.effective, true, result.environmental.environment.error);
  assert.equal(result.environmental.dof.active, false);
  assert.match(result.environmental.dof.reason, /XenoFX.*Classic/);
  assert.equal(result.restored.dof.active, true, 'Classic selection restores existing DOF preference');
  assert.equal(result.restored.geometries, result.classic.geometries, 'XenoFX teardown releases its geometry');
  assert.equal(result.restored.textures, result.classic.textures, 'XenoFX teardown releases its textures');
  for (const row of result.swaps) {
    if (process.env.WEBSURF_REQUIRE_WEBGPU) assert.equal(row.native.activeBackend, 'webgpu', row.native.backendReason);
    if (row.native.activeBackend === 'webgpu') {
      assert.equal(row.native.dof.active, false);
      assert.equal(row.native.dof.allocated, false, 'WebGL DOF owner was released during native switch');
      assert.match(row.native.dof.reason, /WebGL.*Classic/);
    }
    resolution(row.native, 320, 180); resolution(row.resized, 480, 270);
    resolution(row.webgl, 480, 270); resolution(row.back, 320, 180);
    assert.equal(row.webgl.dof.active, true, 'returning to WebGL binds DOF to the new renderer');
    assert.equal(row.back.dof.width, 320); assert.equal(row.back.dof.height, 180);
    assert.equal(row.canvases, 1, 'backend transitions retain one live canvas');
  }
  assert.equal(result.swaps[0].back.geometries, result.swaps[1].back.geometries);
  assert.equal(result.swaps[0].back.textures, result.swaps[1].back.textures);
  assert.equal(result.unchanged, true, 'presentation settings leave simulation state untouched');
  assert.equal(result.canvasesAfterDispose, 0);
  assert.deepEqual(errors, []);
  Object.assign(evidence, {status:'PASS', browser:browser.version(), result, pageErrors:errors});
  await mkdir('artifacts/xenoscape-graphics-integration', {recursive:true});
  await writeFile('artifacts/xenoscape-graphics-integration/qualification.json', JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({status:evidence.status, nativeBackends:result.swaps.map(row => row.native.activeBackend),
    resolutionScale:true, classicDOF:true, environmentalSuspension:true, restoredDOF:true, resourceLifetimes:true}));
} finally { await browser?.close(); server.kill(); }
