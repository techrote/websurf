import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const port = Number(process.env.XENO_TEST_PORT || 4185);
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('error', reject); });
let browser;
try {
  const originalSource = await readFile('xenofx-glsl.mjs', 'utf8');
  const brokenSource = originalSource.replace('void main(){float lon=', 'void main(){INVALID_XENO_SHADER;float lon=');
  if (brokenSource === originalSource) throw Error('Shader fault injection did not find SkySynth entry point');
  browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 128, height: 96 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/xenofx-glsl.mjs', route => route.fulfill({ contentType: 'text/javascript', body: brokenSource }));
  await page.route('**/xeno-failure.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto(`http://127.0.0.1:${port}/xeno-failure.html`);
  const result = await page.evaluate(async () => {
    const T = await import('./vendor/three.module.js');
    const { createWebGLXenoEffects } = await import('./xenofx-webgl.mjs');
    const { normaliseXenoProfile } = await import('./xenofx-profile.mjs');
    const renderer = new T.WebGLRenderer({ antialias: false });
    renderer.setSize(128, 96); document.body.append(renderer.domElement);
    const scene = new T.Scene(); scene.background = new T.Color(.06, .13, .24);
    const camera = new T.PerspectiveCamera(65, 128 / 96, .1, 100); camera.position.set(0, 0, 5);
    const geometry = new T.BoxGeometry(2, 2, 2), material = new T.MeshStandardMaterial({ color: 0x77bbff });
    const mesh = new T.Mesh(geometry, material); scene.add(mesh, new T.HemisphereLight(0xffffff, 0x333333, 3));
    const gl = renderer.getContext();
    function capture() { const pixels = new Uint8Array(128 * 96 * 4); gl.readPixels(0, 0, 128, 96, gl.RGBA, gl.UNSIGNED_BYTE, pixels); return pixels; }
    renderer.render(scene, camera); const baseline = capture(), originalCompile = material.onBeforeCompile;
    let priorHandlerCalls = 0;
    const priorHandler = () => priorHandlerCalls++;
    renderer.debug.onShaderError = priorHandler;
    const fx = createWebGLXenoEffects({ renderer, scene, camera });
    fx.setProfile(normaliseXenoProfile({ enabled: true, quality: 'performance', material: { style: 'spectral' } }));
    const first = fx.render(scene, camera, { time: 0 }), firstStats = fx.stats(), recovered = capture();
    const second = fx.render(scene, camera, { time: 1 / 60 }), subsequent = capture();
    let firstPixelDifferences = 0, subsequentPixelDifferences = 0;
    for (let i = 0; i < baseline.length; i++) { if (baseline[i] !== recovered[i]) firstPixelDifferences++; if (baseline[i] !== subsequent[i]) subsequentPixelDifferences++; }
    const hooksRestored = material.onBeforeCompile === originalCompile;
    fx.dispose(); const handlerRestored = renderer.debug.onShaderError === priorHandler;
    geometry.dispose(); material.dispose(); renderer.dispose(); renderer.domElement.remove();
    return { first, second, firstStats, firstPixelDifferences, subsequentPixelDifferences, hooksRestored, handlerRestored, priorHandlerCalls };
  });
  result.pageErrors = pageErrors;
  result.status = !result.first && !result.second && result.firstStats.failed && result.firstStats.lastError.includes('compilation failed') &&
    result.firstPixelDifferences === 0 && result.subsequentPixelDifferences === 0 && result.hooksRestored && result.handlerRestored && result.priorHandlerCalls > 0 && !pageErrors.length ? 'pass' : 'fail';
  result.evidenceBoundary = 'Deliberately invalid optional SkySynth GLSL on Chromium ANGLE SwiftShader; baseline framebuffer compared byte-for-byte after same-frame and later-frame recovery';
  await mkdir('docs/evidence/xenoscape-001', { recursive: true });
  await writeFile('docs/evidence/xenoscape-001/synthesis-shader-failure.json', JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'pass') process.exitCode = 1;
} finally { await browser?.close(); server.kill(); }
