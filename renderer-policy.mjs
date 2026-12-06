/** Presentation-only policies. This module intentionally imports no simulation. */
export const RENDERER_MODES = Object.freeze(['auto', 'webgl', 'webgpu']);
export const RENDER_LIMITS = Object.freeze({ maxDimension: 8192, maxPixels: 16777216, maxDraws: 8192, geometryBytes: 268435456, textureBytes: 134217728 });

export function rendererMode(value) { return RENDERER_MODES.includes(value) ? value : 'auto'; }

export function renderDimensions(width, height, pixelRatio = 1, limits = RENDER_LIMITS) {
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const cssWidth = Math.max(1, Math.floor(finite(width, 1))), cssHeight = Math.max(1, Math.floor(finite(height, 1)));
  const requestedRatio = Math.max(.25, Math.min(4, finite(pixelRatio, 1)));
  const maxDimension = Math.max(1, limits.maxDimension || RENDER_LIMITS.maxDimension);
  const maxPixels = Math.max(1, limits.maxPixels || RENDER_LIMITS.maxPixels);
  const scale = Math.min(requestedRatio, maxDimension / cssWidth, maxDimension / cssHeight, Math.sqrt(maxPixels / (cssWidth * cssHeight)));
  const actualWidth = Math.max(1, Math.floor(cssWidth * scale)), actualHeight = Math.max(1, Math.floor(cssHeight * scale));
  return { width: actualWidth, height: actualHeight, cssWidth, cssHeight, requestedRatio, actualRatio: scale, bounded: scale < requestedRatio };
}

export function frameDistribution(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return { samples: 0, p50: null, p95: null, p99: null, worst: null };
  const percentile = p => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), worst: sorted.at(-1) };
}

/** A bounded record, rather than an ever-growing per-frame history. */
export function createFrameHistory(capacity = 600) {
  const limit = Math.max(16, Math.min(10000, Math.floor(capacity) || 600)), values = new Float64Array(limit);
  let head = 0, count = 0, longFrames = 0, cached = null, cachedAt = -Infinity;
  return {
    record(ms) { if (!Number.isFinite(ms) || ms < 0) return; values[head] = ms; head = (head + 1) % limit; count = Math.min(limit, count + 1); if (ms > 50) longFrames++; },
    snapshot({minimumIntervalMs = 0} = {}) {
      const now = performance.now();
      if (!cached || minimumIntervalMs <= 0 || now - cachedAt >= minimumIntervalMs) { cached = Object.freeze({...frameDistribution(Array.from(values.subarray(0, count))), longFrames}); cachedAt = now; }
      return cached;
    },
    reset() { head = 0; count = 0; longFrames = 0; cached = null; cachedAt = -Infinity; }
  };
}

/** Generation fencing prevents late adapter initialization replacing a newer choice. */
export function createBackendTransition(initial = 'webgl') {
  let epoch = 0, disposed = false, requested = rendererMode(initial), actual = 'webgl', status = 'ready', reason = '';
  return {
    begin(mode) { if (disposed) return epoch; requested = rendererMode(mode); status = requested === actual ? 'ready' : 'initializing'; reason = ''; return ++epoch; },
    current(token) { return !disposed && token === epoch; },
    finish(token, backend, explanation = '') { if (disposed || token !== epoch) return false; actual = backend; status = explanation ? 'fallback' : 'ready'; reason = explanation; return true; },
    snapshot() { return { requestedBackend: requested, activeBackend: actual, backendStatus: status, backendReason: reason, backendGeneration: epoch }; },
    dispose() { disposed = true; status = 'disposed'; epoch++; }
  };
}
