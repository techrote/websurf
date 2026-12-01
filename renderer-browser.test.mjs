import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const port = 4176;
const server = spawn(process.execPath, ['tools/serve.mjs'], { cwd: process.cwd(), env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(Error('Renderer test server did not start')), 10000); server.stdout.once('data', () => { clearTimeout(timeout); resolve(); }); server.once('exit', code => { clearTimeout(timeout); reject(Error('Renderer test server exited: ' + code)); }); });
  browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/renderer-qa.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;overflow:hidden"></body>' }));
  await page.goto(`http://127.0.0.1:${port}/renderer-qa.html`);
  const result = await page.evaluate(async () => {
    const { createWorldRenderer } = await import('/render-world.mjs'), { courses, compileCourse } = await import('/courses.mjs'), { createSimulation, sampleMotion } = await import('/simulation.mjs');
    const view = createWorldRenderer(), rows = [], lifecycle = [];
    window.rendererQA = { view, courses, compileCourse, createSimulation };
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const course of courses) {
        const compiled = compileCourse(course.id), sim = createSimulation(compiled, { hz: 66, launch: course.launch });
        view.load(compiled, course); view.render(sim.state, { overview: true });
        if (cycle === 0) rows.push({ id: course.id, ...view.stats() });
      }
      const c = compileCourse('training-ridge'), s = createSimulation(c, { hz: 66, launch: 450 });
      view.load(c, { theme: 0 }); view.render(s.state, {}); lifecycle.push(view.stats());
    }
    const compiled = compileCourse('foundry-ii'), sim = createSimulation(compiled, { hz: 66, launch: compiled.launch });
    view.load(compiled, { theme: 3 }); sim.state.time = 1.25; view.render(sim.state, { overview: true });
    const poses = [];
    view.scene.traverse(group => {
      if (!group.userData.courseObjectId) return;
      const object = compiled.objects.find(o => o.id === group.userData.courseObjectId), pose = sampleMotion(object, 1.25);
      poses.push({ id: object.id, actual: group.position.toArray(), expected: pose.pivot.map((n, i) => n + pose.offset[i]), yaw: group.rotation.y, expectedYaw: pose.yaw });
    });
    view.render(sim.state, { reducedMotion: true, fov: 95, effects: 1 });
    const camera = { actual: view.camera.position.toArray(), expected: sim.state.position, reducedMotionFov: view.camera.fov };
    view.render(sim.state, { reducedMotion: false, fov: 95, effects: 1 }); camera.speedFov = view.camera.fov;
    const gl = view.renderer.getContext(), pixels = new Uint8Array(1440 * 900 * 4); gl.readPixels(0, 0, 1440, 900, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const colors = new Set(); for (let i = 0; i < pixels.length; i += 32) colors.add((pixels[i] >> 4) + ':' + (pixels[i + 1] >> 4) + ':' + (pixels[i + 2] >> 4));
    return { expectedCourses: courses.length, rows, lifecycle, poses, camera, pixelColors: colors.size };
  });
  assert.equal(result.rows.length, result.expectedCourses); assert.ok(result.rows.length >= 18);
  for (const row of result.rows) { assert.ok(row.calls > 0 && row.triangles > 0 && row.courseChildren > 0, row.id + ' draws geometry'); assert.ok(row.camera.every(Number.isFinite)); }
  assert.ok(result.poses.length >= 4); for (const pose of result.poses) { assert.deepEqual(pose.actual, pose.expected, pose.id + ' position matches simulation'); assert.equal(pose.yaw, pose.expectedYaw, pose.id + ' yaw matches simulation'); }
  assert.deepEqual(result.camera.actual, result.camera.expected, 'camera never adds a second eye-height offset');
  assert.equal(result.camera.reducedMotionFov, 95); assert.ok(result.camera.speedFov > 95 && result.camera.speedFov <= 103);
  assert.equal(result.lifecycle[1].geometries, result.lifecycle[2].geometries, 'course switching releases geometry');
  assert.equal(result.lifecycle[1].textures, result.lifecycle[2].textures, 'course switching releases label textures');
  assert.ok(result.pixelColors > 10, 'WebGL canvas contains visible geometry colors');
  assert.deepEqual(errors, []);
  if (process.env.WEBSURF_RENDER_EVIDENCE) {
    const directory = process.env.WEBSURF_RENDER_EVIDENCE; await mkdir(directory, { recursive: true });
    for (const [id, overview] of [['training-ridge', false], ['glass-river', true], ['helix', true], ['foundry-ii', false]]) {
      await page.evaluate(({ id, overview }) => { const { view, compileCourse, createSimulation, courses } = rendererQA, course = courses.find(c => c.id === id), compiled = compileCourse(id), sim = createSimulation(compiled, { hz: 66, launch: course.launch }); view.load(compiled, course); view.render(sim.state, { overview }); }, { id, overview });
      await page.screenshot({ path: directory + '/' + id + '.png' });
    }
    await writeFile(directory + '/renderer-qualification.json', JSON.stringify(result, null, 2) + '\n');
  }
  await page.evaluate(() => rendererQA.view.dispose());
  assert.equal(await page.locator('canvas').count(), 0);
  console.log(JSON.stringify({ courses: result.rows.map(({ id, calls, triangles, dynamicObjects }) => ({ id, calls, triangles, dynamicObjects })), lifecycle: result.lifecycle.map(({ geometries, textures }) => ({ geometries, textures })), pixelColors: result.pixelColors, errors }, null, 2));
  console.log('Renderer Chromium/WebGL qualification PASS');
} finally { await browser?.close(); server.kill(); }
