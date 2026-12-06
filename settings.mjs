/** Stored preferences. Movement parameters are applied only at an explicit run boundary. */
import { FRAME_LIMITS } from './frame-pacing.mjs';
import { CLASSIC_MOVEMENT, normaliseMovementProfile } from './movement-profile.mjs';
export const SETTINGS_KEY = 'websurf-settings-v2';
export const DEFAULT_KEYS = Object.freeze({ forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', restart: 'KeyR' });
export const DEFAULT_SETTINGS = Object.freeze({ version: 2, tickRate: 66, movementProfile: CLASSIC_MOVEMENT, sensitivity: 0.002, fov: 90, reducedMotion: false, interpolateMovement: true,
  effects: 0.55, hudScale: 1, fpsLimit: 0, frameScheduler: 'refresh', rendererBackend: 'auto', cameraHeightOffset: 0, fogStrength: 1, antialias: true, audio: false, volume: 0.28, windVolume: 1, contactVolume: 1, eventVolume: 1, ghost: 'pb', pixelRatio: 1.5, resolutionScale: 1, showTelemetry: true, dofEnabled: false, dofFocus: 1800, dofStrength: .4, dofQuality: 'low', keymap: DEFAULT_KEYS });
const allowedCode = code => typeof code === 'string' && /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|ShiftLeft|ShiftRight|ControlLeft|ControlRight)$/.test(code);
const clamp = (value, low, high, fallback) => Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;
function defaultStorage() { try { return globalThis.localStorage || null; } catch { return null; } }

export function normaliseSettings(value = {}) {
  const s = value && typeof value === 'object' ? value : {};
  const keymap = { ...DEFAULT_KEYS }, used = new Set();
  for (const action of Object.keys(DEFAULT_KEYS)) {
    const candidate = s.keymap?.[action];
    if (allowedCode(candidate) && !used.has(candidate)) keymap[action] = candidate;
    used.add(keymap[action]);
  }
  // A supplied binding can also collide with another action's fallback. Restore the full map.
  if (new Set(Object.values(keymap)).size !== Object.keys(keymap).length) Object.assign(keymap, DEFAULT_KEYS);
  return { version: 2, tickRate: [66,100].includes(s.tickRate)?s.tickRate:DEFAULT_SETTINGS.tickRate,
    movementProfile: normaliseMovementProfile(s.movementProfile),
    sensitivity: clamp(s.sensitivity, 0.0002, 0.01, DEFAULT_SETTINGS.sensitivity),
    fov: clamp(s.fov, 65, 115, DEFAULT_SETTINGS.fov),
    reducedMotion: typeof s.reducedMotion === 'boolean' ? s.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    interpolateMovement: typeof s.interpolateMovement === 'boolean' ? s.interpolateMovement : DEFAULT_SETTINGS.interpolateMovement,
    effects: clamp(s.effects, 0, 1, DEFAULT_SETTINGS.effects), hudScale: clamp(s.hudScale, 0.75, 1.6, DEFAULT_SETTINGS.hudScale),
    fpsLimit: FRAME_LIMITS.includes(s.fpsLimit) ? s.fpsLimit : DEFAULT_SETTINGS.fpsLimit,
    frameScheduler: s.frameScheduler === 'timer' ? 'timer' : 'refresh',
    rendererBackend: ['auto', 'webgl', 'webgpu'].includes(s.rendererBackend) ? s.rendererBackend : DEFAULT_SETTINGS.rendererBackend,
    cameraHeightOffset: clamp(s.cameraHeightOffset, -48, 96, DEFAULT_SETTINGS.cameraHeightOffset),
    fogStrength: clamp(s.fogStrength, 0, 2, DEFAULT_SETTINGS.fogStrength),
    antialias: typeof s.antialias === 'boolean' ? s.antialias : DEFAULT_SETTINGS.antialias,
    audio: typeof s.audio === 'boolean' ? s.audio : DEFAULT_SETTINGS.audio,
    volume: clamp(s.volume, 0, 1, DEFAULT_SETTINGS.volume),
    windVolume: clamp(s.windVolume, 0, 1, DEFAULT_SETTINGS.windVolume), contactVolume: clamp(s.contactVolume, 0, 1, DEFAULT_SETTINGS.contactVolume), eventVolume: clamp(s.eventVolume, 0, 1, DEFAULT_SETTINGS.eventVolume), ghost: ['pb', 'previous', 'off'].includes(s.ghost) ? s.ghost : DEFAULT_SETTINGS.ghost,
    pixelRatio: clamp(s.pixelRatio, 0.75, 2, DEFAULT_SETTINGS.pixelRatio),
    resolutionScale: clamp(s.resolutionScale,.5,1.5,DEFAULT_SETTINGS.resolutionScale),
    showTelemetry: typeof s.showTelemetry==='boolean'?s.showTelemetry:DEFAULT_SETTINGS.showTelemetry,
    dofEnabled: typeof s.dofEnabled==='boolean'?s.dofEnabled:DEFAULT_SETTINGS.dofEnabled,
    dofFocus: clamp(s.dofFocus,100,10000,DEFAULT_SETTINGS.dofFocus),
    dofStrength: clamp(s.dofStrength,0,1,DEFAULT_SETTINGS.dofStrength),
    dofQuality: s.dofQuality==='high'?'high':'low', keymap };
}

export function loadSettings(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) {
      const settings = normaliseSettings();
      if (typeof globalThis.matchMedia === 'function') settings.reducedMotion = globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
      return { settings, warning: storage ? '' : 'Preferences cannot be saved in this browser session.' };
    }
    if (raw.length > 10000) throw new Error('Preferences exceed the size limit');
    const parsed = JSON.parse(raw);
    if (parsed.version !== 2) throw new Error('Unsupported preference version');
    return { settings: normaliseSettings(parsed), warning: '' };
  } catch { return { settings: normaliseSettings(), warning: 'Saved preferences could not be read; defaults are active.' }; }
}
export function saveSettings(value, storage = defaultStorage()) {
  const settings = normaliseSettings(value);
  try { if (!storage) throw new Error('Storage unavailable'); storage.setItem(SETTINGS_KEY, JSON.stringify(settings)); return { settings, ok: true, warning: '' }; }
  catch { return { settings, ok: false, warning: 'Preferences apply now but could not be saved.' }; }
}

export function bindKey(settings, action, code) {
  if (!Object.hasOwn(DEFAULT_KEYS, action) || !allowedCode(code)) return { ok: false, reason: 'Choose a letter, number, arrow, space, shift or control key.' };
  const other = Object.entries(settings.keymap).find(([a, c]) => a !== action && c === code);
  if (other) return { ok: false, reason: 'That key is already assigned to ' + other[0] + '.' };
  return { ok: true, settings: normaliseSettings({ ...settings, keymap: { ...settings.keymap, [action]: code } }) };
}
export function movementInput(pressed, settings, yaw, pitch) {
  const k = settings.keymap;
  return { forward: Number(pressed.has(k.forward)) - Number(pressed.has(k.back)),
    strafe: Number(pressed.has(k.right)) - Number(pressed.has(k.left)), jump: pressed.has(k.jump), yaw, pitch };
}
export function keyLabel(code) {
  return ({ Space: 'SPACE', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'SHIFT L', ShiftRight: 'SHIFT R', ControlLeft: 'CTRL L', ControlRight: 'CTRL R' })[code] || String(code).replace(/^Key|^Digit/, '');
}
