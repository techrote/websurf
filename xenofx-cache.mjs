/** XenoField-derived workload / cadence contracts. No renderer or simulation imports.
 * Donor: techrote/XenoField e6bdf5e741a69976be81066329cecda4cd6e20f6.
 * See docs/xenoscape-001/TRANSPLANTATION.md for provenance and fidelity boundaries.
 */
import { NOIXTUR_ATLAS_BYTES } from './xenofx-noixtur.mjs';
import { getXenoQuality, XENO_QUALITY_PLANS } from './xenofx-profile.mjs';
export const XENO_DONOR_REVISION = 'e6bdf5e741a69976be81066329cecda4cd6e20f6';
export const XENO_QUALITY_TIERS = XENO_QUALITY_PLANS;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback) => Number.isFinite(Number(n)) ? Number(n) : fallback;

/** Area-based sizing and worst-case format accounting, adapted from donor quality.js.
 * The estimate includes persistent optional textures plus 32% retirement headroom;
 * it does not pretend to measure driver allocations or physical VRAM.
 */
export function planXenoWorkload(profile = {}, width = 1, height = 1, { maxTextureDimension2D = 8192, maxTextureDimension3D = 256, backend = 'webgpu', adaptiveScale = 1, quality = getXenoQuality(profile) } = {}) {
  const requestedQuality = Object.hasOwn(XENO_QUALITY_TIERS, profile.quality) ? profile.quality : 'balanced';
  const tier = quality;
  const enabled = quality.enabled;
  const factor = clamp(finite(adaptiveScale, 1), .25, 1);
  const requestedWidth = clamp(Math.floor(finite(width, 1)), 1, Math.max(1, maxTextureDimension2D));
  const requestedHeight = clamp(Math.floor(finite(height, 1)), 1, Math.max(1, maxTextureDimension2D));
  let targetWidth=requestedWidth,targetHeight=requestedHeight;
  const clouds = enabled && profile.clouds?.enabled === true && tier.cloudRaySteps > 0;
  const volume = enabled && profile.volume?.enabled === true && tier.volumeRaySteps > 0;
  const cloudRequested = clamp(Math.round(finite(profile.clouds?.cacheResolution, 64)), 16, 128);
  const edge = (wanted, cap) => Math.max(8, Math.floor(Math.min(wanted, cap * factor, maxTextureDimension3D) / 4) * 4);
  const cloudEdge = clouds ? edge(cloudRequested, tier.cloudCacheResolution) : 0;
  const volumeEdge = volume ? edge(finite(profile.volume?.cacheResolution,32), tier.volumeCacheResolution) : 0;
  const rayDivider = Math.min(8, tier.renderDivider / Math.sqrt(factor));
  let rayWidth = Math.max(1, Math.ceil(targetWidth / rayDivider));
  let rayHeight = Math.max(1, Math.ceil(targetHeight / rayDivider));
  const cloudSteps = clouds ? Math.max(4, Math.min(Math.round(finite(profile.clouds?.raySteps, 32)), Math.floor(tier.cloudRaySteps * factor))) : 0;
  const volumeSteps = volume ? Math.max(4, Math.floor(tier.volumeRaySteps * factor)) : 0;
  const lightSteps = clouds ? Math.max(0, Math.min(Math.round(finite(profile.clouds?.lightSteps, 2)), tier.lightSteps)) : 0;
  // Source cloud cacheUpdate was a frame interval. WebSurf converts that nominal
  // 60 Hz interval to seconds, then caps work independently of render/sim rates.
  const cloudHz = clouds ? Math.min(tier.densityHz, 60 / Math.max(1, finite(profile.clouds?.cacheInterval, 1))) * factor : 0;
  const densityHz = volume ? Math.min(tier.densityHz, Math.max(.1, finite(profile.volume?.rate, 4))) * factor : 0;
  const lightHz = volume ? Math.min(tier.lightHz, Math.max(.1, finite(profile.volume?.lightRate, 2))) * factor : 0;
  const skyWidth = enabled ? (tier.tier === 'competitive' ? 256 : tier.tier === 'extreme' ? 1024 : 512) : 0;
  const skyHeight = skyWidth / 2;
  const materialAtlas=enabled&&profile.material?.style!=='classic';
  const atlasBytes=materialAtlas?NOIXTUR_ATLAS_BYTES:0;
  const skyMipCount=enabled&&materialAtlas&&finite(profile.material?.reflection,.25)>0?Math.floor(Math.log2(skyWidth))+1:1;
  const feedback = enabled && quality.feedback && profile.temporal?.feedback === true;
  const bloom = enabled && quality.bloom && (finite(profile.optics?.bloom, 0) > 0 || finite(profile.optics?.darkBloom, 0) > 0);
  // GL uses RGBA16F 3D caches too, generated one slice per render pass. The
  // bounded shader approximation changes the density graph, not ownership.
  const cacheBytes = cloudEdge ** 3 * 16 + volumeEdge ** 3 * 24;
  let skyBytes=0;for(let mip=0;mip<skyMipCount;mip++)skyBytes+=Math.max(1,skyWidth>>mip)*Math.max(1,skyHeight>>mip)*16;if(!enabled)skyBytes=0;
  // WebGPU foreground HDR/depth belongs to the host. WebGL's optional graph
  // owns that foreground target in addition to its 8-byte composition target.
  const fullBytesPerPixel = enabled ? (backend==='webgl'?20:8) + (feedback ? 16 : 0) : 0;
  const budgetBytes = enabled ? tier.textureBudgetMB * 1024 ** 2 : 0;
  const usableBytes = budgetBytes * .68;
  // RGBA16F radiance + RG32F weighted/scene metric depth = 16 bytes.
  // The prior conservative 16-byte estimate already reserved this channel.
  const raysBytesPerPixel = clouds || volume ? 16 : 0;
  const conservativePixelCost=fullBytesPerPixel+(bloom?2:0)+raysBytesPerPixel/(rayDivider*rayDivider);
  const pixelsByMemory=enabled?Math.max(1,(usableBytes-cacheBytes-skyBytes-atlasBytes)/Math.max(1,conservativePixelCost)):requestedWidth*requestedHeight;
  const screenScale=Math.min(1,Math.sqrt(pixelsByMemory/(requestedWidth*requestedHeight)));
  targetWidth=Math.max(1,Math.floor(requestedWidth*screenScale));targetHeight=Math.max(1,Math.floor(requestedHeight*screenScale));
  rayWidth=Math.max(1,Math.ceil(targetWidth/rayDivider));rayHeight=Math.max(1,Math.ceil(targetHeight/rayDivider));
  const postBytes=bloom?Math.ceil(targetWidth/4)*Math.ceil(targetHeight/4)*16:0;
  const fixedBytes=cacheBytes+skyBytes+atlasBytes+targetWidth*targetHeight*fullBytesPerPixel+postBytes;
  if (raysBytesPerPixel && fixedBytes + rayWidth * rayHeight * raysBytesPerPixel > usableBytes) {
    const area = Math.max(1, (usableBytes - fixedBytes) / raysBytesPerPixel);
    const scale = Math.min(1, Math.sqrt(area / (rayWidth * rayHeight)));
    rayWidth = Math.max(1, Math.floor(rayWidth * scale)); rayHeight = Math.max(1, Math.floor(rayHeight * scale));
  }
  const estimatedBytes = Math.ceil(fixedBytes + rayWidth * rayHeight * raysBytesPerPixel);
  return Object.freeze({ enabled, backend, requestedQuality, actualQuality: tier.tier, budgetMs: tier.budgetMs, adaptiveScale: factor,
    width: targetWidth, height: targetHeight, requestedWidth, requestedHeight, screenScale, resolutionLimited:screenScale<.999, rayWidth, rayHeight, rayDivider,
    cloudRequested, cloudEdge, volumeEdge, cloudSteps, volumeSteps, lightSteps,
    cloudHz, densityHz, lightHz, skyHz: enabled ? tier.skyHz * factor : 0, skyWidth, skyHeight, skyMipCount, materialAtlas, atlasBytes,
    materialDetail: enabled ? tier.materialDetail : 0, feedback, bloom, cacheBytes, skyBytes,
    estimatedBytes, budgetBytes, allocationLimited: estimatedBytes > usableBytes,
    signature: [targetWidth, targetHeight, rayWidth, rayHeight, cloudEdge, volumeEdge, skyWidth, skyMipCount, materialAtlas?1:0, feedback ? 1 : 0, bloom ? 1 : 0].join(':') });
}

/** One-entry, value-keyed workload memo for renderer-owned normalized profiles.
 * The planner is pure. Key the complete set of scalar planning dependencies,
 * not object identity (UI and adaptive quality may reuse mutable objects).
 * Colour/position/clock/material-style detail outside allocation stays live in
 * uniform packing. This cache owns no GPU resources.
 */
export function createXenoWorkloadMemo() {
  let previous=null,result=null,hits=0,misses=0;
  function plan(profile,width,height,options={}) {
    const c=profile.clouds||{},v=profile.volume||{},m=profile.material||{},o=profile.optics||{},t=profile.temporal||{},q=options.quality;
    const key=[width,height,options.maxTextureDimension2D,options.maxTextureDimension3D,options.backend,options.adaptiveScale,
      profile.enabled,profile.intensity,profile.quality,c.enabled,c.cacheResolution,c.raySteps,c.lightSteps,c.cacheInterval,
      v.enabled,v.cacheResolution,v.rate,v.lightRate,m.style,m.reflection,m.detail,t.feedback,o.bloom,o.darkBloom,
      q===undefined,q?.enabled,q?.tier,q?.budgetMs,q?.cloudCacheResolution,q?.volumeCacheResolution,q?.cloudRaySteps,q?.volumeRaySteps,
      q?.lightSteps,q?.renderDivider,q?.densityHz,q?.lightHz,q?.skyHz,q?.textureBudgetMB,q?.materialDetail,q?.feedback,q?.bloom];
    if(previous&&key.every((value,index)=>Object.is(value,previous[index]))){hits++;return result;}
    const next=planXenoWorkload(profile,width,height,options);
    previous=key;result=next;misses++;return result;
  }
  return {plan,stats:()=>({hits,misses,entries:result?1:0})};
}

/** Multi-rate clock. One due update after any stall; never a catch-up loop. */
export class XenoCadence {
  constructor() { this.reset(); }
  reset() { this.nextAt = -Infinity; this.lastAt = null; this.rate = null; this.signature = null; this.generations = 0; this.clockRewinds = 0; this.interpolate = false; }
  sample(now, rate, signature = '', { paused = false } = {}) {
    now = finite(now, this.lastAt ?? 0); rate = Math.max(0, finite(rate, 0));
    const rewind = this.lastAt !== null && now < this.lastAt;
    if (rewind) this.clockRewinds++;
    const changed = signature !== this.signature || rate !== this.rate || rewind;
    const due = rate > 0 && (this.generations === 0 || changed || !paused && now >= this.nextAt);
    this.signature = signature; this.rate = rate;
    if (due) { this.lastAt = now; this.nextAt = now + 1 / rate; this.generations++; this.interpolate = this.generations > 1 && !changed && !paused; }
    // A replacement must become visible even while environmental time is
    // frozen. Keep that generation published until the next timed update.
    const blend = this.interpolate ? clamp((now - this.lastAt) * rate, 0, 1) : 1;
    return { due, blend, generations: this.generations, nextAt: this.nextAt, changed };
  }
}

/** Independent, artistic-only history. Conservative reconstruction never reads it. */
export class XenoHistoryState {
  constructor() { this.resets = 0; this.invalidate('initial'); }
  invalidate(reason = 'explicit') { this.valid = false; this.age = 0; this.lastReset = String(reason); this.resets++; this.previousCamera = null; }
  observeCamera(position, forward, worldScale = 1000) {
    const p = [...position], f = [...forward];
    if (this.previousCamera) {
      const distance = Math.hypot(...p.map((v, i) => v - this.previousCamera.position[i]));
      const facing = f.reduce((s, v, i) => s + v * this.previousCamera.forward[i], 0);
      if (distance > Math.max(500, worldScale * 2) || facing < .75) this.invalidate('camera discontinuity');
    }
    this.previousCamera = { position: p, forward: f };
  }
  complete() { this.valid = true; this.age++; }
  metrics() { return { valid: this.valid, age: this.age, resets: this.resets, lastReset: this.lastReset }; }
}

/** A stable seeded reference hash; deliberately independent of simulation RNG. */
export function xenoHash(seed, x = 0, y = 0, z = 0) {
  let n = (Math.trunc(seed) ^ Math.imul(Math.trunc(x), 374761393) ^ Math.imul(Math.trunc(y), 668265263) ^ Math.imul(Math.trunc(z), 2147483647)) >>> 0;
  n = Math.imul(n ^ n >>> 13, 1274126177) >>> 0;
  return ((n ^ n >>> 16) >>> 0) / 4294967295;
}

export function rayBoxSpan(origin, direction, center, size, sceneDistance = Infinity) {
  let entry = 0, exit = sceneDistance;
  for (let axis = 0; axis < 3; axis++) {
    const lo = center[axis] - size[axis] * .5, hi = center[axis] + size[axis] * .5;
    if (Math.abs(direction[axis]) < 1e-12) { if (origin[axis] < lo || origin[axis] > hi) return null; continue; }
    let a = (lo - origin[axis]) / direction[axis], b = (hi - origin[axis]) / direction[axis];
    if (a > b) [a, b] = [b, a]; entry = Math.max(entry, a); exit = Math.min(exit, b);
    if (exit <= entry) return null;
  }
  return [entry, exit];
}

/** Hardware depth is nonlinear view-Z; the marcher clips metric ray distance. */
export function depthToRayDistance(depth, near, far, rayForwardCosine = 1) {
  if (depth >= 1) return far / Math.max(.00001, rayForwardCosine);
  return near * far / Math.max(1e-6, far - clamp(depth, 0, 1) * (far - near)) / Math.max(.00001, rayForwardCosine);
}
