import {normaliseXenoProfile, XENO_NUMERIC_BOUNDS, XENO_QUALITIES, XENO_QUALITY_PLANS, XENO_SKIES, XENO_FIELDS, XENO_MATERIALS, XENO_DETAIL_PATTERNS, XENO_MATERIAL_BLENDS, XENO_DEBUG_VIEWS, setXenoValue, getXenoValue, colorToHex, hexToColor} from './xenofx-profile.mjs';
import {createXenoProfileStore, exportXenoSidecar, parseXenoSidecar} from './xenofx-store.mjs';
import {BUILD_INFO} from './build-info.mjs';
const titleCase = value => value.replace(/(^|[- ])\w/g, c => c.toUpperCase());
function node(tag, text, className) { const e = document.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e; }
function download(name, contents) {
  const url = URL.createObjectURL(new Blob([contents], {type: 'application/json'})), link = node('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Game/Workshop editor. Writes only visual profiles and matching sidecars. */
export function createXenoEditor({container, presets = [], store = createXenoProfileStore(), onChange = () => {}, onBackend = null, onFollowCourse = () => {}, course = () => null, onBinding = () => {}, backend = 'auto'} = {}) {
  if (!container) throw Error('XenoFX needs a container');
  let profile = normaliseXenoProfile(store.snapshot().draft || presets[0]), mode = store.snapshot().mode, saveTimer = null, changeFrame = null, disposed = false, needsRefresh = false, lastDiagnostics = null;
  const fields = new Map(), localPresets = presets.map(normaliseXenoProfile);
  container.classList.add('xenofx-editor');
  container.innerHTML = `<p class="xeno-intro">Shape the atmosphere, keep the line.</p>
    <div class="xeno-preset-bar"><label>Environment<select id="xeno-preset" aria-label="Environment preset"></select></label><label class="xeno-check"><input id="xeno-enabled" type="checkbox">Synthesis</label></div>
    <p class="xeno-description"></p><div class="xeno-mode-row"><label class="xeno-check"><input id="xeno-follow-course" type="checkbox">Follow course environment</label><span id="xeno-region" class="xeno-region"></span></div>
    <div class="xeno-grid" data-basic></div><p id="xeno-backend-status" class="xeno-backend-status" role="status"></p>
    <details class="xeno-advanced"><summary>Advanced synthesis <span>+</span></summary></details>
    <details class="xeno-management"><summary>Saved profiles &amp; course atmosphere</summary><label>Profile name<input id="xeno-profile-name" type="text" maxlength="100"></label><div class="xeno-actions" data-profiles></div><div class="xeno-actions" data-courses></div><p class="xeno-note">Saved locally in this browser. Export profiles and matching visual sidecars to move them between devices. Course geometry and run identities stay unchanged.</p></details>
    <p id="xeno-status" class="xeno-status" role="status" aria-live="polite"></p><details class="xeno-diagnostics"><summary>Rendering diagnostics</summary><p class="xeno-note">Callback, CPU submission and sampled GPU times describe different work. Physical display presentation is not measured.</p><button id="xeno-export-diagnostics" type="button">Export diagnostics</button><pre id="xeno-diagnostics"></pre></details>`;
  const find = selector => container.querySelector(selector), presetSelect = find('#xeno-preset'), enable = find('#xeno-enabled'), follow = find('#xeno-follow-course'), name = find('#xeno-profile-name');
  const basic = find('[data-basic]'), advanced = find('.xeno-advanced'), status = find('#xeno-status'), backendStatus = find('#xeno-backend-status');
  let rendererSelect = null;
  if (onBackend) {
    const label = node('label', 'Renderer'); rendererSelect = node('select'); rendererSelect.id = 'xeno-renderer'; rendererSelect.setAttribute('aria-label', 'Renderer backend');
    for (const [value, title] of [['auto', 'Auto'], ['webgl', 'WebGL'], ['webgpu', 'WebGPU · experimental']]) rendererSelect.add(new Option(title, value));
    rendererSelect.value = backend; label.append(rendererSelect); basic.append(label);
    rendererSelect.onchange = async () => { try { status.textContent = 'Preparing the renderer…'; const result = await onBackend(rendererSelect.value); status.textContent = result?.reason || 'Renderer selection applied.'; } catch (error) { status.textContent = 'Renderer unavailable: ' + error.message; } };
  }
  const report = text => { status.textContent = text || ''; };
  const formatValue = value => Number.isInteger(value) ? String(value) : Number(value).toFixed(Math.abs(value) < .1 ? 3 : 2);
  function schedule(reason = 'parameter') {
    mode = 'global'; follow.checked = false; profile = normaliseXenoProfile(profile);
    if (changeFrame === null) changeFrame = requestAnimationFrame(() => { changeFrame = null; if (!disposed) onChange(structuredClone(profile), {reason, mode}); });
    clearTimeout(saveTimer); saveTimer = setTimeout(() => { const result = store.select(profile, mode); if (result.warning) report(result.warning); }, 250);
  }
  function field(parent, path, labelText, choices = null, kind = 'range') {
    const label = node('label', labelText); let input, output = null;
    if (choices) { input = node('select'); for (const entry of choices) input.add(new Option(titleCase(entry), entry)); }
    else {
      input = node('input'); input.type = kind;
      if (kind === 'range' || kind === 'number') { const bounds = XENO_NUMERIC_BOUNDS[path]; input.min = String(bounds[0]); input.max = String(bounds[1]); input.step = String(bounds[2]); }
      if (kind === 'range') { output = node('output'); label.append(output); }
      if (kind === 'checkbox') label.classList.add('xeno-check');
    }
    input.id = 'xeno-' + path.replaceAll('.', '-'); input.dataset.xenoField = path; input.setAttribute('aria-label', labelText);
    input.addEventListener(choices || ['checkbox','number'].includes(kind) ? 'change' : 'input', () => {
      const next = input.type === 'checkbox' ? input.checked : input.type === 'color' ? hexToColor(input.value) : choices ? input.value : Number(input.value);
      setXenoValue(profile, path, next); if (output) output.textContent = formatValue(next); schedule();
    });
    if (kind === 'checkbox') label.prepend(input); else label.append(input);
    fields.set(path, {input, output}); parent.append(label); return input;
  }
  function section(title, explanation) {
    const block = node('details', null, 'xeno-section'); block.append(node('summary', title));
    if (explanation) block.append(node('p', explanation, 'xeno-note')); const grid = node('div', null, 'xeno-grid'); block.append(grid); advanced.append(block); return grid;
  }
  const qualityControl=field(basic, 'quality', 'Quality tier', XENO_QUALITIES);
  for(const option of qualityControl.options)option.textContent=titleCase(option.value)+(option.value==='classic'?' · FX disabled':' · '+XENO_QUALITY_PLANS[option.value].budgetMs+' ms target');
  field(basic, 'intensity', 'Master intensity'); field(basic, 'animationSpeed', 'Animation speed');
  field(basic, 'sky.family', 'Sky family', XENO_SKIES); field(basic, 'material.style', 'Surface material', XENO_MATERIALS);
  field(basic, 'optics.density', 'Atmospheric density'); field(basic, 'optics.bloom', 'Positive bloom');
  field(basic, 'clouds.enabled', 'Procedural clouds', null, 'checkbox'); field(basic, 'volume.enabled', 'XenoVolume', null, 'checkbox');
  field(basic, 'adaptive', 'Adaptive environmental quality', null, 'checkbox'); field(basic, 'targetFrameMs', 'CPU fallback budget / ms', null, 'number');
  const sky = section('SkySynth & palette');
  for (const [path, label] of [['zenith', 'Zenith'], ['horizon', 'Horizon'], ['nadir', 'Lower sky'], ['sun', 'Sunlight']]) field(sky, 'sky.' + path, label, null, 'color');
  for (const [path, label] of [['stars', 'Star field'], ['planet', 'Planet strength'], ['planetSize', 'Planet radius'], ['ring', 'Planetary rings']]) field(sky, 'sky.' + path, label);
  const clouds = section('Procedural Clouds', 'World-space density. Cache sizes and ray counts are capped by the selected quality tier.');
  for (const [path, label] of [['density', 'Density'], ['coverage', 'Coverage'], ['scale', 'Cell scale'], ['altitude', 'Density altitude'], ['height', 'Formation height'], ['detail', 'Detail'], ['windSpeed', 'Wind speed'], ['shadowDark', 'Shadow depth'], ['sunIntensity', 'Cloud sunlight'], ['cacheSmooth', 'Cache interpolation'], ['depthSoftness', 'Surface softness']]) field(clouds, 'clouds.' + path, label);
  for (const [path, label] of [['raySteps', 'Primary ray steps'], ['lightSteps', 'Lighting steps'], ['cacheResolution', 'Requested cache edge'], ['cacheInterval', 'Cache interval / 60 Hz units']]) field(clouds, 'clouds.' + path, label, null, 'number');
  field(clouds,'clouds.edgeFade','Cloud boundary fade');
  const volume = section('XenoVolume', 'Independent density and lighting rates. Place a luminous field or regional atmosphere in course coordinates.');
  field(volume, 'volume.source', 'Primary field', XENO_FIELDS); field(volume, 'volume.secondary', 'Secondary field', XENO_FIELDS);
  for (const [path, label] of [['mix', 'Layer blend'], ['warp', 'Coordinate warp'], ['threshold', 'Density threshold'], ['softness', 'Boundary softness'], ['power', 'Density shaping'], ['quantization', 'Voxel quantisation'], ['emission', 'Emission'], ['absorption', 'Absorption'], ['density', 'Volume density'], ['rate', 'Density updates / s'], ['lightRate', 'Light updates / s']]) field(volume, 'volume.' + path, label);
  field(volume, 'volume.color', 'Emission colour', null, 'color'); field(volume, 'volume.invert', 'Invert density', null, 'checkbox'); field(volume, 'volume.repeat', 'Repeat field', null, 'checkbox');
  field(volume,'volume.edgeFade','Volume boundary fade');
  const materials = section('Procedural surfaces', 'World-space mineral and spectral detail preserves the underlying surf-face cues.');
  for (const [path, label] of [['scale', 'Material scale'], ['detail', 'Detail / new-style reflection relief'], ['iridescence', 'Iridescence'], ['emission', 'Surface emission'], ['veins', 'Mineral veins'], ['contrast', 'Contrast']]) field(materials, 'material.' + path, label);
  field(materials,'material.pattern','Noixtur detail pattern',XENO_DETAIL_PATTERNS);field(materials,'material.blend','Noixtur blend operator',XENO_MATERIAL_BLENDS);
  for(const [path,label]of [['amount','Noixtur amount'],['drift','Detail drift'],['reflection','Sky reflection'],['roughness','Reflection roughness']])field(materials,'material.'+path,label);
  field(materials,'material.tint','Noixtur tint',null,'color');
  const optics = section('Optics & experimental feedback', 'Artistic afterimages are opt-in. Camera discontinuities invalidate history; reduced motion restrains animation.');
  for (const [path, label] of [['optics.darkBloom', 'Multiplicative dark bloom'], ['optics.exposure', 'Exposure'], ['optics.fog', 'Depth fog'], ['optics.distortion', 'RGB distortion'], ['temporal.persistence', 'Afterimage persistence'], ['temporal.decay', 'History decay'], ['temporal.warp', 'History warp']]) field(optics, path, label);
  field(optics, 'temporal.feedback', 'Experimental artistic feedback', null, 'checkbox');
  field(optics,'debugView','Debug view',XENO_DEBUG_VIEWS);
  const placement = section('Placement & reproducibility', 'Positions and extents use course coordinates. The visual seed is independent of simulation randomness.');
  field(placement, 'seed', 'Environmental seed', null, 'number'); field(placement, 'worldScale', 'Procedural world scale / u', null, 'number');
  for (const path of ['clouds.position', 'clouds.size', 'volume.position', 'volume.size', 'sky.sunDirection']) {
    const label = node('label', titleCase(path.replace('.', ' '))), row = node('div', null, 'xeno-vector');
    ['X', 'Y', 'Z'].forEach((axis, i) => { const input = node('input'); input.type = 'number'; input.step = path === 'sky.sunDirection' ? '.05' : '100'; input.setAttribute('aria-label', path + ' ' + axis); input.dataset.xenoVector = path + ':' + i; input.onchange = () => { const next = [...getXenoValue(profile, path)]; next[i] = Number(input.value); setXenoValue(profile, path, next); schedule(); }; row.append(input); });
    label.append(row); placement.append(label);
  }
  const actions = find('[data-profiles]'), courseActions = find('[data-courses]');
  function action(title, callback, parent = actions) { const button = node('button', title); button.type = 'button'; button.onclick = async () => { try { await callback(); } catch (error) { report(error.message); } }; parent.append(button); return button; }
  function applySaved(saved, reason) { profile = saved.profile; mode = 'global'; refresh(); onChange(profile, {reason, mode}); report(saved.warning || 'Visual profile saved.'); }
  action('Save', () => applySaved(store.put({...profile, name: name.value}), 'save'));
  action('Duplicate', () => applySaved(store.put(profile, {duplicate: true, name: name.value + ' copy'}), 'duplicate'));
  action('Rename', () => applySaved(store.rename(profile.id, name.value), 'rename'));
  action('Reset', () => { profile = normaliseXenoProfile(localPresets.find(item => item.id === presetSelect.value) || localPresets[0]); mode = 'global'; refresh(); store.select(profile, mode); onChange(profile, {reason: 'reset', mode}); report('Preset restored.'); });
  action('Export', () => download(profile.id + '.xenofx.json', store.export(profile)));
  function fileAction(label, id, limit, callback, parent = actions) {
    const wrapper = node('label', label, 'xeno-file'), input = node('input'); input.type = 'file'; input.accept = '.json,application/json'; input.id = id; wrapper.append(input); parent.append(wrapper);
    input.onchange = async () => { try { const file = input.files?.[0]; if (!file) return; if (file.size > limit) throw Error('File exceeds the import size limit'); await callback(await file.text()); } catch (error) { report('Import rejected: ' + error.message); } finally { input.value = ''; } }; return input;
  }
  fileAction('Import', 'xeno-import', 65536, text => applySaved(store.import(text), 'import'));
  action('Remove saved', () => { if (!profile.id.startsWith('user-')) throw Error('Built-in environments remain in the catalogue'); const result = store.remove(profile.id); profile = normaliseXenoProfile(localPresets[0]); mode = 'global'; refresh(); onChange(profile, {reason: 'remove', mode}); report(result.warning || 'Saved profile removed.'); });
  const context = () => { const value = course(); if (!value?.hash) throw Error('Load a course first'); return value; };
  action('Use for this course', () => { const current = context(), saved = store.bind(current.hash, profile); mode = 'course'; profile = saved.profile; refresh(); onBinding(current, profile); onChange(profile, {reason: 'bind', mode}); report(saved.warning || 'Atmosphere saved for this exact course content.'); }, courseActions);
  action('Export visual sidecar', () => { const current = context(); download((current.id || 'course') + '.xenoscape.json', exportXenoSidecar({courseId: current.id, courseHash: current.hash, profile})); }, courseActions);
  action('Clear profile override', () => { store.clearBinding(context().hash); mode = 'course'; follow.checked = true; store.setMode(mode); onFollowCourse(); report('Course region arrangement restored.'); }, courseActions);
  fileAction('Import visual sidecar', 'xeno-sidecar-import', 80000, text => { const parsed = parseXenoSidecar(text, context().hash), saved = store.bind(context().hash, parsed.profile); profile = saved.profile; mode = 'course'; refresh(); onChange(profile, {reason: 'sidecar', mode}); report(saved.warning || 'Matching visual sidecar applied.'); }, courseActions);
  function refresh() {
    needsRefresh = false;
    presetSelect.replaceChildren(); const builtins = node('optgroup'); builtins.label = 'Xenoscape catalogue';
    for (const preset of localPresets) builtins.append(new Option(preset.name, preset.id)); presetSelect.append(builtins);
    const saved = store.list(); if (saved.length) { const group = node('optgroup'); group.label = 'Saved environments'; for (const item of saved) group.append(new Option(item.name, item.id)); presetSelect.append(group); }
    presetSelect.value = profile.id; enable.checked = profile.enabled; follow.checked = mode === 'course'; name.value = profile.name; find('.xeno-description').textContent = profile.description;
    for (const [path, {input, output}] of fields) { const value = getXenoValue(profile, path); if (input.type === 'checkbox') input.checked = value; else input.value = input.type === 'color' ? colorToHex(value) : String(value); if (output) output.textContent = formatValue(value); }
    for (const input of container.querySelectorAll('[data-xeno-vector]')) { const [path, axis] = input.dataset.xenoVector.split(':'); input.value = getXenoValue(profile, path)[Number(axis)]; }
  }
  presetSelect.onchange = () => { profile = normaliseXenoProfile(store.get(presetSelect.value) || localPresets.find(item => item.id === presetSelect.value)); mode = 'global'; refresh(); store.select(profile, mode); onChange(profile, {reason: 'preset', mode}); report(''); };
  enable.onchange = () => { profile.enabled = enable.checked; schedule('enable'); };
  follow.onchange = () => { mode = follow.checked ? 'course' : 'global'; store.setMode(mode); if (mode === 'course') onFollowCourse(); else onChange(profile, {reason: 'mode', mode}); };
  const panel = container.closest('details');
  const refreshOnOpen = () => { if (needsRefresh && panel?.open) refresh(); };
  panel?.addEventListener('toggle', refreshOnOpen);
  // Regional blending updates the live profile even with the controls closed.
  const refreshOnEntry = () => { if (needsRefresh) refresh(); };
  container.addEventListener('pointerenter', refreshOnEntry);
  container.addEventListener('focusin', refreshOnEntry);
  find('#xeno-export-diagnostics').onclick = () => download('websurf-xenoscape-diagnostics-' + new Date().toISOString().replaceAll(':', '-') + '.json', JSON.stringify({
    format: 'websurf-xenoscape-diagnostics', version: 1, capturedAt: new Date().toISOString(), disposition: 'Draft/HOLD', build: BUILD_INFO,
    browser: {userAgent: navigator.userAgent, viewport: {width: innerWidth, height: innerHeight}, devicePixelRatio},
    profile, mode, measurements: lastDiagnostics, evidenceBoundary: 'Measurements describe this browser session. Software rendering does not establish physical GPU performance, subjective input latency or owner acceptance.',
  }, null, 2) + '\n');
  refresh(); report(store.snapshot().warning);
  return {
    get profile() { return structuredClone(profile); }, get mode() { return mode; }, store,
    setProfile(value, options = {}) { profile = normaliseXenoProfile(value); if (options.mode) mode = options.mode; if (options.refresh === false) needsRefresh = true; else refresh(); },
    setRegion(text) { find('#xeno-region').textContent = text || ''; },
    setBackend(value, text) { if (rendererSelect && ['auto', 'webgl', 'webgpu'].includes(value)) rendererSelect.value = value; backendStatus.textContent = text || ''; },
    setDiagnostics(value) { lastDiagnostics = value; if (find('.xeno-diagnostics').open) find('#xeno-diagnostics').textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2); }, report,
    dispose() { disposed = true; clearTimeout(saveTimer); if (changeFrame !== null) cancelAnimationFrame(changeFrame); panel?.removeEventListener('toggle', refreshOnOpen); container.removeEventListener('pointerenter', refreshOnEntry); container.removeEventListener('focusin', refreshOnEntry); container.replaceChildren(); },
  };
}
