import * as T from './vendor/three.module.js';
import { WORLD_SHADER, SKY_SHADER, PRESENT_SHADER } from './webgpu-world-shaders.mjs';
import { FXAA_WGSL } from './webgpu-fxaa.mjs';
import { createWebGPUTimer } from './webgpu-timing.mjs';
import {eligibleOpaqueDraw,createForegroundEncoder} from './webgpu-foreground-state.mjs';
import { RENDER_LIMITS, renderDimensions, createFrameHistory } from './renderer-policy.mjs';

const VERTEX_STRIDE = 44, OBJECT_BYTES = 256, FRAME_BYTES = 256;
const vertexLayout = { arrayStride: VERTEX_STRIDE, attributes: [
  { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' },
  { shaderLocation: 2, offset: 24, format: 'float32x2' }, { shaderLocation: 3, offset: 32, format: 'float32x3' }
] };
const alphaBlend = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } };
const align4 = value => Math.max(4, Math.ceil(value / 4) * 4);

async function shader(device, label, code) {
  const module = device.createShaderModule({ label, code });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(message => message.type === 'error');
  if (errors.length) throw Error(label + ': ' + errors.map(error => `${error.lineNum}:${error.linePos} ${error.message}`).join('; '));
  return module;
}

/** Public Three.js scene data in, one explicitly owned WebGPU device/queue out.
 * No Three internals, WebGL readbacks, second scene render, or simulation reads. */
export async function createWebGPUWorldDriver({ canvas = document.createElement('canvas'), antialias = false, onFatal = () => {}, gpu = navigator.gpu } = {}) {
  if (!gpu) throw Error('WebGPU is unavailable in this browser or secure context.');
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw Error('WebGPU did not provide a compatible adapter.');
  const requiredFeatures = adapter.features.has('timestamp-query') ? ['timestamp-query'] : [];
  const device = await adapter.requestDevice({ label: 'WebSurf Xenoscape presentation', requiredFeatures });
  const context = canvas.getContext('webgpu');
  if (!context) { device.destroy(); throw Error('A WebGPU canvas context could not be created.'); }
  const format = gpu.getPreferredCanvasFormat(), depthFormat = 'depth32float', colorFormat = 'rgba16float';
  let disposed = false, failed = false, ratio = 1, logicalWidth = 1, logicalHeight = 1, allocatedWidth = 0, allocatedHeight = 0;
  let colorTarget, depthTarget, colorView, depthView, aaTarget, aaView, aaGroup, presentGroup, drawBuffer, drawGroup, drawCapacity = 0;
  let geometryBytes = 0, textureBytes = 0, retiredBytes = 0, submitted = 0, completed = 0, skippedSubmissions = 0;
  let pendingResize = true, targetGenerations = 0;
  let effects = null, effectProfile = null, effectQuality = null, effectError = '', fatalError = null, sceneGeneration = 0, skippedMaterials = 0;
  const geometries = new Map(), textures = new Map(), retirements = new Set(), geometryDisposers = new Map(), textureDisposers = new Map();
  const cpu = createFrameHistory(), intervals = createFrameHistory(); let lastFrame = null;
  const info = { render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] };
  const viewProjection = new T.Matrix4(), inverseViewProjection = new T.Matrix4(), normal = new T.Matrix3(), normal4 = new T.Matrix4();
  const frustum = new T.Frustum(), spriteMatrix = new T.Matrix4(), spritePosition = new T.Vector3(), spriteScale = new T.Vector3(), spriteQuaternion = new T.Quaternion();
  const sortPosition = new T.Vector3(), geometryOrigin = new T.Vector3();
  const spriteGeometry = new T.PlaneGeometry(1, 1), frameData = new Float32Array(FRAME_BYTES / 4);
  let drawData = new Float32Array(0);
  const fatal = error => { if (disposed || failed) return; failed = true; fatalError = error instanceof Error ? error : Error(String(error)); onFatal(fatalError); };
  device.addEventListener('uncapturederror', event => { event.preventDefault?.(); fatal(Error('WebGPU validation: ' + event.error.message)); });
  device.lost.then(reason => { if (!disposed) fatal(Error('WebGPU device lost (' + reason.reason + '): ' + (reason.message || 'no detail'))); });
  device.pushErrorScope('validation');
  let timer;
  try {
    context.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const frameLayout = device.createBindGroupLayout({ label: 'WebSurf camera layout', entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', minBindingSize: 192 } }] });
    const objectLayout = device.createBindGroupLayout({ label: 'WebSurf object layout', entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 176 } }] });
    const textureLayout = device.createBindGroupLayout({ label: 'WebSurf surface texture layout', entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }] });
    const xenoLayout = device.createBindGroupLayout({label: 'WebSurf XenoFX material resources', entries: [
      {binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {type: 'uniform', minBindingSize: 768}},
      ...[1, 3, 4].map(binding => ({binding, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'float'}})),
      ...[2, 5].map(binding => ({binding, visibility: GPUShaderStage.FRAGMENT, sampler: {type: 'filtering'}}))
    ]});
    const neutralXenoBuffer = device.createBuffer({label: 'WebSurf neutral material parameters', size: 768, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const neutralXenoTexture = device.createTexture({label: 'WebSurf neutral material texture', size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
    device.queue.writeTexture({texture: neutralXenoTexture}, new Uint8Array(4), {bytesPerRow: 4}, [1, 1]);
    const neutralXenoView = neutralXenoTexture.createView(), neutralXenoSampler = device.createSampler({magFilter: 'linear', minFilter: 'linear'});
    function materialGroup(resources = {}) {
      return device.createBindGroup({layout: xenoLayout, entries: [
        {binding: 0, resource: {buffer: resources.uniformBuffer || neutralXenoBuffer}},
        {binding: 1, resource: resources.detailView || neutralXenoView}, {binding: 2, resource: resources.detailSampler || neutralXenoSampler},
        {binding: 3, resource: resources.skyViews?.[0] || neutralXenoView}, {binding: 4, resource: resources.skyViews?.[1] || neutralXenoView},
        {binding: 5, resource: resources.skySampler || neutralXenoSampler}
      ]});
    }
    const neutralXenoGroup = materialGroup(); let xenoGroup = null, materialGeneration = null;
    const frameBuffer = device.createBuffer({ label: 'WebSurf camera', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const frameGroup = device.createBindGroup({ layout: frameLayout, entries: [{ binding: 0, resource: { buffer: frameBuffer } }] });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [frameLayout, objectLayout, textureLayout, xenoLayout] });
    const worldModule = await shader(device, 'WebSurf foreground WGSL', WORLD_SHADER);
    const skyModule = await shader(device, 'WebSurf baseline sky WGSL', SKY_SHADER);
    const presentModule = await shader(device, 'WebSurf neutral present WGSL', PRESENT_SHADER);
    const pipelines = new Map();
    for (const topology of ['triangle-list', 'line-list', 'line-strip']) for (const transparent of [false, true]) for (const [depthTest, depthWrite] of [[true, false], [true, true], [false, false]]) {
      const key = `${topology}:${+transparent}:${+depthWrite}:${+depthTest}`;
      pipelines.set(key, await device.createRenderPipelineAsync({ label: 'WebSurf ' + key, layout: pipelineLayout,
        vertex: { module: worldModule, entryPoint: 'vs', buffers: [vertexLayout] },
        fragment: { module: worldModule, entryPoint: 'fs', targets: [{ format: colorFormat, ...(transparent ? { blend: alphaBlend } : {}) }] },
        primitive: { topology, cullMode: 'none', ...(topology === 'line-strip' ? { stripIndexFormat: 'uint32' } : {}) },
        depthStencil: { format: depthFormat, depthWriteEnabled: depthWrite, depthCompare: depthTest ? 'less-equal' : 'always', ...(topology === 'triangle-list' && depthWrite ? {depthBias: 1, depthBiasSlopeScale: 1} : {}) }
      }));
    }
    // Only the two closed, opaque geological formations use this entry point.
    // Ordinary foreground pipelines, material uniforms and depth convention
    // are unchanged. Back-face culling and an opaque fragment entry permit
    // hardware depth rejection before unnecessary fragment work.
    const opaquePipeline=await device.createRenderPipelineAsync({label:'WebSurf opaque untextured foreground',layout:pipelineLayout,
      vertex:{module:worldModule,entryPoint:'vs',buffers:[vertexLayout]},
      fragment:{module:worldModule,entryPoint:'fsOpaque',targets:[{format:colorFormat}]},
      primitive:{topology:'triangle-list',cullMode:'none'},
      depthStencil:{format:depthFormat,depthWriteEnabled:true,depthCompare:'less-equal',depthBias:1,depthBiasSlopeScale:1}});
    const terrainPipeline=await device.createRenderPipelineAsync({label:'WebSurf opaque geological terrain',layout:pipelineLayout,
      vertex:{module:worldModule,entryPoint:'vs',buffers:[vertexLayout]},
      fragment:{module:worldModule,entryPoint:'fsTerrain',targets:[{format:colorFormat}]},
      primitive:{topology:'triangle-list',cullMode:'back'},
      depthStencil:{format:depthFormat,depthWriteEnabled:true,depthCompare:'less-equal',depthBias:1,depthBiasSlopeScale:1}});
    const skyPipeline = await device.createRenderPipelineAsync({ label: 'WebSurf baseline sky', layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }), vertex: { module: skyModule, entryPoint: 'vs' }, fragment: { module: skyModule, entryPoint: 'fs', targets: [{ format: colorFormat }] }, primitive: { topology: 'triangle-list' }, depthStencil: { format: depthFormat, depthWriteEnabled: false, depthCompare: 'always' } });
    const presentPipeline = await device.createRenderPipelineAsync({ label: 'WebSurf neutral presentation', layout: 'auto', vertex: { module: presentModule, entryPoint: 'vs' }, fragment: { module: presentModule, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } });
    let fxaaPipeline = null;
    if (antialias) {
      const aaModule = await shader(device, 'WebSurf FXAA WGSL', FXAA_WGSL);
      fxaaPipeline = await device.createRenderPipelineAsync({label: 'WebSurf FXAA', layout: 'auto', vertex: {module: aaModule, entryPoint: 'vs'}, fragment: {module: aaModule, entryPoint: 'fs', targets: [{format}]}, primitive: {topology: 'triangle-list'}});
    }
    const aaSampler = antialias ? device.createSampler({magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'}) : null;
    const white = device.createTexture({ label: 'WebSurf white texture', size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
    const defaultSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    const whiteGroup = device.createBindGroup({ layout: textureLayout, entries: [{ binding: 0, resource: white.createView() }, { binding: 1, resource: defaultSampler }] });
    timer = createWebGPUTimer(device); info.programs = Array.from(pipelines.keys()).concat(['opaque-untextured', 'terrain', 'sky', 'present'], antialias ? ['fxaa'] : []);
    const error = await device.popErrorScope(); if (error) throw Error('WebGPU initialization: ' + error.message);

    function retire(resource, bytes = 0) {
      if (!resource) return;
      if (disposed) { resource.destroy(); return; }
      retiredBytes += bytes;
      const retirement = device.queue.onSubmittedWorkDone().catch(() => {}).then(() => { resource.destroy(); retiredBytes = Math.max(0, retiredBytes - bytes); retirements.delete(retirement); });
      retirements.add(retirement);
    }
    function reserveDraws(count) {
      if (count <= drawCapacity) return;
      if (count > RENDER_LIMITS.maxDraws) throw Error('WebGPU draw budget exceeded (' + count + ').');
      const capacity = Math.min(RENDER_LIMITS.maxDraws, Math.max(64, 2 ** Math.ceil(Math.log2(count))));
      const buffer = device.createBuffer({ label: 'WebSurf object uniforms', size: capacity * OBJECT_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const group = device.createBindGroup({ layout: objectLayout, entries: [{ binding: 0, resource: { buffer, size: 176 } }] });
      retire(drawBuffer, drawCapacity * OBJECT_BYTES); drawBuffer = buffer; drawGroup = group; drawCapacity = capacity; drawData = new Float32Array(capacity * OBJECT_BYTES / 4);
    }
    reserveDraws(64);

    function releaseGeometry(geometry) {
      const entry = geometries.get(geometry); if (!entry) return;
      retire(entry.vertexBuffer, entry.vertexBytes); retire(entry.indexBuffer, entry.indexBytes); geometryBytes -= entry.vertexBytes + entry.indexBytes; geometries.delete(geometry);
      const listener = geometryDisposers.get(geometry); if (listener) geometry.removeEventListener('dispose', listener); geometryDisposers.delete(geometry);
    }
    function geometryEntry(geometry) {
      const position = geometry.getAttribute('position'); if (!position?.count) return null;
      const normals = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv'), color = geometry.getAttribute('color'), index = geometry.getIndex();
      const signature = [position.version, normals?.version, uv?.version, color?.version, index?.version, position.count, index?.count].join(':');
      let entry = geometries.get(geometry); if (entry?.signature === signature && entry.position === position && entry.normals === normals && entry.uv === uv && entry.color === color && entry.index === index) return entry;
      const interleaved = new Float32Array(position.count * VERTEX_STRIDE / 4);
      for (let i = 0, offset = 0; i < position.count; i++, offset += 11) interleaved.set([position.getX(i), position.getY(i), position.getZ(i), normals?.getX(i) ?? 0, normals?.getY(i) ?? 1, normals?.getZ(i) ?? 0, uv?.getX(i) ?? 0, uv?.getY(i) ?? 0, color?.getX(i) ?? 1, color?.getY(i) ?? 1, color?.getZ(i) ?? 1], offset);
      const indices = index ? new Uint32Array(index.array) : null;
      const vertexBytes = align4(interleaved.byteLength), indexBytes = indices ? align4(indices.byteLength) : 0, oldBytes = entry ? entry.vertexBytes + entry.indexBytes : 0;
      if (geometryBytes - oldBytes + vertexBytes + indexBytes > RENDER_LIMITS.geometryBytes) throw Error('WebGPU geometry allocation budget exceeded.');
      if (!entry || entry.vertexBytes !== vertexBytes || entry.indexBytes !== indexBytes) {
        if (entry) releaseGeometry(geometry);
        entry = { vertexBuffer: device.createBuffer({ label: 'WebSurf geometry ' + geometry.id, size: vertexBytes, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }), indexBuffer: indices ? device.createBuffer({ label: 'WebSurf index ' + geometry.id, size: indexBytes, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }) : null, vertexBytes, indexBytes };
        geometries.set(geometry, entry); geometryBytes += vertexBytes + indexBytes;
        const listener = () => releaseGeometry(geometry); geometryDisposers.set(geometry, listener); geometry.addEventListener('dispose', listener);
      }
      device.queue.writeBuffer(entry.vertexBuffer, 0, interleaved); if (indices) device.queue.writeBuffer(entry.indexBuffer, 0, indices);
      Object.assign(entry, {signature, position, normals, uv, color, index, count: index ? index.count : position.count}); return entry;
    }
    function releaseTexture(texture) {
      const entry = textures.get(texture); if (!entry) return;
      retire(entry.texture, entry.bytes); textureBytes -= entry.bytes; textures.delete(texture);
      const listener = textureDisposers.get(texture); if (listener) texture.removeEventListener('dispose', listener); textureDisposers.delete(texture);
    }
    function textureEntry(texture) {
      if (!texture?.image) return null;
      let entry = textures.get(texture); if (entry?.version === texture.version) return entry;
      const image = texture.image, width = image.width || image.videoWidth, height = image.height || image.videoHeight;
      if (!(width > 0 && height > 0) || width > device.limits.maxTextureDimension2D || height > device.limits.maxTextureDimension2D) return null;
      const bytes = width * height * 4;
      if (textureBytes - (entry?.bytes || 0) + bytes > RENDER_LIMITS.textureBytes) throw Error('WebGPU surface texture budget exceeded.');
      if (entry) releaseTexture(texture);
      const gpuTexture = device.createTexture({ label: 'WebSurf surface ' + texture.id, size: [width, height], format: texture.colorSpace === T.SRGBColorSpace ? 'rgba8unorm-srgb' : 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      try { device.queue.copyExternalImageToTexture({ source: image, flipY: Boolean(texture.flipY) }, { texture: gpuTexture }, [width, height]); }
      catch (error) { gpuTexture.destroy(); throw Error('WebGPU surface upload: ' + error.message); }
      const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: texture.wrapS === T.RepeatWrapping ? 'repeat' : 'clamp-to-edge', addressModeV: texture.wrapT === T.RepeatWrapping ? 'repeat' : 'clamp-to-edge' });
      const group = device.createBindGroup({ layout: textureLayout, entries: [{ binding: 0, resource: gpuTexture.createView() }, { binding: 1, resource: sampler }] });
      entry = { texture: gpuTexture, group, bytes, version: texture.version }; textures.set(texture, entry); textureBytes += bytes;
      const listener = () => releaseTexture(texture); textureDisposers.set(texture, listener); texture.addEventListener('dispose', listener); return entry;
    }
    function resize() {
      const dims = renderDimensions(logicalWidth, logicalHeight, ratio, { ...RENDER_LIMITS, maxDimension: Math.min(RENDER_LIMITS.maxDimension, device.limits.maxTextureDimension2D) });
      pendingResize = false;
      if (allocatedWidth === dims.width && allocatedHeight === dims.height) return dims;
      canvas.width = dims.width; canvas.height = dims.height;
      const nextColor = device.createTexture({ label: 'WebSurf scene HDR color', size: [dims.width, dims.height], format: colorFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      const nextDepth = device.createTexture({ label: 'WebSurf scene depth', size: [dims.width, dims.height], format: depthFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      const nextAA = antialias ? device.createTexture({label: 'WebSurf pre-AA display color', size: [dims.width, dims.height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING}) : null;
      retire(aaTarget, allocatedWidth * allocatedHeight * 4); aaTarget = nextAA; aaView = nextAA?.createView();
      if (nextAA) aaGroup = device.createBindGroup({layout: fxaaPipeline.getBindGroupLayout(0), entries: [{binding: 0, resource: aaView}, {binding: 1, resource: aaSampler}]});
      retire(colorTarget, allocatedWidth * allocatedHeight * 8); retire(depthTarget, allocatedWidth * allocatedHeight * 4);
      colorTarget = nextColor; depthTarget = nextDepth; colorView = colorTarget.createView(); depthView = depthTarget.createView(); allocatedWidth = dims.width; allocatedHeight = dims.height;
      targetGenerations++;
      presentGroup = device.createBindGroup({ layout: presentPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: colorView }] });
      effects?.resize?.(dims.width, dims.height); effects?.invalidate?.('resize'); return dims;
    }
    function render(scene, camera, options = {}) {
      if (disposed || failed) return {submitted: false, reason: disposed ? 'disposed' : 'backend-failed'};
      if (submitted - completed >= 2) { skippedSubmissions++; return {submitted: false, reason: 'gpu-backlog'}; }
      const start = performance.now(); if (lastFrame !== null) intervals.record(start - lastFrame); lastFrame = start;
      resize(); scene.updateMatrixWorld(); camera.updateMatrixWorld();
      let activeEffects = effects && effectProfile && effectQuality?.enabled !== false && !effectError;
      if (activeEffects) {
        try {
          effects.prepare?.({width: allocatedWidth, height: allocatedHeight, quality: effectQuality});
          const resources = effects.materialResources;
          if (resources && (materialGeneration !== resources.generation || !xenoGroup)) { xenoGroup = materialGroup(resources); materialGeneration = resources.generation; }
        } catch (error) { effectError = error.message; effects.invalidate?.('material-preparation-error'); activeEffects = false; }
      }
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); inverseViewProjection.copy(viewProjection).invert(); frustum.setFromProjectionMatrix(viewProjection);
      frameData.set(viewProjection.elements, 0); frameData.set(inverseViewProjection.elements, 16);
      frameData.set([camera.position.x, camera.position.y, camera.position.z, options.time || 0], 32); frameData.set([allocatedWidth, allocatedHeight, camera.near, camera.far], 36);
      const fogColor = scene.fog?.color || scene.background || new T.Color(0x101c2a);
      frameData.set([fogColor.r, fogColor.g, fogColor.b, scene.fog?.density || 0], 40); frameData.set([-1, 3, 2, 1.28], 44); device.queue.writeBuffer(frameBuffer, 0, frameData);
      const draws = []; skippedMaterials = 0;
      scene.traverseVisible(object => {
        if (!(object.isMesh || object.isLine || object.isSprite)) return;
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        if (!objectMaterials.some(material => material && material.visible !== false && material.opacity > 0 && !material.isShaderMaterial && !material.isRawShaderMaterial)) {
          if (!object.userData.decorative && objectMaterials.some(material => material?.isShaderMaterial || material?.isRawShaderMaterial)) skippedMaterials++;
          return;
        }
        if (object.frustumCulled && !object.isSprite && !frustum.intersectsObject(object)) return;
        const geometry = object.isSprite ? spriteGeometry : object.geometry, entry = geometryEntry(geometry); if (!entry) return;
        const drawStart = Math.max(0, geometry.drawRange.start || 0), drawEnd = Math.min(entry.count, drawStart + (Number.isFinite(geometry.drawRange.count) ? geometry.drawRange.count : entry.count));
        if (drawEnd <= drawStart) return;
        let matrix = object.matrixWorld;
        if (object.isSprite) { object.getWorldPosition(spritePosition); object.getWorldScale(spriteScale); camera.getWorldQuaternion(spriteQuaternion); spriteMatrix.compose(spritePosition, spriteQuaternion, spriteScale); matrix = spriteMatrix.clone(); }
        const groups = Array.isArray(object.material) ? geometry.groups : [{start: drawStart, count: drawEnd - drawStart, materialIndex: 0}];
        for (const group of groups) {
          const material = Array.isArray(object.material) ? object.material[group.materialIndex] : object.material;
          if (!material || material.visible === false || material.opacity <= 0) continue;
          if (material.isShaderMaterial || material.isRawShaderMaterial) { if (!object.userData.decorative) skippedMaterials++; continue; }
          const start = Math.max(drawStart, group.start), count = Math.max(0, Math.min(drawEnd, group.start + group.count) - start); if (!count) continue;
          const center = geometry.boundingSphere?.center || geometryOrigin;
          sortPosition.copy(center).applyMatrix4(matrix).applyMatrix4(camera.matrixWorldInverse);
          draws.push({ object, material, matrix, entry, start, count, cameraDepth: -sortPosition.z, texture: textureEntry(material.map), topology: object.isLineSegments ? 'line-list' : object.isLine ? 'line-strip' : 'triangle-list' });
        }
      });
      draws.sort((a, b) => (Number(a.material.transparent) - Number(b.material.transparent)) || a.object.renderOrder - b.object.renderOrder || (a.material.transparent ? b.cameraDepth - a.cameraDepth : a.cameraDepth - b.cameraDepth));
      reserveDraws(draws.length);
      for (let i = 0; i < draws.length; i++) {
        const draw = draws[i], offset = i * OBJECT_BYTES / 4, material = draw.material; drawData.set(draw.matrix.elements, offset);
        normal.getNormalMatrix(draw.matrix); const n = normal.elements; normal4.set(n[0], n[3], n[6], 0, n[1], n[4], n[7], 0, n[2], n[5], n[8], 0, 0, 0, 0, 1); drawData.set(normal4.elements, offset + 16);
        const color = material.color || new T.Color(0xffffff); drawData.set([color.r, color.g, color.b, material.opacity ?? 1], offset + 32);
        drawData.set([material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial ? 1 : 0, material.userData?.websurfKind === 'ramp' ? 1 : 0, material.fog === false ? 0 : 1, draw.texture ? 1 : 0], offset + 36);
        const emission = material.emissive; drawData.set([emission?.r || 0, emission?.g || 0, emission?.b || 0, material.emissiveIntensity ?? 1], offset + 40);
      }
      if (draws.length) device.queue.writeBuffer(drawBuffer, 0, drawData, 0, draws.length * OBJECT_BYTES / 4);
      const encoder = device.createCommandEncoder({ label: 'WebSurf frame ' + submitted }), timing = timer.begin(submitted);
      const pass = encoder.beginRenderPass({ label: 'WebSurf foreground geometry', colorAttachments: [{ view: colorView, clearValue: { r: fogColor.r, g: fogColor.g, b: fogColor.b, a: 1 }, loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' }, timestampWrites: timer.writes(timing, 0) });
      pass.setBindGroup(0, frameGroup); if (options.atmosphere !== false && !activeEffects) { pass.setPipeline(skyPipeline); pass.draw(3); }
      pass.setBindGroup(3, activeEffects && xenoGroup ? xenoGroup : neutralXenoGroup);
      info.render.calls = 0; info.render.triangles = 0; info.render.lines = 0; info.render.terrainCalls=0; info.render.terrainTriangles=0; info.render.opaqueCalls=0;
      const foreground=createForegroundEncoder(pass,drawGroup);
      for (let i = 0; i < draws.length; i++) {
        const draw = draws[i], depthTest = draw.material.depthTest !== false, depthWrite = depthTest && draw.material.depthWrite !== false;
        const terrain=draw.object.userData.xenoscapeTerrain&&draw.material.userData?.websurfTerrain===true&&draw.topology==='triangle-list'&&!draw.material.transparent&&depthWrite&&depthTest&&!draw.texture;
        const opaque=!terrain&&eligibleOpaqueDraw(draw,depthTest,depthWrite);
        const pipeline=terrain?terrainPipeline:opaque?opaquePipeline:pipelines.get(`${draw.topology}:${+Boolean(draw.material.transparent)}:${+depthWrite}:${+depthTest}`);
        if(terrain){info.render.terrainCalls++;info.render.terrainTriangles+=draw.count/3;}
        if(opaque)info.render.opaqueCalls++;
        foreground.draw(pipeline,draw.texture?.group||whiteGroup,draw.entry,i*OBJECT_BYTES,draw.count,draw.start);
        info.render.calls++; if (draw.topology === 'triangle-list') info.render.triangles += draw.count / 3; else info.render.lines += draw.topology === 'line-list' ? draw.count / 2 : Math.max(0, draw.count - 1);
      }
      info.render.foregroundBindings={...foreground.counts};
      pass.end();
      const swapView = context.getCurrentTexture().createView(), targetView = aaView || swapView; let composed = false;
      if (activeEffects) {
        try { const result = effects.encode({ encoder, sceneColorView: colorView, sceneDepthView: depthView, camera, profile: effectProfile, quality: effectQuality, time: options.time || 0, width: allocatedWidth, height: allocatedHeight, targetView, timestamp: name => timer.pass(timing, name) }); composed = result !== false; }
        catch (error) { effectError = error.message; effects.invalidate?.('effect-error'); }
      }
      if (!composed) {
        const final = encoder.beginRenderPass({ label: 'WebSurf neutral presentation', colorAttachments: [{ view: targetView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }], timestampWrites: timer.pass(timing, 'Neutral presentation') }); final.setPipeline(presentPipeline); final.setBindGroup(0, presentGroup); final.draw(3); final.end();
      }
      if (fxaaPipeline) {
        const aaPass = encoder.beginRenderPass({label: 'WebSurf FXAA', colorAttachments: [{view: swapView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1]}], timestampWrites: timer.pass(timing, 'FXAA')});
        aaPass.setPipeline(fxaaPipeline); aaPass.setBindGroup(0, aaGroup); aaPass.draw(3); aaPass.end();
      }
      if (timing) { const marker = encoder.beginRenderPass({ label: 'WebSurf GPU span endpoint', colorAttachments: [{ view: swapView, loadOp: 'load', storeOp: 'store' }], timestampWrites: timer.writes(timing, 1) }); marker.end(); }
      timer.resolve(encoder, timing); device.queue.submit([encoder.finish()]); submitted++; timer.submitted(timing);
      const frontier = submitted; device.queue.onSubmittedWorkDone().then(() => { completed = Math.max(completed, frontier); }).catch(() => {});
      info.render.frame = submitted; info.memory.geometries = geometries.size; info.memory.textures = textures.size + (antialias ? 5 : 4); cpu.record(performance.now() - start); return {submitted: true};
    }
    function stats() {
      return { actualAntialias: Boolean(antialias), antialiasMethod: antialias ? 'FXAA / Three.js r170 WGSL adaptation' : 'off', actualSampleCount: 1, backendImplementation: 'WebSurf native WebGPU / public Three scene adapter', adapter: { vendor: adapter.info?.vendor || '', architecture: adapter.info?.architecture || '', device: adapter.info?.device || '', description: adapter.info?.description || '' },
        submissions: submitted, completedGpuSubmissions: completed, pendingGpuSubmissions: submitted - completed, submissionQueueLimit: 2, skippedSubmissions, physicalPresentationRate: null, statisticsRefreshMs: 250, cpuRender: cpu.snapshot({minimumIntervalMs: 250}), renderIntervals: intervals.snapshot({minimumIntervalMs: 250}), gpuTiming: timer.stats(),
        renderingResolution: [allocatedWidth, allocatedHeight], pendingResize, targetGenerations, sceneGeometryBytes: geometryBytes, surfaceTextureBytes: textureBytes, sceneTargetBytes: allocatedWidth * allocatedHeight * (antialias ? 16 : 12),
        objectUniformBytes: drawCapacity * OBJECT_BYTES, retiredBytes, pendingRetirements: retirements.size, shaderPipelines: pipelines.size + 4 + (antialias ? 1 : 0), opaqueUntexturedCalls:info.render.opaqueCalls||0, foregroundBindings:info.render.foregroundBindings||null, terrainCalls:info.render.terrainCalls||0,terrainTriangles:info.render.terrainTriangles||0, skippedMaterials, nativeMaterialModel: 'hemisphere + directional lighting; procedural surfaces and emission; no PBR reflections or normal maps', sceneGeneration, effectError,
        effects: effects?.stats?.() || null };
    }
    function dispose() {
      if (disposed) return; disposed = true; effects?.dispose?.(); effects = null; timer.dispose();
      for (const [geometry, listener] of geometryDisposers) geometry.removeEventListener('dispose', listener); geometryDisposers.clear();
      for (const [texture, listener] of textureDisposers) texture.removeEventListener('dispose', listener); textureDisposers.clear();
      for (const entry of geometries.values()) { entry.vertexBuffer.destroy(); entry.indexBuffer?.destroy(); } geometries.clear();
      for (const entry of textures.values()) entry.texture.destroy(); textures.clear();
      spriteGeometry.dispose(); colorTarget?.destroy(); depthTarget?.destroy(); aaTarget?.destroy(); white.destroy(); neutralXenoBuffer.destroy(); neutralXenoTexture.destroy(); frameBuffer.destroy(); drawBuffer?.destroy(); context.unconfigure(); device.destroy();
    }
    resize();
    return { isWebGPUWorldDriver: true, domElement: canvas, device, format, depthFormat, info, capabilities: { getMaxAnisotropy: () => 4 },
      // Coalesce resizing until an admitted frame; resize storms must not queue
      // hundreds of retired HDR/depth targets behind unfinished GPU work.
      render, stats, dispose, setPixelRatio(value) { const next = Number(value) || 1; if (next !== ratio) { ratio = next; pendingResize = true; } }, getPixelRatio: () => ratio,
      setSize(width, height) { if (width !== logicalWidth || height !== logicalHeight) { logicalWidth = width; logicalHeight = height; pendingResize = true; } }, getContext: () => context,
      setEffects(next) { effects?.dispose?.(); effects = next; effectError = ''; materialGeneration = null; xenoGroup = next?.uniformBuffer ? materialGroup({uniformBuffer: next.uniformBuffer}) : null; effects?.resize?.(allocatedWidth, allocatedHeight); },
      setEnvironment(profile, options = {}) { effectProfile = profile; effectQuality = options.quality || null; effectError = ''; effects?.setProfile?.(profile, options); },
      resetHistory(reason) { effects?.invalidate?.(reason); },
      clearScene() { sceneGeneration++; for (const geometry of [...geometries.keys()]) releaseGeometry(geometry); for (const texture of [...textures.keys()]) releaseTexture(texture); },
      async readyForReview() { await device.queue.onSubmittedWorkDone(); await new Promise(resolve => setTimeout(resolve, 0)); if (failed) throw fatalError; completed = submitted; cpu.snapshot(); intervals.snapshot(); timer.stats({fresh: true}); return stats(); }
    };
  } catch (error) { timer?.dispose(); disposed = true; try { context.unconfigure(); } catch {} device.destroy(); throw error; }
}
