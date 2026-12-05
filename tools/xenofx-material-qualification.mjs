import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const port = Number(process.env.XENO_TEST_PORT || 4185);
const server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('error', reject); });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] });
  const page = await browser.newPage(), consoleErrors = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${port}/build-info.mjs`);
  const result = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter(); if (!adapter) return { status: 'unsupported' };
    const device = await adapter.requestDevice(), errors = [];
    device.addEventListener('uncapturederror', event => errors.push(event.error.message));
    const { createWebGPUXenoEffects } = await import('./xenofx-webgpu.mjs');
    const { packXenoParams, WGSL_MATERIAL_FUNCTIONS, WGSL_FIELD_NOISE } = await import('./xenofx-shaders.mjs');
    const { normaliseXenoProfile } = await import('./xenofx-profile.mjs');
    const { planXenoWorkload } = await import('./xenofx-cache.mjs');
    const fx = await createWebGPUXenoEffects({ device, format: 'rgba8unorm' });
    const source = `struct XenoParams{p:array<vec4f,48>};@group(3) @binding(0) var<uniform> xp:XenoParams;fn sat(v:f32)->f32{return clamp(v,0.0,1.0);}` + WGSL_FIELD_NOISE + WGSL_MATERIAL_FUNCTIONS + `
      struct Vertex{@builtin(position) position:vec4f,@location(0) uv:vec2f};
      @vertex fn vs(@builtin(vertex_index) index:u32)->Vertex{let p=vec2f(f32((index<<1u)&2u),f32(index&2u));var o:Vertex;o.position=vec4f(p*2.0-1.0,0.0,1.0);o.uv=p;return o;}
      @fragment fn fs(v:Vertex)->@location(0) vec4f{return vec4f(xenoMaterial(vec3f(.25,.5,.75),vec3f((v.uv-.5)*3000.0,0.0),normalize(vec3f(.2,.3,1.0)),vec3f(0.0,0.0,1000.0),1.0),1.0);}`;
    const module = device.createShaderModule({ label: 'Noixtur and spectral material specimen', code: source });
    const info = await module.getCompilationInfo();
    if (info.messages.some(message => message.type === 'error')) throw Error(JSON.stringify(info.messages));
    const pipeline = await device.createRenderPipelineAsync({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] }, primitive: { topology: 'triangle-list' } });
    const target = device.createTexture({ size: [32, 16], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const read = device.createBuffer({ size: 32 * 16 * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const rows = [];
    function half(word) { const sign = word & 0x8000 ? -1 : 1, exponent = word >> 10 & 31, fraction = word & 1023; return sign * (exponent ? (1 + fraction / 1024) * 2 ** (exponent - 15) : fraction * 2 ** -24); }
    const cases=[...['perlin','billow','ridge','weave'].map(pattern=>({id:'legacy-'+pattern,pattern,style:'spectral',blend:'overlay'})),{id:'strata',pattern:'ridge',style:'strata',blend:'hard-light'},{id:'fissure',pattern:'weave',style:'fissure',blend:'difference'},{id:'prism',pattern:'ridge',style:'prism',blend:'color-dodge'},{id:'burn',pattern:'billow',style:'strata',blend:'color-burn'}];
    for (const {id,pattern,style,blend} of cases) {
      const profile = normaliseXenoProfile({ enabled: true, quality: 'balanced', intensity: 4, material: { style, pattern, amount: 1, detail:.9, iridescence: 2, reflection: 2, emission: 4, contrast: 3, blend } });
      fx.setProfile(profile); const bindings = fx.prepare({ width: 32, height: 16 });
      const params = packXenoParams(profile, { time: 0, width: 32, height: 16 }, planXenoWorkload(profile, 32, 16), { atlasReady: true, skyReady: false });
      device.queue.writeBuffer(fx.uniformBuffer, 0, params);
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(3), entries: [
        { binding: 0, resource: { buffer: bindings.uniformBuffer } }, { binding: 1, resource: bindings.detailView },
        { binding: 2, resource: bindings.detailSampler }, { binding: 3, resource: bindings.skyViews[0] },
        { binding: 4, resource: bindings.skyViews[1] }, { binding: 5, resource: bindings.skySampler },
      ] });
      const encoder = device.createCommandEncoder(), pass = encoder.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipeline); pass.setBindGroup(3, group); pass.draw(3); pass.end();
      encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: 256, rowsPerImage: 16 }, [32, 16]);
      device.queue.submit([encoder.finish()]); await read.mapAsync(GPUMapMode.READ);
      const words = new Uint16Array(read.getMappedRange()), minimum = [Infinity, Infinity, Infinity], maximum = [0, 0, 0]; let hash = 2166136261, invalidWords=0;
      for (let i = 0; i < words.length; i++) { hash = Math.imul(hash ^ words[i], 16777619) >>> 0; if((words[i]&0x7c00)===0x7c00)invalidWords++; const c = i % 4; if (c < 3) { const value = half(words[i]); minimum[c] = Math.min(minimum[c], value); maximum[c] = Math.max(maximum[c], value); } }
      read.unmap(); rows.push({ id,pattern,style,blend,minimum,maximum,invalidWords,hash:hash.toString(16),atlasBytes:fx.stats().materialAtlasBytes });
    }
    fx.setProfile(normaliseXenoProfile({ enabled: false })); fx.prepare({ width: 32, height: 16 });
    await device.queue.onSubmittedWorkDone(); const disabled = fx.stats(); fx.dispose(); read.destroy(); target.destroy();
    const protectedFaces = rows.every(row => row.minimum.every((value, c) => value >= [.25, .5, .75][c] * .65 - .001));
    const distinct = new Set(rows.map(row => row.hash)).size;
    return { status: !errors.length && protectedFaces && rows.every(row=>row.invalidWords===0) && distinct === cases.length && !disabled.materialAtlas ? 'pass' : 'fail', rows, protectedFaces, distinct, disabledAtlas: disabled.materialAtlas, errors };
  });
  result.consoleErrors = consoleErrors;
  result.evidenceBoundary = 'Actual native WGSL sampling of transplanted multichannel atlas and material blend/Fresnel path on Chromium SwiftShader; 65% linear source-colour retention tested at maximum intensity on rideable faces';
  await mkdir('docs/evidence/xenoscape-001', { recursive: true });
  await writeFile('docs/evidence/xenoscape-001/synthesis-materials.json', JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'pass' || consoleErrors.length) process.exitCode = 1;
} finally { await browser?.close(); server.kill(); }
