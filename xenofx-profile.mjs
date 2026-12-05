/** Versioned presentation-only profiles. No simulation imports or random state. */
export const XENO_PROFILE_FORMAT = 'websurf-xenofx';
export const XENO_PROFILE_VERSION = 1;
export const XENO_PROFILE_MAX_BYTES = 65536;
export const XENO_QUALITIES = Object.freeze(['classic', 'competitive', 'performance', 'balanced', 'immersive', 'extreme']);
export const XENO_SKIES = Object.freeze(['gradient', 'nebula', 'bands', 'aurora', 'corona', 'stars']);
export const XENO_FIELDS = Object.freeze(['perlin', 'billow', 'ridge', 'voronoi', 'cellular', 'hash']);
export const XENO_MATERIALS = Object.freeze(['classic', 'mineral', 'spectral', 'veins', 'obsidian', 'porcelain', 'voxel', 'strata', 'fissure', 'prism']);
export const XENO_DETAIL_PATTERNS = Object.freeze(['perlin', 'billow', 'ridge', 'weave']);
export const XENO_MATERIAL_BLENDS = Object.freeze(['multiply', 'overlay', 'soft-light', 'screen', 'hard-light', 'difference', 'color-dodge', 'color-burn']);
export const XENO_DEBUG_VIEWS = Object.freeze(['none','depth','volume']);
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
export const DEFAULT_XENO_PROFILE = freeze({
  format: XENO_PROFILE_FORMAT, version: XENO_PROFILE_VERSION,
  id: 'classic', name: 'Classic WebSurf', description: 'The accepted WebSurf presentation, with environmental synthesis disabled.',
  seed: 41044, enabled: false, intensity: 0.7, animationSpeed: 1, worldScale: 1000,
  quality: 'balanced', adaptive: false, targetFrameMs: 16.67, debugView:'none',
  sky: { family: 'gradient', zenith: [0.035, 0.055, 0.12], horizon: [0.23, 0.38, 0.49], nadir: [0.025, 0.035, 0.055],
    sun: [1, 0.8, 0.5], sunDirection: [0.35, 0.65, -0.5], stars: 0.35, planet: 0, planetSize: 0.18, ring: 0 },
  clouds: { enabled: false, density: 1.4, coverage: 0.45, scale: 1.6, altitude: 0.58, detail: 0.3,
    windSpeed: 0.15, height: 5, position: [0, 2600, 0], size: [60000, 9000, 60000],
    raySteps: 40, lightSteps: 2, shadowDark: 8, sunIntensity: 8,
    cacheResolution: 48, cacheInterval: 1, cacheSmooth: 0.95, depthSoftness: 0.1, edgeFade:.08 },
  volume: { enabled: false, source: 'billow', secondary: 'cellular', mix: 0.2, warp: 0.4,
    threshold: 0.45, softness: 0.15, power: 1.2, invert: false, quantization: 0,
    emission: 0.5, absorption: 0.5, density: 0.45, color: [0.12, 0.6, 0.8],
    position: [0, 0, 0], size: [35000, 9000, 35000], repeat: false,
    rate: 1, lightRate: 0.5, cacheResolution: 32, edgeFade:.08 },
  material: { style: 'classic', scale: 0.5, detail: 0.4, iridescence: 0.3, emission: 0.1, veins: 0.2, contrast: 0.8,
    pattern:'perlin', amount:.35, drift:0, tint:[.75,.85,1], blend:'multiply', reflection:.25, roughness:.55 },
  optics: { bloom: 0.12, darkBloom: 0, exposure: 1, fog: 0.15, density: 0.2, distortion: 0 },
  temporal: { feedback: false, persistence: 0.15, decay: 0.9, warp: 0 },
});

// Shared editor/import bounds; effective quality also caps work before allocation.
export const XENO_NUMERIC_BOUNDS = freeze({
  seed: [0, 4294967295, 1], intensity: [0, 2, 0.01], animationSpeed: [0, 4, 0.05], worldScale: [100, 20000, 100], targetFrameMs: [4, 100, 0.1],
  'sky.stars': [0, 3, 0.05], 'sky.planet': [0, 3, 0.05], 'sky.planetSize': [0.02, 0.8, 0.01], 'sky.ring': [0, 2, 0.05],
  'clouds.density': [0, 10, 0.05], 'clouds.coverage': [0, 1, 0.01], 'clouds.scale': [0.05, 16, 0.05],
  'clouds.altitude': [-4, 8, 0.01], 'clouds.detail': [0, 2, 0.01], 'clouds.windSpeed': [-3, 3, 0.01],
  'clouds.height': [0.1, 30, 0.1], 'clouds.raySteps': [8, 192, 1], 'clouds.lightSteps': [0, 12, 1],
  'clouds.shadowDark': [0, 30, 0.1], 'clouds.sunIntensity': [0, 30, 0.1],
  'clouds.cacheResolution': [16, 128, 1], 'clouds.cacheInterval': [1, 1800, 1],
  'clouds.cacheSmooth': [0, 1, 0.01], 'clouds.depthSoftness': [0, 2, 0.01],
  'clouds.edgeFade': [0, .25, .005], 'volume.edgeFade': [0, .25, .005],
  'volume.mix': [0, 1, 0.01], 'volume.warp': [0, 4, 0.05], 'volume.threshold': [0, 1, 0.01],
  'volume.softness': [0.01, 1, 0.01], 'volume.power': [0.1, 8, 0.1], 'volume.quantization': [0, 64, 1],
  'volume.emission': [0, 8, 0.05], 'volume.absorption': [0, 8, 0.05], 'volume.density': [0, 4, 0.01],
  'volume.rate': [0.05, 20, 0.05], 'volume.lightRate': [0.05, 20, 0.05], 'volume.cacheResolution': [16, 128, 1],
  'material.scale': [0.02, 10, 0.02], 'material.detail': [0, 1, 0.01], 'material.iridescence': [0, 2, 0.01],
  'material.emission': [0, 4, 0.01], 'material.veins': [0, 2, 0.01], 'material.contrast': [0, 3, 0.01],
  'material.amount': [0, 1, .01], 'material.drift': [-4, 4, .01], 'material.reflection': [0, 2, .01], 'material.roughness': [0, 1, .01],
  'optics.bloom': [0, 2, 0.01], 'optics.darkBloom': [0, 1, 0.01], 'optics.exposure': [0.2, 3, 0.01],
  'optics.fog': [0, 2, 0.01], 'optics.density': [0, 2, 0.01], 'optics.distortion': [0, 0.05, 0.001],
  'temporal.persistence': [0, 0.8, 0.01], 'temporal.decay': [0.05, 1, 0.01], 'temporal.warp': [0, 0.03, 0.001],
});
const integers = new Set(['seed', 'clouds.raySteps', 'clouds.lightSteps', 'clouds.cacheResolution', 'volume.cacheResolution', 'volume.quantization']);
const enumFields = { quality: XENO_QUALITIES, debugView:XENO_DEBUG_VIEWS, 'sky.family': XENO_SKIES, 'volume.source': XENO_FIELDS, 'volume.secondary': XENO_FIELDS, 'material.style': XENO_MATERIALS, 'material.pattern':XENO_DETAIL_PATTERNS, 'material.blend':XENO_MATERIAL_BLENDS };
const colorPaths = new Set(['sky.zenith', 'sky.horizon', 'sky.nadir', 'sky.sun', 'volume.color', 'material.tint']);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const read = (value, path) => path.split('.').reduce((v, key) => v?.[key], value);
export function setXenoValue(value, path, next) {
  const parts = path.split('.');
  if (!parts.length || parts.some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) throw Error('Invalid profile field');
  let cursor = value; for (const key of parts.slice(0, -1)) cursor = cursor[key] ||= {};
  cursor[parts.at(-1)] = next; return value;
}
export const getXenoValue = read;
// Numeric profile colours are linear-sRGB radiance. HTML colour controls and
// conventional hex strings use the sRGB transfer function, exactly once.
export const linearToSrgb = value => {const n=Math.max(0,Math.min(1,value));return n<=.0031308?n*12.92:1.055*n**(1/2.4)-.055;};
export const srgbToLinear = value => {const n=Math.max(0,Math.min(1,value));return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;};
export function colorToHex(value) { return '#' + value.map(n => Math.round(linearToSrgb(n) * 255).toString(16).padStart(2, '0')).join(''); }
export function hexToColor(value) { return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? [1, 3, 5].map(i => srgbToLinear(parseInt(value.slice(i, i + 2), 16) / 255)) : null; }

/** The early flat prototype imports through an explicit migration. */
export function migrateXenoProfile(value) {
  if (!object(value)) throw Error('An environmental profile must be an object');
  if (value.format !== undefined && value.format !== XENO_PROFILE_FORMAT) throw Error('This is not a WebSurf XenoFX profile');
  if (value.version === 0) {
    const migrated = {...value, version: 1};
    if ('masterIntensity' in value) migrated.intensity = value.masterIntensity;
    if ('animationRate' in value) migrated.animationSpeed = value.animationRate;
    delete migrated.masterIntensity; delete migrated.animationRate; return migrated;
  }
  if (value.version !== undefined && value.version !== XENO_PROFILE_VERSION) throw Error('Unsupported XenoFX profile version');
  return value;
}
export function normaliseXenoProfile(input = {}) {
  const value = object(input) ? input : {}, result = structuredClone(DEFAULT_XENO_PROFILE);
  result.id = typeof value.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value.id) ? value.id : result.id;
  for (const key of ['name', 'description']) if (typeof value[key] === 'string') result[key] = value[key].replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, key === 'name' ? 100 : 600) || result[key];
  for (const [path, [low, high]] of Object.entries(XENO_NUMERIC_BOUNDS)) {
    const n = read(value, path);
    if (typeof n === 'number' && Number.isFinite(n)) setXenoValue(result, path, Math.max(low, Math.min(high, integers.has(path) ? Math.round(n) : n)));
  }
  for (const [path, values] of Object.entries(enumFields)) if (values.includes(read(value, path))) setXenoValue(result, path, read(value, path));
  for (const path of ['enabled', 'adaptive', 'clouds.enabled', 'volume.enabled', 'volume.invert', 'volume.repeat', 'temporal.feedback']) if (typeof read(value, path) === 'boolean') setXenoValue(result, path, read(value, path));
  for (const path of colorPaths) {
    const raw = read(value, path), color = hexToColor(raw) || raw;
    if (Array.isArray(color) && color.length === 3 && color.every(Number.isFinite)) setXenoValue(result, path, color.map(n => Math.max(0, Math.min(1, n))));
  }
  for (const path of ['sky.sunDirection', 'clouds.position', 'clouds.size', 'volume.position', 'volume.size']) {
    const vector = read(value, path), direction = path === 'sky.sunDirection', size = path.endsWith('.size');
    if (Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite)) setXenoValue(result, path, vector.map(n => Math.max(size ? 1 : direction ? -1 : -250000, Math.min(direction ? 1 : 250000, n))));
  }
  if (Math.hypot(...result.sky.sunDirection) < 0.001) result.sky.sunDirection = [...DEFAULT_XENO_PROFILE.sky.sunDirection];
  return result;
}
function inspect(value, template, path = '') {
  if (!object(value)) throw Error((path || 'Profile') + ' must be an object');
  for (const [key, raw] of Object.entries(value)) {
    if (!Object.hasOwn(template, key)) throw Error('Unknown XenoFX field: ' + (path ? path + '.' : '') + key);
    const field = path ? path + '.' + key : key, sample = template[key];
    if (object(sample)) { inspect(raw, sample, field); continue; }
    if (colorPaths.has(field) && hexToColor(raw)) continue;
    if (Array.isArray(sample)) {
      if (!Array.isArray(raw) || raw.length !== 3 || !raw.every(Number.isFinite)) throw Error(field + ' must contain three finite numbers');
      const bounds = colorPaths.has(field) ? [0, 1] : field === 'sky.sunDirection' ? [-1, 1] : field.endsWith('.size') ? [1, 250000] : [-250000, 250000];
      if (raw.some(n => n < bounds[0] || n > bounds[1])) throw Error(field + ' is outside its supported range');
    } else if (typeof raw !== typeof sample) throw Error(field + ' has an invalid type');
    else if (typeof raw === 'number') {
      const bound = XENO_NUMERIC_BOUNDS[field];
      if (!Number.isFinite(raw) || (bound && (raw < bound[0] || raw > bound[1])) || (integers.has(field) && !Number.isInteger(raw))) throw Error(field + ' is outside its supported range');
    } else if (enumFields[field] && !enumFields[field].includes(raw)) throw Error('Unsupported ' + field);
    else if (typeof raw === 'string' && raw.length > (field === 'description' ? 600 : field === 'id' ? 80 : 100)) throw Error(field + ' is too long');
  }
}
export function validateXenoProfile(input) {
  const value = migrateXenoProfile(input); inspect(value, DEFAULT_XENO_PROFILE);
  if (value.id !== undefined && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value.id)) throw Error('Invalid profile id');
  if (value.sky?.sunDirection && Math.hypot(...value.sky.sunDirection) < 0.001) throw Error('The sun direction cannot be zero');
  return normaliseXenoProfile(value);
}
export function parseXenoProfile(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > XENO_PROFILE_MAX_BYTES) throw Error('Profile exceeds the 64 KiB import limit');
  let parsed; try { parsed = JSON.parse(text); } catch { throw Error('Profile is not valid JSON'); }
  if (parsed?.format !== XENO_PROFILE_FORMAT || ![0, 1].includes(parsed?.version)) throw Error('Choose a versioned WebSurf XenoFX profile');
  return validateXenoProfile(parsed);
}
export function exportXenoProfile(profile) { return JSON.stringify(normaliseXenoProfile(profile), null, 2) + '\n'; }
const qualityPlans = freeze({
  classic: { budgetMs: 0, cloudCacheResolution: 16, volumeCacheResolution: 16, cloudRaySteps: 0, volumeRaySteps: 0, lightSteps: 0, renderDivider: 4, densityHz: 0, lightHz: 0, skyHz: 1, textureBudgetMB: 0, materialDetail: 0 },
  competitive: { budgetMs: 1, cloudCacheResolution: 16, volumeCacheResolution: 16, cloudRaySteps: 0, volumeRaySteps: 0, lightSteps: 0, renderDivider: 4, densityHz: 0, lightHz: 0, skyHz: 2, textureBudgetMB: 24, materialDetail: 0.2 },
  performance: { budgetMs: 2, cloudCacheResolution: 24, volumeCacheResolution: 24, cloudRaySteps: 16, volumeRaySteps: 16, lightSteps: 1, renderDivider: 4, densityHz: 4, lightHz: 2, skyHz: 4, textureBudgetMB: 48, materialDetail: 0.35 },
  balanced: { budgetMs: 4, cloudCacheResolution: 32, volumeCacheResolution: 32, cloudRaySteps: 24, volumeRaySteps: 24, lightSteps: 2, renderDivider: 2, densityHz: 8, lightHz: 4, skyHz: 8, textureBudgetMB: 96, materialDetail: 0.55 },
  immersive: { budgetMs: 8, cloudCacheResolution: 48, volumeCacheResolution: 48, cloudRaySteps: 40, volumeRaySteps: 40, lightSteps: 3, renderDivider: 2, densityHz: 12, lightHz: 6, skyHz: 12, textureBudgetMB: 160, materialDetail: 0.8 },
  extreme: { budgetMs: 16, cloudCacheResolution: 64, volumeCacheResolution: 64, cloudRaySteps: 64, volumeRaySteps: 64, lightSteps: 6, renderDivider: 1, densityHz: 20, lightHz: 10, skyHz: 20, textureBudgetMB: 256, materialDetail: 1 },
});
export const XENO_QUALITY_PLANS = qualityPlans;
export function getXenoQuality(input, {level = 0} = {}) {
  const profile = normaliseXenoProfile(input), requestedIndex = XENO_QUALITIES.indexOf(profile.quality);
  const index = !profile.enabled || profile.intensity === 0 ? 0 : Math.max(requestedIndex === 0 ? 0 : 1, requestedIndex - Math.max(0, Math.min(4, Math.floor(Number(level) || 0))));
  const tier = XENO_QUALITIES[index], plan = qualityPlans[tier];
  return {...plan, tier, requestedTier: profile.quality, adaptiveLevel: Math.max(0, requestedIndex - index), enabled: index > 0,
    cloudRaySteps: Math.min(profile.clouds.raySteps, plan.cloudRaySteps), lightSteps: Math.min(profile.clouds.lightSteps, plan.lightSteps),
    cloudCacheResolution: Math.min(profile.clouds.cacheResolution, plan.cloudCacheResolution), volumeCacheResolution: Math.min(profile.volume.cacheResolution, plan.volumeCacheResolution),
    densityHz: Math.min(60 / profile.clouds.cacheInterval, plan.densityHz), materialDetail: Math.min(profile.material.detail, plan.materialDetail),
    bloom: index > 1, feedback: index > 1 && profile.temporal.feedback};
}
/** Numeric regional transitions. Discrete field families switch at midpoint. */
export function blendXenoProfiles(a, b, fraction) {
  const left = normaliseXenoProfile(a), right = normaliseXenoProfile(b), t = Math.max(0, Math.min(1, Number(fraction) || 0));
  function mix(x, y) {
    if (typeof x === 'number' && typeof y === 'number') return x + (y - x) * t;
    if (Array.isArray(x)) return x.map((value, i) => mix(value, y[i]));
    if (object(x)) return Object.fromEntries(Object.keys(x).map(key => [key, mix(x[key], y[key])]));
    return t < 0.5 ? x : y;
  }
  const result = mix(left, right); result.seed = left.seed; result.version = 1; return normaliseXenoProfile(result);
}
