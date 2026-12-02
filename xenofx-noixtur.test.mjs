import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateNoixturAtlas, getNoixturAtlas, periodicNoixturNoise, noixturHalfFloat, NOIXTUR_ATLAS_BYTES } from './xenofx-noixtur.mjs';
import { detailAtlas } from './tools/fixtures/xenofield-noixtur-v44b.mjs';
import { normaliseXenoProfile } from './xenofx-profile.mjs';
import { planXenoWorkload } from './xenofx-cache.mjs';

test('Noixtur channels and every packed mip match the frozen V4.4b donor', () => {
  const actual = generateNoixturAtlas(), original = detailAtlas();
  assert.equal(actual.length, 8);
  for (let mip = 0; mip < actual.length; mip++) assert.deepEqual(actual[mip], original[mip]);
  const buffers = actual.map(level => Buffer.from(level.data.buffer));
  assert.equal(buffers.reduce((sum, buffer) => sum + buffer.length, 0), NOIXTUR_ATLAS_BYTES);
  assert.equal(createHash('sha256').update(Buffer.concat(buffers)).digest('hex'), 'd7a79e679b5a2fc23dd53630ad390043b10b0946fb08b6bf66920c4a53504122');
});

test('source gradient noise is periodic and packed channels remain finite', () => {
  for (const point of [[.25, 1.125], [2.75, -3.5], [-7.9, 13.75]]) {
    const value = periodicNoixturNoise(...point, 8, 19);
    assert.ok(Math.abs(value - periodicNoixturNoise(point[0] + 8, point[1] - 16, 8, 19)) < 1e-12);
  }
  assert.equal(noixturHalfFloat(Infinity), 0); assert.equal(noixturHalfFloat(NaN), 0);
  assert.equal(noixturHalfFloat(1), 0x3c00); assert.equal(noixturHalfFloat(1e20), 0x7bff);
  for (const value of getNoixturAtlas()[0].data) assert.ok(value <= 0x3c00);
  assert.equal(getNoixturAtlas(), getNoixturAtlas());
  for (const invalid of [0, 15, 65, 1024, Infinity]) assert.throws(() => generateNoixturAtlas(invalid));
});

test('classic and disabled profiles allocate no atlas; reflected materials budget all radiance mips', () => {
  const p = normaliseXenoProfile({ enabled: true, quality: 'balanced', material: { style: 'spectral', reflection: 1 } });
  const reflected = planXenoWorkload(p, 1920, 1080);
  assert.equal(reflected.materialAtlas, true); assert.equal(reflected.atlasBytes, NOIXTUR_ATLAS_BYTES);
  assert.equal(reflected.skyMipCount, 10); assert.ok(reflected.skyBytes > reflected.skyWidth * reflected.skyHeight * 16);
  assert.equal(planXenoWorkload({ ...p, enabled: false }, 1920, 1080).atlasBytes, 0);
  assert.equal(planXenoWorkload({ ...p, quality: 'classic' }, 1920, 1080).atlasBytes, 0);
  assert.equal(planXenoWorkload({ ...p, material: { ...p.material, style: 'classic' } }, 1920, 1080).materialAtlas, false);
});
