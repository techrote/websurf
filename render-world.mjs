import * as T from './vendor/three.module.js';
import {effectivePixelRatio} from './graphics-config.mjs';
import {createDepthOfField} from './depth-of-field.mjs';
import { sampleMotion, transformPoint } from './simulation.mjs';
import { signalGlyph, signalGateCorners, signalLabelPresentation, getWorldTheme } from './world-presentation.mjs';
import { createWorldAtmosphere } from './world-atmosphere.mjs';
import { contactOverlayLines, CONTACT_OVERLAY_LIMITS } from './contact-overlay.mjs';
import { createBackendTransition, rendererMode, createFrameHistory } from './renderer-policy.mjs';
import { normaliseXenoProfile, getXenoQuality } from './xenofx-profile.mjs';
import { createWebGLTimer } from './webgl-timing.mjs';
import { createWebGLPostAA } from './webgl-fxaa.mjs';

const RAD = Math.PI / 180;
const TRIGGERS = new Set(['teleport', 'booster', 'checkpoint', 'split', 'finish', 'void', 'gravity']);
const SIGNALS = { teleport: 0xb59be8, booster: 0xf3b66e, checkpoint: 0x80d7b1, split: 0x7bd4e5, finish: 0x77e5b6, void: 0xe27685, gravity: 0xbb96e8 };
const SURFACES = { ice: 0xa8e5f0, grip: 0xbed69c, bounce: 0xf5c47b, void: 0xe27685 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const v3 = a => new T.Vector3(...a);
const up = new T.Vector3(0, 1, 0);

/** Browser-only Three.js view of pure compiled geometry. Physics never reads these meshes. */
export function createWorldRenderer({ container = document.body, pixelRatio = 1.5, resolutionScale = 1, antialias = true, backend = 'webgl' } = {}) {
  let renderer = new T.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
  const transition = createBackendTransition(backend), canvasListeners = new Set(), cpuHistory = createFrameHistory();
  let disposed = false, glEffects = null, environmentProfile = null, environmentOptions = {}, environmentError = '';
  let glTimer = createWebGLTimer(renderer.getContext()), glFrames = 0, glPostAA = null;
  let glAntialias = renderer.getContext().getContextAttributes()?.antialias || false, glSamples = renderer.getContext().getParameter(renderer.getContext().SAMPLES);
  let environmentGeneration = 0, environmentReady = Promise.resolve(), effectInstallation = null, historyGeneration = 0, historyReason = 'initial';
  let previousEnvironmentTime = null, previousExternalGeneration = null, previousQualityKey = '';
  let lastState = null, lastOptions = {}, contextLost = false;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.28;
  let dof = createDepthOfField(renderer);
  renderer.domElement.id = 'surf-canvas'; renderer.domElement.setAttribute('aria-label', 'WebSurf 3D course');
  renderer.domElement.tabIndex = 0; renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
  container.prepend(renderer.domElement);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(90, 1, 0.5, 60000);
  scene.background = new T.Color(0x101c2a); scene.fog = new T.FogExp2(0x101c2a, 0.000075);
  scene.add(new T.HemisphereLight(0xdfeeff, 0x455666, 2.2));
  const light = new T.DirectionalLight(0xffeedb, 2.1); light.position.set(-1, 3, 2); scene.add(light);
  const rim = new T.DirectionalLight(0x91bbd6, 0.65); rim.position.set(1, 0.4, -1); scene.add(rim);
  const world = new T.Group(), routeGroup = new T.Group(); scene.add(world, routeGroup);
  const atmosphere = createWorldAtmosphere(scene);
  const materials = new Map(), textures = new Map();
  let ratio = clamp(pixelRatio, 0.75, 2), scale=resolutionScale, width = 0, height = 0, dynamic = [], routeDynamic = [], source = null;
  let bounds = new T.Box3(), center = new T.Vector3(), overviewRadius = 5000, totalObjects = 0, totalTriangles = 0, loadMs = 0, labelCount = 0, attributeBytes = 0, lightGateCount = 0;
  const allocated = new Set(), labelTextures = new Set(), signalLabels = [];
  const labelPosition = new T.Vector3(), labelViewPosition = new T.Vector3();

  function gridTexture(kind) {
    if (textures.has(kind)) return textures.get(kind);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.fillStyle = kind === 'ramp' ? '#e6e9e9' : '#bcc6cb'; g.fillRect(0, 0, 256, 256);
    g.lineWidth = 1; g.strokeStyle = kind === 'ramp' ? '#b9c8cc' : '#a0aeb4';
    for (let n = 0; n <= 256; n += 32) { g.beginPath(); g.moveTo(n, 0); g.lineTo(n, 256); g.moveTo(0, n); g.lineTo(256, n); g.stroke(); }
    g.strokeStyle = kind === 'ramp' ? '#8dabb6' : '#7f939f'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 253, 253);
    if (kind === 'ramp') {
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(8, 8, 4, 240);
      // A restrained longitudinal meter makes speed readable without camera motion.
      g.fillStyle = '#a7bdc5'; for (let y = 14; y < 250; y += 32) g.fillRect(16, y, 12, 2);
    }
    const texture = new T.CanvasTexture(c); texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    textures.set(kind, texture); return texture;
  }
  function material(key, color, kind = 'solid', opacity = 1) {
    if (materials.has(key)) return materials.get(key);
    let m;
    if (kind === 'line') m = new T.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false });
    else if (kind === 'trigger') m = new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide, depthWrite: false });
    else m = new T.MeshStandardMaterial({ color, map: gridTexture(kind === 'ramp' ? 'ramp' : 'solid'), side: T.DoubleSide,
      roughness: kind === 'ramp' ? 0.78 : 0.86, metalness: kind === 'ramp' ? 0.04 : 0.13, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    if (kind === 'ramp') {
      // Consistent winding makes the surf face bright and its reverse visibly
      // darker without duplicating geometry or introducing another draw call.
      m.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        '#include <opaque_fragment>\nif (!gl_FrontFacing) gl_FragColor.rgb = mix(vec3(0.012, 0.024, 0.038), gl_FragColor.rgb, 0.24);'); };
      m.customProgramCacheKey = () => 'websurf-readable-ramp-reverse-1';
    }
    m.userData.websurfKind = kind;
    materials.set(key, m); return m;
  }
  function keep(geometry) { allocated.add(geometry); return geometry; }
  function clearWorld() {
    world.traverse(object => { if (object.userData.disposableMaterial) object.material?.dispose(); });
    world.clear(); routeGroup.clear();
    for (const g of allocated) g.dispose(); allocated.clear();
    for (const t of labelTextures) t.dispose(); labelTextures.clear();
    signalLabels.length = 0;
    contactOverlay.visible = false; activeContactRow = null; overlayCounts = {contacts:0,segments:0,lines:0,omittedContacts:0,omittedSegments:0};
    dynamic = []; routeDynamic = []; source = null; renderer.clearScene?.();
  }
  function geometryFor(o, pivot = [0, 0, 0]) {
    if (o.kind === 'ramp') {
      const positions = [], uv = [];
      for (const triangle of o.triangles || []) {
        let [a, b, c] = triangle.map(v3);
        const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.y < 0) [b, c] = [c, b];
        for (const p of [a, b, c]) { positions.push(p.x - pivot[0], p.y - pivot[1], p.z - pivot[2]); uv.push(p.x / 256, p.z / 256); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
    }
    const g0 = new T.BoxGeometry(...o.size), g = g0.toNonIndexed(); g0.dispose();
    g.rotateY((o.yaw || 0) * RAD); g.translate(o.pos[0] - pivot[0], o.pos[1] - pivot[1], o.pos[2] - pivot[2]);
    const p = g.getAttribute('position'), normals = g.getAttribute('normal'), uv = [];
    for (let i = 0; i < p.count; i++) {
      const ny = Math.abs(normals.getY(i)), nx = Math.abs(normals.getX(i));
      uv.push((ny > 0.5 ? p.getX(i) : nx > 0.5 ? p.getZ(i) : p.getX(i)) / 256, (ny > 0.5 ? p.getZ(i) : p.getY(i)) / 256);
    }
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return g;
  }
  function batchGeometry(batch) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(batch.normals, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(batch.uv, 2)); geometry.computeBoundingSphere(); return keep(geometry);
  }
  function append(batch, g) {
    for (const [attribute, key] of [['position', 'positions'], ['normal', 'normals'], ['uv', 'uv']]) {
      const array = g.getAttribute(attribute)?.array; if (array) for (const value of array) batch[key].push(value);
    }
  }
  function addEdges(target, geometry, color, opacity, bucket, glyph = []) {
    let e = new T.EdgesGeometry(geometry, 12);
    if (glyph.length) { const joined = new T.BufferGeometry(); joined.setAttribute('position', new T.Float32BufferAttribute([...e.getAttribute('position').array, ...glyph], 3)); e.dispose(); e = joined; }
    if (bucket) { for (const n of e.getAttribute('position').array) bucket.push(n); e.dispose(); }
    else target.add(new T.LineSegments(keep(e), material('edge-' + color + '-' + opacity, color, 'line', opacity)));
  }
  function label(text, color) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d'); g.fillStyle = 'rgba(9,20,31,.82)'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#' + color.toString(16).padStart(6, '0'); g.fillRect(0, 0, 7, 96);
    g.fillStyle = '#e4f2fa'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 30px system-ui';
    g.fillText(String(text).slice(0, 28).toUpperCase(), 256, 49, 460);
    const texture = new T.CanvasTexture(c); texture.colorSpace = T.SRGBColorSpace; labelTextures.add(texture);
    const m = new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, sizeAttenuation: true });
    // Label material lifetime is one load; tracked separately from the reused solid palette.
    const sprite = new T.Sprite(m); sprite.userData.disposableMaterial = true; sprite.scale.set(300, 56, 1); return sprite;
  }
  function addRoute(o) {
    if (!o.dest) return;
    const start = v3(o.pos), destination = v3(o.dest), lift = Math.min(250, start.distanceTo(destination) * 0.08);
    const points = [start, start.clone().add(new T.Vector3(0, lift, 0)), destination.clone().add(new T.Vector3(0, lift, 0)), destination];
    const g = keep(new T.BufferGeometry().setFromPoints(points));
    const line = new T.Line(g, material('route', 0xb59be8, 'line', 0.55)); routeGroup.add(line);
    if (o.motion) routeDynamic.push({ object: o, geometry: g, lift, destination });
  }
  function load(compiled, metadata = {}) {
    const started = performance.now();
    clearWorld(); resetHistory('course-change'); source = compiled; totalObjects = compiled.objects.length; totalTriangles = 0; lightGateCount = 0;
    const batches = new Map(), edgeBatches = new Map(); let labels = 0;
    const priority = { finish: 0, split: 1, checkpoint: 2 };
    const labelCandidates = new Set(compiled.objects.filter(o => Object.hasOwn(priority, o.kind)).sort((a, b) => priority[a.kind] - priority[b.kind]).slice(0, 18));
    const getBatch = (key, m) => { if (!batches.has(key)) batches.set(key, { positions: [], normals: [], uv: [], material: m }); return batches.get(key); };
    const getEdges = (color, opacity) => { const key = color + ':' + opacity; if (!edgeBatches.has(key)) edgeBatches.set(key, { positions: [], color, opacity }); return edgeBatches.get(key).positions; };
    for (const original of compiled.objects) {
      const o = { ...original };
      if (o.kind !== 'ramp' && (!o.pos || !o.size)) continue;
      if (o.kind === 'ramp' && !o.triangles?.length) continue;
      const trigger = TRIGGERS.has(o.kind), lightGate = o.kind === 'split' || o.kind === 'checkpoint', kind = trigger ? 'trigger' : o.kind === 'ramp' ? 'ramp' : 'solid';
      const color = trigger ? SIGNALS[o.kind] : o.color ?? 0xaebfcb;
      const key = kind + ':' + color;
      const opacity = o.kind === 'finish' ? 0.055 : o.kind === 'void' ? 0.10 : 0.025;
      const m = lightGate ? null : material(key, color, kind, opacity);
      const edgeColor = trigger ? SIGNALS[o.kind] : SURFACES[o.surface] || (o.motion ? 0xf2bf78 : o.kind === 'ramp' ? 0xb3d2e0 : 0x8ca5b8);
      const edgeOpacity = trigger ? 0.78 : o.motion ? 0.7 : o.kind === 'ramp' ? 0.4 : 0.2;
      let target = world, pivot = [0, 0, 0];
      if (o.motion) {
        pivot = o.pivot || o.origin || o.pos;
        if (!pivot) { const points = o.triangles.flat(); pivot = [0, 1, 2].map(i => points.reduce((sum, p) => sum + p[i], 0) / points.length); }
        o.pivot = [...pivot]; target = new T.Group(); target.userData.courseObjectId = o.id; world.add(target); dynamic.push({ object: o, group: target });
      }
      if (lightGate) {
        lightGateCount++;
        // The simulation retains the full trigger volume. Short brackets and
        // a separate shape cue leave the next riding face unobscured.
        for (const [positions, alpha] of [[signalGateCorners(o, pivot), .28], [signalGlyph(o, pivot), .72]]) {
          if (o.motion) {
            const geometry = keep(new T.BufferGeometry()); geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
            target.add(new T.LineSegments(geometry, material('edge-' + edgeColor + '-' + alpha, edgeColor, 'line', alpha)));
          } else getEdges(edgeColor, alpha).push(...positions);
        }
      } else {
        const g = geometryFor(o, pivot);
        totalTriangles += g.getAttribute('position').count / 3;
        if (o.motion) { target.add(new T.Mesh(keep(g), m)); addEdges(target, g, edgeColor, edgeOpacity, null, signalGlyph(o, pivot)); }
        else { append(getBatch(key, m), g); addEdges(world, g, edgeColor, edgeOpacity, getEdges(edgeColor, edgeOpacity), signalGlyph(o, pivot)); g.dispose(); }
      }
      if (trigger && labelCandidates.has(original)) {
        const sprite = label(o.kind === 'finish' ? 'Finish' : o.label || o.kind, color);
        sprite.position.set(o.pos[0] - pivot[0], o.pos[1] - pivot[1] + o.size[1] * 0.5 + 55, o.pos[2] - pivot[2]);
        sprite.userData.signalLabel = o.kind; target.add(sprite); signalLabels.push(sprite); labels++;
      }
      if (o.kind === 'teleport') addRoute(o);
    }
    for (const batch of batches.values()) world.add(new T.Mesh(batchGeometry(batch), batch.material));
    for (const batch of edgeBatches.values()) {
      const geometry = keep(new T.BufferGeometry()); geometry.setAttribute('position', new T.Float32BufferAttribute(batch.positions, 3));
      world.add(new T.LineSegments(geometry, material('edge-' + batch.color + '-' + batch.opacity, batch.color, 'line', batch.opacity)));
    }
    for (const item of dynamic) applyMotion(item, 0);
    bounds = new T.Box3().setFromObject(world);
    if (bounds.isEmpty()) bounds.setFromCenterAndSize(v3(compiled.spawn), new T.Vector3(2000, 1000, 3000));
    bounds.getCenter(center); overviewRadius = Math.max(700, bounds.getSize(new T.Vector3()).length() * 0.78);
    atmosphere.load({ min: bounds.min.toArray(), max: bounds.max.toArray() }, metadata.theme ?? 0, { legacy: Boolean(metadata.legacy), environment: metadata.environment });
    // Distant atmospheric color varies slightly with theme while surfaces keep their source palette.
    const background = getWorldTheme(metadata.theme,metadata.environment).background ?? ([0x101d2c, 0x12252a, 0x172526, 0x15222d, 0x211d2b, 0x1c2528][metadata.theme ?? 0] || 0x101d2c);
    scene.background.setHex(background); scene.fog.color.setHex(background);
    scene.fog.density = metadata.mode === 'lab' ? 0.00007 : 0.000075;
    labelCount = labels; attributeBytes = [...allocated].reduce((sum,g) => sum + Object.values(g.attributes).reduce((n,a) => n + a.array.byteLength, 0) + (g.index?.array.byteLength || 0), 0); loadMs = performance.now() - started; resize(); return stats();
  }
  function applyMotion(item, time) {
    const pose = sampleMotion(item.object, time);
    item.group.position.set(pose.pivot[0] + pose.offset[0], pose.pivot[1] + pose.offset[1], pose.pivot[2] + pose.offset[2]);
    item.group.rotation.y = pose.yaw;
  }
  const ghostGroup = new T.Group(); scene.add(ghostGroup); ghostGroup.visible = false;
  const ghostGeometry = new T.OctahedronGeometry(15, 0), ghostMaterial = new T.MeshBasicMaterial({ color: 0x87e7f2, transparent: true, opacity: 0.5, depthWrite: false });
  const ghostBody = new T.Mesh(ghostGeometry, ghostMaterial); ghostBody.scale.set(0.65, 1.5, 0.8); ghostBody.position.y = -13; ghostGroup.add(ghostBody);
  const arrowGeometry = new T.ConeGeometry(5, 18, 4), arrowMaterial = new T.MeshBasicMaterial({ color: 0xd6fbff, transparent: true, opacity: 0.8, depthWrite: false });
  const ghostArrow = new T.Mesh(arrowGeometry, arrowMaterial); ghostArrow.rotation.x = -Math.PI / 2; ghostArrow.position.set(0, -4, -18); ghostGroup.add(ghostArrow);
  let ghostDistance=null,ghostFade=0;
  const actorGroup = new T.Group(); scene.add(actorGroup); actorGroup.visible = false; actorGroup.userData.replayActor = true;
  const actorMaterial = new T.MeshBasicMaterial({color:0xe5f4db,transparent:true,opacity:.86,depthWrite:false});
  const actorBody = new T.Mesh(ghostGeometry,actorMaterial); actorBody.scale.copy(ghostBody.scale); actorBody.position.copy(ghostBody.position); actorGroup.add(actorBody);
  const actorArrow = new T.Mesh(arrowGeometry,arrowMaterial); actorArrow.rotation.copy(ghostArrow.rotation); actorArrow.position.copy(ghostArrow.position); actorGroup.add(actorArrow);
  // One reusable, explicitly enabled spectator overlay. It is excluded from
  // collision, course bounds and ordinary gameplay, and allocates no tick history.
  const contactGeometry = new T.BufferGeometry(), contactMaterial = new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.95,depthWrite:false});
  contactGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array(CONTACT_OVERLAY_LIMITS.lines*6),3));
  contactGeometry.setAttribute('color',new T.BufferAttribute(new Float32Array(CONTACT_OVERLAY_LIMITS.lines*6),3));contactGeometry.setDrawRange(0,0);
  const contactOverlay = new T.LineSegments(contactGeometry,contactMaterial); contactOverlay.visible=false;contactOverlay.frustumCulled=false;contactOverlay.userData.inspectionOverlay=true;scene.add(contactOverlay);
  let activeContactRow=null,overlayCounts={contacts:0,segments:0,lines:0,omittedContacts:0,omittedSegments:0};

  function updateContactOverlay(row){
    contactOverlay.visible=Boolean(row);
    if(row===activeContactRow)return;activeContactRow=row;
    const lines=contactOverlayLines(row);overlayCounts={contacts:lines.contacts,segments:lines.segments,lines:lines.positions.length/6,omittedContacts:lines.omittedContacts,omittedSegments:lines.omittedSegments};
    for(const [attribute,array] of [['position',lines.positions],['color',lines.color]]){contactGeometry.getAttribute(attribute).array.set(array);contactGeometry.getAttribute(attribute).needsUpdate=true;}
    contactGeometry.setDrawRange(0,lines.positions.length/3);
    if(!lines.positions.length)contactOverlay.visible=false;
  }

  function resize() {
    const rect = container === document.body ? { width: innerWidth, height: innerHeight } : container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width)), h = Math.max(1, Math.floor(rect.height));
    const actualRatio = effectivePixelRatio(globalThis.devicePixelRatio || 1,ratio,scale);
    if (w !== width || h !== height || renderer.getPixelRatio() !== actualRatio) {
      width = w; height = h; renderer.setPixelRatio(actualRatio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      glEffects?.resize?.(renderer.domElement.width, renderer.domElement.height); resetHistory('resize');
    }
  }
  function render(state, options = {}) {
    if (disposed || contextLost) return {submitted: false, reason: disposed ? 'disposed' : 'context-lost'};
    lastState = state; lastOptions = options;
    const started = performance.now();
    resize(); atmosphere.setEnabled(options.atmosphere !== false); const time = state.time ?? state.tick / (state.hz || 66);
    updateContactOverlay(options.inspection || null);
    for (const item of dynamic) applyMotion(item, time);
    routeGroup.visible = Boolean(options.routes);
    if (routeGroup.visible) for (const item of routeDynamic) {
      const start = v3(transformPoint(item.object.pos, sampleMotion(item.object, time)));
      const points = [start, start.clone().add(new T.Vector3(0, item.lift, 0)), item.destination.clone().add(new T.Vector3(0, item.lift, 0)), item.destination];
      const attribute = item.geometry.getAttribute('position'); points.forEach((point, i) => attribute.setXYZ(i, point.x, point.y, point.z)); attribute.needsUpdate = true; item.geometry.computeBoundingSphere();
    }
    const spectator = options.spectator;
    actorGroup.visible = Boolean(options.showPlayer || spectator && spectator.mode !== 'first');
    if (actorGroup.visible) { actorGroup.position.set(...state.position); actorGroup.rotation.y = state.yaw || 0; }
    const ghost = options.ghost;
    ghostGroup.visible = Boolean(ghost?.position);
    if (ghostGroup.visible) { ghostGroup.position.set(...ghost.position); ghostGroup.rotation.y = ghost.yaw || 0; }
    if (options.overview) {
      camera.fov = 53; camera.position.copy(center).addScaledVector(new T.Vector3(0.72, 1.0, 0.95).normalize(), overviewRadius);
      camera.up.copy(up); camera.lookAt(center); camera.far = Math.max(60000, overviewRadius * 4);
      scene.fog.density = 0.000025;
    } else if (spectator && ['chase','orbit','free'].includes(spectator.mode)) {
      camera.fov = clamp(spectator.fov ?? options.fov ?? 80, 45, 115); camera.up.copy(up); camera.far = 60000; scene.fog.density = 0.00006;
      const valid = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
      if (spectator.mode === 'free' && valid(spectator.position)) {
        camera.position.set(...spectator.position);
        camera.rotation.set(clamp(spectator.pitch || 0,-1.5,1.5),spectator.yaw || 0,0,'YXZ');
      } else {
        const distance = clamp(spectator.distance ?? (spectator.mode === 'chase' ? 190 : 500), 35, 12000);
        const yaw = Number.isFinite(spectator.yaw) ? spectator.yaw : state.yaw || 0;
        const pitch = clamp(spectator.pitch ?? (spectator.mode === 'chase' ? .28 : .5), -.9, 1.45);
        const target = valid(spectator.target) ? v3(spectator.target) : v3(state.position);
        camera.position.copy(target).add(new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance));
        camera.lookAt(target);
      }
    } else {
      const effects = options.reducedMotion ? 0 : clamp(options.effects ?? 0.55, 0, 1), speed = Math.hypot(state.velocity?.[0] || 0, state.velocity?.[2] || 0);
      camera.fov = clamp(options.fov ?? 90, 65, 115) + Math.min(8, speed / 2200 * 8) * effects;
      camera.position.set(...state.position);
      camera.position.y += Number.isFinite(options.cameraHeightOffset) ? clamp(options.cameraHeightOffset, -48, 96) : 0;
      camera.rotation.set(options.pitch ?? state.pitch ?? 0, options.yaw ?? state.yaw ?? 0, 0, 'YXZ');
      camera.far = 60000; scene.fog.density = 0.000075;
    }
    scene.fog.density *= Number.isFinite(options.fogStrength) ? clamp(options.fogStrength, 0, 2) : 1;
    // At a shared start, the arrow's rear face is only a few units ahead of the
    // camera. Hide that overlap and fade the ghost in as the lines separate.
    ghostDistance=ghost?.position?ghostGroup.position.distanceTo(camera.position):null;
    ghostFade=ghostDistance===null?0:clamp((ghostDistance-48)/48,0,1);
    ghostGroup.visible=ghostFade>0;ghostMaterial.opacity=.5*ghostFade;arrowMaterial.opacity=.8*ghostFade;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); world.updateMatrixWorld();
    for (const sprite of signalLabels) {
      sprite.getWorldPosition(labelPosition); labelViewPosition.copy(labelPosition).applyMatrix4(camera.matrixWorldInverse);
      labelPosition.project(camera);
      const presentation = signalLabelPresentation({depth:-labelViewPosition.z,ndcX:labelPosition.x,ndcY:labelPosition.y,viewportWidth:width,viewportHeight:height,fov:camera.fov});
      sprite.visible = presentation.visible; sprite.material.opacity = presentation.opacity;
      sprite.scale.set(presentation.width,presentation.height,1); sprite.userData.projectedLabel = presentation;
    }
    const environmentalTime = Number.isFinite(options.environmentTime) ? options.environmentTime : performance.now() / 1000;
    if (previousEnvironmentTime !== null && environmentalTime < previousEnvironmentTime) resetHistory('clock-reversal');
    previousEnvironmentTime = environmentalTime;
    if (options.environmentGeneration !== undefined && options.environmentGeneration !== previousExternalGeneration) {
      previousExternalGeneration = options.environmentGeneration; resetHistory('external-discontinuity');
    }
    const quality = options.environmentQuality || environmentOptions.quality || (environmentProfile ? getXenoQuality(environmentProfile) : null);
    const qualityKey = quality ? JSON.stringify(quality) : '';
    if (qualityKey !== previousQualityKey && environmentProfile) {
      previousQualityKey = qualityKey; environmentOptions = {...environmentOptions, quality};
      glEffects?.setProfile?.(environmentProfile, {...environmentOptions, quality}); renderer.setEnvironment?.(environmentProfile, {...environmentOptions, quality});
    }
    try {
      if (renderer.isWebGPUWorldDriver) { const result = renderer.render(scene, camera, {time: environmentalTime, atmosphere: options.atmosphere !== false}); if (!result.submitted) return result; }
      else renderWebGL(environmentalTime, quality, options);
    } catch (error) {
      if (renderer.isWebGPUWorldDriver) { recoverWebGL(error); if (renderer.isWebGPUWorldDriver) return {submitted: false, reason: 'backend-failed'}; renderWebGL(environmentalTime, quality, options); }
      else if (glEffects) { environmentError = error.message; glEffects.dispose(); glEffects = null; glPostAA?.dispose(); glPostAA = null; renderWebGL(environmentalTime, quality, options); }
      else throw error;
    }
    cpuHistory.record(performance.now() - started);
    return {submitted: true};
  }
  function renderWebGL(time, quality, options) {
    const profiler = glTimer?.beginFrame(glFrames++), oldReset = renderer.info.autoReset;
    renderer.info.reset(); renderer.info.autoReset = false;
    try {
      if (glEffects && environmentEnabled() && !environmentError) {
        dof.suspend(options.dofEnabled && options.dofStrength > 0 ? 'Suspended by XenoFX composition; select Classic environment for DOF' : 'Off');
        const draw = () => glEffects.render(scene, camera, {time, quality, generation: historyGeneration, profiler});
        if (glPostAA) glPostAA.render(draw, scene, camera, profiler); else draw();
      } else {
        profiler?.begin('Foreground'); try { dof.render(scene, camera, options); } finally { profiler?.end(); }
      }
    } finally { glTimer?.endFrame(); renderer.info.autoReset = oldReset; }
  }
  function stats() {
    const backendStats = renderer.stats?.(), effectStats = glEffects?.stats?.() || backendStats?.effects || null;
    const aa = glPostAA?.stats(), postAAActive = Boolean(aa?.applied && effectStats?.enabled);
    const dofState = dof?.status() || {active:false, supported:false, allocated:false, width:0, height:0, reason:lastOptions.dofEnabled && lastOptions.dofStrength > 0 ? 'DOF requires WebGL and Classic environment' : 'Off'};
    return { ...transition.snapshot(), environment: {id: environmentProfile?.id || 'classic', enabled: Boolean(environmentProfile?.enabled), effective: Boolean(effectStats?.enabled), error: environmentError, generation: environmentGeneration, historyGeneration, historyReason, quality: environmentOptions.quality || null, effects: effectStats}, cpuRenderStatisticsRefreshMs: 250, cpuRender: cpuHistory.snapshot({minimumIntervalMs: 250}), backend: backendStats || {actualAntialias: !dofState.active && (postAAActive || glAntialias), antialiasMethod: dofState.active ? 'off (DOF target)' : postAAActive ? aa.method : glAntialias ? 'Default framebuffer MSAA' : 'off', actualSampleCount: postAAActive || dofState.active ? 1 : glSamples, postAA: aa || null, gpuTiming: glTimer?.stats() || {available: false, reason: 'WebGL context unavailable'}, renderingResolution: [renderer.domElement.width, renderer.domElement.height], physicalPresentationRate: null}, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...atmosphere.stats(), loadMs, labelCount, visibleLabels:signalLabels.filter(label=>label.visible).length, geometryAttributeBytes: attributeBytes, shaderPrograms: renderer.info.programs?.length || 0,
      courseChildren: world.children.length, objects: totalObjects, geometryTriangles: totalTriangles, lightGateCount,
      dynamicObjects: dynamic.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      width, height, bufferWidth:renderer.domElement.width, bufferHeight:renderer.domElement.height, dof:dofState, pixelRatio: renderer.getPixelRatio(), camera: camera.position.toArray(), ghost:{visible:ghostGroup.visible,distance:ghostDistance,fade:ghostFade}, inspection:{visible:contactOverlay.visible,...overlayCounts} };
  }
  function setPixelRatio(value) { ratio = clamp(Number(value) || 1, 0.75, 2); resize(); }
  function setResolutionSettings(cap, nextScale) { ratio=clamp(Number(cap)||1,.75,2);scale=clamp(Number(nextScale)||1,.5,1.5);resize(); }
  function resetHistory(reason = 'camera-cut') {
    historyGeneration++; historyReason = reason;
    glEffects?.invalidate?.(reason); renderer.resetHistory?.(reason);
  }
  function prepareCanvas(canvas) {
    canvas.id = 'surf-canvas'; canvas.setAttribute('aria-label', 'WebSurf 3D course'); canvas.tabIndex = 0;
    canvas.style.display = 'block'; canvas.style.width = '100%'; canvas.style.height = '100%';
  }
  function createWebGLDriver() {
    const next = new T.WebGLRenderer({antialias, powerPreference: 'high-performance'});
    next.outputColorSpace = T.SRGBColorSpace; next.toneMapping = T.ACESFilmicToneMapping; next.toneMappingExposure = 1.28; return next;
  }
  function environmentEnabled() { return Boolean(environmentProfile?.enabled && environmentProfile.intensity > 0 && environmentProfile.quality !== 'classic'); }
  async function installEnvironment(target) {
    if (!environmentEnabled()) {
      if (target === renderer) { glEffects?.dispose(); glEffects = null; glPostAA?.dispose(); glPostAA = null; }
      target.setEffects?.(null); target.setEnvironment?.(null); return;
    }
    if (effectInstallation?.target === target) return effectInstallation.promise;
    const installation = {target, promise: null}; effectInstallation = installation;
    installation.promise = (async () => {
      if (target.isWebGPUWorldDriver) {
        const {createWebGPUXenoEffects} = await import('./xenofx-webgpu.mjs');
        if (disposed || target !== renderer || !environmentEnabled()) return;
        const fx = await createWebGPUXenoEffects({device: target.device, format: target.format, depthFormat: target.depthFormat});
        if (disposed || target !== renderer || !environmentEnabled() || effectInstallation !== installation) { fx.dispose(); return; }
        target.setEffects(fx); target.setEnvironment(environmentProfile, environmentOptions);
      } else {
        const {createWebGLXenoEffects} = await import('./xenofx-webgl.mjs');
        if (disposed || target !== renderer || !environmentEnabled()) return;
        glEffects?.dispose(); glEffects = createWebGLXenoEffects({renderer: target, scene, camera});
        glEffects.setProfile(environmentProfile, environmentOptions); glEffects.resize?.(target.domElement.width, target.domElement.height);
        if (antialias && !glPostAA) glPostAA = createWebGLPostAA(target);
      }
      resetHistory('environment-ready');
    })().finally(() => { if (effectInstallation === installation) effectInstallation = null; });
    return installation.promise;
  }
  function setEnvironment(profile, options = {}) {
    if (disposed) return Promise.resolve();
    environmentProfile = profile ? normaliseXenoProfile(profile) : null;
    environmentOptions = {...options, quality: options.quality || (environmentProfile ? getXenoQuality(environmentProfile) : null)};
    environmentError = ''; if (!options.continuous) previousQualityKey = ''; if (!options.continuous) resetHistory('profile-change');
    const target = renderer, generation = ++environmentGeneration;
    const enabled = environmentEnabled();
    if (glEffects && !target.isWebGPUWorldDriver && enabled) {
      glEffects.setProfile(environmentProfile, environmentOptions); environmentReady = Promise.resolve();
    } else if (target.isWebGPUWorldDriver && target.stats().effects && enabled) {
      target.setEnvironment(environmentProfile, environmentOptions); environmentReady = Promise.resolve();
    } else environmentReady = installEnvironment(target).catch(error => {
      if (target === renderer && generation === environmentGeneration && !disposed) { environmentError = error.message; target.setEffects?.(null); glEffects?.dispose(); glEffects = null; glPostAA?.dispose(); glPostAA = null; }
    });
    return environmentReady;
  }
  function bindContextRecovery(target) {
    if (target.isWebGPUWorldDriver) return;
    target.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault(); if (renderer === target && !disposed) { contextLost = true; recoverWebGL(Error('WebGL context was lost.')); }
    });
  }
  function swapRenderer(next) {
    const old = renderer, oldCanvas = old.domElement, canvas = next.domElement;
    if (document.pointerLockElement === oldCanvas) document.exitPointerLock();
    dof?.dispose(); dof = null;
    glEffects?.dispose(); glEffects = null; glPostAA?.dispose(); glPostAA = null; glTimer?.dispose(); glTimer = null; environmentGeneration++;
    prepareCanvas(canvas); renderer = next; contextLost = false;
    const actualRatio = effectivePixelRatio(globalThis.devicePixelRatio || 1, ratio, scale); next.setPixelRatio(actualRatio); next.setSize(width || 1, height || 1, false);
    if (!next.isWebGPUWorldDriver) { dof = createDepthOfField(next); const gl = next.getContext(); glTimer = createWebGLTimer(gl); glFrames = 0; glAntialias = gl.getContextAttributes()?.antialias || false; glSamples = gl.getParameter(gl.SAMPLES); }
    if (oldCanvas.parentNode) oldCanvas.replaceWith(canvas); else container.prepend(canvas);
    old.dispose(); oldCanvas.remove();
    for (const callback of canvasListeners) { try { callback(canvas, oldCanvas); } catch (error) { console.warn('WebSurf canvas listener:', error); } }
    bindContextRecovery(next);
    resetHistory('renderer-switch');
    if (environmentProfile) setEnvironment(environmentProfile, environmentOptions);
  }
  async function setBackend(value = 'auto') {
    const mode = rendererMode(value), token = transition.begin(mode);
    if (disposed) return stats();
    if (mode === 'webgl') {
      if (renderer.isWebGPUWorldDriver || contextLost) {
        try { const next = createWebGLDriver(); if (!transition.current(token)) { next.dispose(); return stats(); } swapRenderer(next); }
        catch (error) { transition.finish(token, renderer.isWebGPUWorldDriver ? 'webgpu' : 'webgl', error.message); return stats(); }
      }
      transition.finish(token, 'webgl'); return stats();
    }
    if (renderer.isWebGPUWorldDriver) { transition.finish(token, 'webgpu'); return stats(); }
    let candidate;
    try {
      const {createWebGPUWorldDriver} = await import('./webgpu-world.mjs');
      if (!transition.current(token)) return stats();
      candidate = await createWebGPUWorldDriver({antialias, onFatal: error => { if (renderer === candidate) recoverWebGL(error); }});
      if (!transition.current(token)) { candidate.dispose(); return stats(); }
      candidate.setPixelRatio(effectivePixelRatio(globalThis.devicePixelRatio || 1, ratio, scale)); candidate.setSize(width || 1, height || 1, false);
      if (lastState) { candidate.render(scene, camera, {time: lastOptions.environmentTime || 0, atmosphere: lastOptions.atmosphere !== false}); await candidate.readyForReview(); }
      if (!transition.current(token)) { candidate.dispose(); return stats(); }
      swapRenderer(candidate); transition.finish(token, 'webgpu'); await environmentReady; return stats();
    } catch (error) {
      candidate?.dispose(); if (!transition.current(token)) return stats();
      transition.finish(token, renderer.isWebGPUWorldDriver ? 'webgpu' : 'webgl', error.message); return stats();
    }
  }
  function recoverWebGL(error) {
    if (disposed) return;
    const mode = transition.snapshot().requestedBackend, token = transition.begin(mode);
    try { swapRenderer(createWebGLDriver()); transition.finish(token, 'webgl', error.message); }
    catch (fallbackError) { transition.finish(token, renderer.isWebGPUWorldDriver ? 'webgpu' : 'webgl', error.message + ' Fallback failed: ' + fallbackError.message); }
  }
  function dispose() {
    if (disposed) return; disposed = true; transition.dispose(); environmentGeneration++;
    glEffects?.dispose(); glEffects = null; glPostAA?.dispose(); glPostAA = null; glTimer?.dispose(); glTimer = null; canvasListeners.clear();
    dof?.dispose(); dof = null;
    clearWorld(); atmosphere.dispose(); for (const m of materials.values()) m.dispose(); for (const t of textures.values()) t.dispose();
    ghostGeometry.dispose(); ghostMaterial.dispose(); actorMaterial.dispose(); arrowGeometry.dispose(); arrowMaterial.dispose();
    contactGeometry.dispose();contactMaterial.dispose();
    renderer.dispose(); renderer.domElement.remove();
  }
  bindContextRecovery(renderer); resize();
  const ready = rendererMode(backend) === 'webgl' ? Promise.resolve(stats()) : setBackend(backend);
  return { get renderer() { return renderer; }, camera, scene, get canvas() { return renderer.domElement; }, load, render, resize, setPixelRatio, setResolutionSettings, stats, dispose, ready, setBackend, setEnvironment, resetHistory, get environmentReady() { return environmentReady; }, onCanvasChange(callback) { canvasListeners.add(callback); return () => canvasListeners.delete(callback); } };
}
