import {normaliseXenoProfile, validateXenoProfile, parseXenoProfile, exportXenoProfile} from './xenofx-profile.mjs';
export const XENO_STORE_KEY = 'websurf-xenofx-library-v1';
export const XENO_STORE_LIMITS = Object.freeze({profiles: 40, bindings: 80, bytes: 2 * 1024 * 1024});
const storageDefault = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const safeId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(id);
const safeHash = hash => typeof hash === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(hash);
let sequence = 0;
function nextId() { return 'user-' + Date.now().toString(36) + '-' + (++sequence).toString(36); }
/** Browser-local visual documents; no course JSON, run store or PB writes. */
export function createXenoProfileStore(storage = storageDefault()) {
  let state = {format: 'websurf-xenofx-library', version: 1, mode: 'course', active: 'classic', profiles: [], bindings: {}, draft: null};
  let warning = '';
  try {
    const raw = storage?.getItem(XENO_STORE_KEY);
    if (raw) {
      if (raw.length > XENO_STORE_LIMITS.bytes) throw Error('Visual library exceeds the size limit');
      const value = JSON.parse(raw);
      if (value?.format !== state.format || value.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > XENO_STORE_LIMITS.profiles) throw Error('Unsupported visual library');
      state.profiles = value.profiles.map(validateXenoProfile);
      if (new Set(state.profiles.map(profile => profile.id)).size !== state.profiles.length) throw Error('Duplicate visual profile IDs');
      state.mode = value.mode === 'global' ? 'global' : 'course'; state.active = safeId(value.active) ? value.active : 'classic';
      if (value.draft) state.draft = validateXenoProfile(value.draft);
      if (value.bindings && typeof value.bindings === 'object' && !Array.isArray(value.bindings)) {
        const entries = Object.entries(value.bindings);
        if (entries.length > XENO_STORE_LIMITS.bindings) throw Error('Too many visual course bindings');
        state.bindings = Object.fromEntries(entries.filter(([hash, id]) => safeHash(hash) && safeId(id)));
      }
    } else if (!storage) warning = 'XenoFX settings apply for this session; browser storage is unavailable.';
  } catch (error) {
    state = {format: 'websurf-xenofx-library', version: 1, mode: 'course', active: 'classic', profiles: [], bindings: {}, draft: null};
    warning = 'Saved XenoFX profiles could not be read: ' + error.message + '. Classic is available.';
  }
  function persist() {
    try {
      if (!storage) throw Error('Browser storage is unavailable');
      const raw = JSON.stringify(state);
      if (raw.length > XENO_STORE_LIMITS.bytes) throw Error('Visual library exceeds the size limit');
      storage.setItem(XENO_STORE_KEY, raw); warning = ''; return {ok: true, warning: ''};
    } catch (error) { warning = 'XenoFX applies now but could not be saved: ' + error.message; return {ok: false, warning}; }
  }
  function put(profile, {duplicate = false, name} = {}) {
    const next = validateXenoProfile(profile);
    if (duplicate || !next.id.startsWith('user-')) next.id = nextId();
    if (name !== undefined) next.name = String(name).trim().slice(0, 100) || next.name;
    const index = state.profiles.findIndex(item => item.id === next.id);
    if (index === -1 && state.profiles.length >= XENO_STORE_LIMITS.profiles) throw Error('The visual library is full. Export or remove a saved profile first.');
    if (index < 0) state.profiles.push(next); else state.profiles[index] = next;
    state.active = next.id; state.mode = 'global'; state.draft = structuredClone(next);
    return {profile: structuredClone(next), ...persist()};
  }
  return {
    snapshot: () => structuredClone({...state, warning}), list: () => structuredClone(state.profiles),
    get: id => structuredClone(state.profiles.find(profile => profile.id === id) || null),
    getBinding: hash => safeHash(hash) ? state.bindings[hash] || null : null,
    select(profile, mode = 'global') { const next = normaliseXenoProfile(profile); state.active = next.id; state.mode = mode === 'course' ? 'course' : 'global'; state.draft = next; return persist(); },
    setMode(mode) { state.mode = mode === 'global' ? 'global' : 'course'; return persist(); }, put,
    import: text => put(parseXenoProfile(text), {duplicate: true}), export: profile => exportXenoProfile(profile),
    rename(id, name) { const profile = state.profiles.find(item => item.id === id); if (!profile) throw Error('Save a copy before renaming a built-in environment'); return put({...profile, name}); },
    remove(id) {
      state.profiles = state.profiles.filter(profile => profile.id !== id);
      for (const [hash, boundId] of Object.entries(state.bindings)) if (boundId === id) delete state.bindings[hash];
      if (state.active === id) { state.active = 'classic'; state.draft = null; } return persist();
    },
    bind(hash, profile) {
      if (!safeHash(hash)) throw Error('A valid course content identity is required');
      if (!Object.hasOwn(state.bindings, hash) && Object.keys(state.bindings).length >= XENO_STORE_LIMITS.bindings) throw Error('The course visual binding limit was reached');
      let saved = state.profiles.find(item => item.id === profile.id);
      if (!saved || JSON.stringify(saved) !== JSON.stringify(normaliseXenoProfile(profile))) saved = put(profile).profile;
      state.bindings[hash] = saved.id; state.mode = 'course'; return {profile: structuredClone(saved), ...persist()};
    },
    clearBinding(hash) { if (safeHash(hash)) delete state.bindings[hash]; return persist(); },
  };
}
export function exportXenoSidecar({courseId = '', courseHash, profile}) {
  if (!safeHash(courseHash)) throw Error('A course content identity is required');
  return JSON.stringify({format: 'websurf-xenoscape-sidecar', version: 1, courseId: String(courseId).slice(0, 100), courseHash, profile: normaliseXenoProfile(profile)}, null, 2) + '\n';
}
export function parseXenoSidecar(text, expectedHash) {
  if (typeof text !== 'string' || text.length > 80000) throw Error('Visual sidecar exceeds its import limit');
  const value = JSON.parse(text);
  if (value?.format !== 'websurf-xenoscape-sidecar' || value.version !== 1 || !safeHash(value.courseHash)) throw Error('Invalid visual sidecar');
  if (expectedHash && expectedHash !== value.courseHash) throw Error('This visual sidecar belongs to different course content');
  return {courseId: typeof value.courseId === 'string' ? value.courseId.slice(0, 100) : '', courseHash: value.courseHash, profile: validateXenoProfile(value.profile)};
}
