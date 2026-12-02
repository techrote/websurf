/** XenoField V4.4b Noixtur detail atlas.
 * Donor e6bdf5e741a69976be81066329cecda4cd6e20f6:
 * src/render/renderer.js noise/detailAtlas and
 * src/environment/pattern.js downsample/halfFloat/mipChain.
 * The equations, source seeds, channels and mip packing are retained.
 * Runtime work is bounded and memoized; no simulation state is consulted.
 */
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

export function periodicNoixturNoise(x, y, period, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
  const gradient = (a, b, dx, dy) => {
    a = (a % period + period) % period; b = (b % period + period) % period;
    const q = Math.sin(a * 127.1 + b * 311.7 + seed * 7.13) * 43758.5453;
    const angle = (q - Math.floor(q)) * Math.PI * 2;
    return Math.cos(angle) * dx + Math.sin(angle) * dy;
  };
  const a = gradient(ix, iy, fx, fy), b = gradient(ix + 1, iy, fx - 1, fy);
  const c = gradient(ix, iy + 1, fx, fy - 1), d = gradient(ix + 1, iy + 1, fx - 1, fy - 1);
  return (a + (b - a) * smooth(fx)) * (1 - smooth(fy)) + (c + (d - c) * smooth(fx)) * smooth(fy);
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function noixturHalfFloat(value) {
  f32[0] = clamp(Number.isFinite(value) ? value : 0, -65504, 65504);
  const x = u32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 127 + 15, m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return sign; return sign | ((((m | 0x800000) >> (1 - e)) + 0x1000) >> 13); }
  if (e >= 31) return sign | 0x7bff;
  return sign | ((e << 10) + ((m + 0x1000) >> 13));
}

function downsample(data, width, height) {
  const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1), output = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / w));
    const y0 = Math.floor(y * height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * height / h));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) for (let c = 0; c < 4; c++) {
      output[(y * w + x) * 4 + c] += data[(yy * width + xx) * 4 + c] / ((x1 - x0) * (y1 - y0));
    }
  }
  return { data: output, width: w, height: h };
}

export function generateNoixturAtlas(size = 128) {
  if (!Number.isInteger(size) || size < 16 || size > 256 || (size & (size - 1))) throw Error('Noixtur atlas size must be a power of two from 16 through 256');
  let width = size, height = size, data = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let value = 0, amplitude = .6, period = 8;
    for (let octave = 0; octave < 4; octave++) {
      value += periodicNoixturNoise(x / size * period, y / size * period, period, 19 + octave * 17) * amplitude;
      amplitude *= .5; period *= 2;
    }
    const i = (y * size + x) * 4;
    data[i] = clamp(.5 + value, 0, 1);
    data[i + 1] = clamp(Math.abs(value) * 3.8, 0, 1);
    data[i + 2] = clamp(1 - Math.abs(value) * 3.3, 0, 1);
    data[i + 3] = clamp(.5 + periodicNoixturNoise(x / size * 16, y / size * 16, 16, 73), 0, 1);
  }
  const levels = [];
  while (true) {
    const packed = new Uint16Array(data.length);
    for (let i = 0; i < data.length; i++) packed[i] = noixturHalfFloat(data[i]);
    levels.push({ width, height, data: packed });
    if (width === 1 && height === 1) break;
    ({ data, width, height } = downsample(data, width, height));
  }
  return levels;
}

let sharedAtlas;
export function getNoixturAtlas() { return sharedAtlas ||= generateNoixturAtlas(); }
export const NOIXTUR_ATLAS_BYTES = 174760;
