import {normaliseXenoProfile, getXenoQuality, XENO_QUALITIES} from './xenofx-profile.mjs';
export function distribution(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return {count: 0, p50: null, p95: null, p99: null, worst: null};
  const percentile = p => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
  return {count: sorted.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), worst: sorted.at(-1)};
}
/** Declared measurements and hysteresis; never interprets submissions as display FPS. */
export function createXenoQualityController() {
  let level = 0, high = 0, low = 0, lastChange = -Infinity, reason = 'Fixed requested tier', lastSource = null;
  return {
    reset() { level = high = low = 0; lastChange = -Infinity; reason = 'Fixed requested tier'; lastSource = null; },
    observe({profile, now, costMs, source = 'cpu-submission'}) {
      if (!profile.adaptive || !profile.enabled) { level = high = low = 0; reason = 'Fixed requested tier'; return false; }
      if (!Number.isFinite(now) || !Number.isFinite(costMs) || costMs < 0 || costMs > 1000) return false;
      const maxLevel = Math.max(0, XENO_QUALITIES.indexOf(profile.quality) - 1);
      level = Math.min(level, maxLevel); lastSource = source;
      const target = source.startsWith('gpu-environment') ? getXenoQuality(profile).budgetMs : profile.targetFrameMs;
      high = costMs > target * 1.18 ? high + 1 : Math.max(0, high - 1); low = costMs < target * .65 ? low + 1 : 0;
      if (now - lastChange < 3000) return false;
      if (high >= 24 && costMs > target * 1.18 && level < maxLevel) { level++; high = low = 0; lastChange = now; reason = 'Reduced environmental work after sustained ' + source + ' cost'; return true; }
      if (low >= 240 && level > 0 && now - lastChange > 8000) { level--; high = low = 0; lastChange = now; reason = 'Restored environmental detail after sustained headroom'; return true; }
      reason = level ? reason : 'Monitoring ' + source + '; requested tier retained'; return false;
    },
    snapshot: () => ({level, reason, source: lastSource}), quality: profile => getXenoQuality(profile, {level}),
  };
}
/** A visual clock is deliberately independent of state.time and fixed ticks. */
export function createXenoRuntime(initial) {
  let profile = normaliseXenoProfile(initial), time = 0, previous = null, generation = 0, resetReason = 'initial';
  const controller = createXenoQualityController(), frameTimes = [], cpuTimes = [];
  let effectiveQuality = controller.quality(profile);
  let longFrames = 0, elapsedSeconds = 0, lastGpuSample = null, gpuObservation = null;
  return {
    setProfile(value, {reset = true} = {}) { const next = normaliseXenoProfile(value); if (reset || next.quality !== profile.quality || next.adaptive !== profile.adaptive) controller.reset(); profile = next; effectiveQuality = controller.quality(profile); if (reset) { generation++; resetReason = 'profile'; } return structuredClone(profile); },
    advance(now, {hidden = false, reducedMotion = false} = {}) {
      if (!Number.isFinite(now)) return time;
      if (previous !== null && !hidden) {
        const delta = Math.max(0, now - previous);
        if (delta > 50) longFrames++;
        frameTimes.push(delta); if (frameTimes.length > 1200) frameTimes.shift();
        // Discard stall debt; no burst of missed environmental updates.
        const step = Math.min(.1, delta / 1000); elapsedSeconds += step; time += step * profile.animationSpeed * (reducedMotion ? .15 : 1);
      }
      previous = now; return time;
    },
    observeSubmission(costMs, now, sample = null) {
      if (Number.isFinite(costMs)) { cpuTimes.push(costMs); if (cpuTimes.length > 1200) cpuTimes.shift(); }
      // A sampled GPU result is one observation, however many callback frames
      // retain it. Reusing it each frame would defeat adaptive hysteresis.
      const measured = sample && Number.isFinite(sample.ms) && sample.serial !== undefined;
      if (measured && sample.serial === lastGpuSample) return false;
      if (measured) { lastGpuSample = sample.serial; gpuObservation = {...sample}; }
      const changed = controller.observe({profile, now, costMs: measured ? sample.ms : costMs, source: measured ? 'gpu-environment-and-presentation' : 'cpu-submission'});
      if (changed) effectiveQuality = controller.quality(profile); return changed;
    },
    invalidate(reason = 'camera-cut') { generation++; resetReason = reason; previous = null; },
    resetClock() { time = 0; previous = null; generation++; resetReason = 'clock-reset'; },
    get profile() { return profile; }, get time() { return time; }, get generation() { return generation; }, quality: () => ({...effectiveQuality}),
    snapshot: () => ({time, generation, resetReason, elapsedSeconds, longFrames, callbackMs: distribution(frameTimes), cpuSubmissionMs: distribution(cpuTimes), gpuObservation, quality: {...effectiveQuality}, adaptive: controller.snapshot()}),
  };
}
