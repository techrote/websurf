import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_XENO_PROFILE, normaliseXenoProfile, validateXenoProfile, parseXenoProfile, exportXenoProfile, getXenoQuality, blendXenoProfiles, colorToHex, hexToColor} from './xenofx-profile.mjs';
import {createXenoProfileStore, exportXenoSidecar, parseXenoSidecar, XENO_STORE_KEY} from './xenofx-store.mjs';
import {createXenoRuntime, createXenoQualityController, distribution} from './xenofx-runtime.mjs';
const enabled = normaliseXenoProfile({id: 'nebula', name: 'Nebula', enabled: true, clouds: {enabled: true}, volume: {enabled: true}});
const memory = () => { const rows = new Map(); return {getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value)}; };

test('portable XenoFX profiles round trip exactly, normalize colors, and migrate version zero explicitly', () => {
  const profile = validateXenoProfile({...enabled, sky: {...enabled.sky, zenith: '#336699'}});
  assert.deepEqual(profile.sky.zenith, [.033104766570885055, .13286832155381798, .31854677812509186]);
  assert.deepEqual(parseXenoProfile(exportXenoProfile(profile)), profile);
  const old = {format: 'websurf-xenofx', version: 0, masterIntensity: 1.2, animationRate: .5};
  const migrated = parseXenoProfile(JSON.stringify(old));
  assert.equal(migrated.version, 1); assert.equal(migrated.intensity, 1.2); assert.equal(migrated.animationSpeed, .5);
  assert.equal(DEFAULT_XENO_PROFILE.sky.zenith[0], .035, 'normalisation never mutates frozen defaults');
});
test('colour controls round-trip sRGB bytes without relabelling existing linear profile arrays',()=>{
  for(let i=0;i<256;i++){const h=i.toString(16).padStart(2,'0'),hex='#'+h+h+h;assert.equal(colorToHex(hexToColor(hex)),hex);}
  assert.equal(colorToHex([0,.21404114048223255,1]),'#0080ff');
  const linear=[.2,.4,.6];assert.deepEqual(validateXenoProfile({...enabled,sky:{...enabled.sky,zenith:linear}}).sky.zenith,linear);
});
test('malformed imports reject versions, unknown fields, poison keys, nonfinite numbers and allocation extremes', () => {
  for (const data of [{...enabled, version: 8}, {...enabled, clouds: {cacheResolution: 8192}}, {...enabled, volume: {size: [1, -1, 2]}},
    {...enabled, sky: {sunDirection: [0, 0, 0]}}, {...enabled, arbitraryCode: 'void 0'}, {...enabled, intensity: '1'}, {...enabled, seed: 1.5}]) {
    assert.throws(() => parseXenoProfile(JSON.stringify(data)));
  }
  assert.throws(() => validateXenoProfile({...enabled, intensity: Infinity}));
  assert.throws(() => parseXenoProfile('{"format":"websurf-xenofx","version":1,"__proto__":{"polluted":true}}'));
  assert.equal({}.polluted, undefined);
  assert.throws(() => parseXenoProfile(' '.repeat(65537)));
  assert.throws(() => parseXenoProfile(JSON.stringify({enabled: true})), /versioned/);
});
test('UI bounds and quality plans cap expensive work while disabled and Classic eliminate FX', () => {
  const clamped = normaliseXenoProfile({enabled: true, intensity: 999, seed: -1, clouds: {cacheResolution: 999, raySteps: 999}, quality: 'balanced'});
  assert.equal(clamped.intensity, 2); assert.equal(clamped.seed, 0);
  assert.equal(getXenoQuality(clamped).cloudCacheResolution, 32); assert.equal(getXenoQuality(clamped).cloudRaySteps, 24);
  assert.equal(getXenoQuality({...clamped, enabled: false}).enabled, false);
  assert.equal(getXenoQuality({...clamped, intensity: 0}).cloudRaySteps, 0);
  assert.equal(getXenoQuality({...clamped, quality: 'competitive'}).volumeRaySteps, 0);
  assert.equal(getXenoQuality({...clamped, quality: 'extreme'}, {level: 2}).tier, 'balanced');
});
test('saved profiles duplicate, rename, restore and bind by course content outside the course document', () => {
  const storage = memory(), store = createXenoProfileStore(storage);
  const first = store.put(enabled).profile, second = store.put(first, {duplicate: true, name: 'Second sky'}).profile;
  assert.notEqual(first.id, second.id); assert.equal(store.list().length, 2);
  store.rename(second.id, 'Changed name'); store.bind('course-deadbeef', first);
  const loaded = createXenoProfileStore(storage);
  assert.equal(loaded.getBinding('course-deadbeef'), first.id); assert.equal(loaded.get(second.id).name, 'Changed name');
  const document = {id: 'course', stages: [[0, 1, 2]]}, before = JSON.stringify(document);
  const sidecar = parseXenoSidecar(exportXenoSidecar({courseId: document.id, courseHash: 'course-deadbeef', profile: first}), 'course-deadbeef');
  assert.deepEqual(sidecar.profile, first); assert.equal(JSON.stringify(document), before);
  assert.throws(() => parseXenoSidecar(exportXenoSidecar({courseHash: 'course-deadbeef', profile: first}), 'another-course'), /different course/);
  loaded.remove(first.id); assert.equal(loaded.getBinding('course-deadbeef'), null);
});
test('unavailable or corrupt storage remains session-usable with an explicit warning', () => {
  const blocked = createXenoProfileStore({getItem() {throw Error('blocked');}, setItem() {throw Error('blocked');}});
  assert.match(blocked.snapshot().warning, /could not be read/);
  const saved = blocked.put(enabled); assert.equal(saved.ok, false); assert.equal(blocked.list().length, 1);
  const storage = memory(); storage.setItem(XENO_STORE_KEY, '{"format":"websurf-xenofx-library","version":99}');
  assert.equal(createXenoProfileStore(storage).snapshot().active, 'classic');
});
test('environment clock drops stall debt, respects visibility, and invalidates histories without simulation access', () => {
  const runtime = createXenoRuntime(enabled);
  runtime.advance(1000); runtime.advance(1050); assert.equal(runtime.time, .05);
  runtime.advance(10000); assert.ok(Math.abs(runtime.time - .15) < 1e-10);
  runtime.advance(15000, {hidden: true}); assert.ok(Math.abs(runtime.time - .15) < 1e-10);
  runtime.invalidate('teleport'); assert.equal(runtime.snapshot().generation, 1); assert.equal(runtime.snapshot().resetReason, 'teleport');
  runtime.advance(20000); assert.ok(Math.abs(runtime.time - .15) < 1e-10);
  runtime.advance(20100, {reducedMotion: true}); assert.ok(Math.abs(runtime.time - .165) < 1e-10);
});
test('adaptive environmental quality has hysteresis, bounded recovery, and reports the measurement source', () => {
  const controller = createXenoQualityController(), profile = {...enabled, adaptive: true, quality: 'extreme'};
  for (let i = 0; i < 24; i++) controller.observe({profile, now: i * 16, costMs: 40});
  assert.equal(controller.snapshot().level, 1); assert.equal(controller.snapshot().source, 'cpu-submission');
  for (let i = 0; i < 100; i++) controller.observe({profile, now: 400 + i * 16, costMs: 40});
  assert.equal(controller.snapshot().level, 1, 'minimum dwell blocks oscillation');
  for (let i = 0; i < 600; i++) controller.observe({profile, now: 2400 + i * 16, costMs: 1});
  assert.equal(controller.snapshot().level, 0);
  controller.observe({profile: {...profile, adaptive: false}, now: 20000, costMs: 40});
  assert.equal(controller.quality(profile).tier, 'extreme');
});
test('regional profile interpolation is bounded and preserves the originating environmental seed', () => {
  const other = normaliseXenoProfile({...enabled, seed: 25, intensity: 1.5, sky: {family: 'corona', zenith: [1, 0, 0]}});
  const middle = blendXenoProfiles(enabled, other, .5);
  assert.equal(middle.seed, enabled.seed); assert.equal(middle.intensity, 1.1); assert.equal(middle.sky.family, 'corona');
  assert.deepEqual(distribution([4, 1, 2, 3, NaN]), {count: 4, p50: 2, p95: 4, p99: 4, worst: 4});
});
test('adaptive quality counts completed GPU samples once and labels the measured span', () => {
  const runtime = createXenoRuntime({...enabled, adaptive:true, quality:'extreme'});
  for (let i = 0; i < 400; i++) runtime.observeSubmission(1, i * 16, {ms:40, serial:'renderer-1:1'});
  assert.equal(runtime.snapshot().adaptive.level, 0, 'one retained sample is not 400 independent measurements');
  for (let i = 2; i <= 24; i++) runtime.observeSubmission(1, 7000 + i * 250, {ms:40, serial:'renderer-1:' + i});
  assert.equal(runtime.snapshot().adaptive.level, 1);
  assert.equal(runtime.snapshot().adaptive.source, 'gpu-environment-and-presentation');
  assert.equal(runtime.snapshot().cpuSubmissionMs.count, 423);
  assert.equal(runtime.snapshot().gpuObservation.serial, 'renderer-1:24');
});
