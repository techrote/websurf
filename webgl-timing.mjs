import { createFrameHistory } from './renderer-policy.mjs';

/** Non-blocking WebGL2 elapsed queries. Each named operation owns one query;
 * results are sums of measured operations, not a continuous GPU/display span.
 * Pending frames and query objects remain bounded even on a stalled context. */
export function createWebGLTimer(gl, {cadence = 15, maxFrames = 3, maxPasses = 32} = {}) {
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const unavailable = reason => ({available: false, reason, samples: 0, latest: null, scene: null, environmentAndPresentation: null, submittedGpuSpan: null, passes: null});
  if (!extension) return {beginFrame: () => null, endFrame() {}, poll() {}, stats: () => unavailable('EXT_disjoint_timer_query_webgl2 unavailable'), dispose() {}};
  cadence = Math.max(1, Math.floor(cadence)); maxFrames = Math.max(1, Math.min(8, Math.floor(maxFrames))); maxPasses = Math.max(1, Math.min(64, Math.floor(maxPasses)));
  const pending = [], free = [], histories = new Map(), scene = createFrameHistory(240), remainder = createFrameHistory(240), total = createFrameHistory(240);
  let disposed = false, current = null, samples = 0, rejected = 0, skipped = 0, latest = null, disjoint = false, reason = '';
  function releaseFrame(frame, destroy = false) {
    for (const item of frame.passes) { if (destroy) gl.deleteQuery(item.query); else free.push(item.query); }
    frame.passes.length = 0;
  }
  function rejectPending(message) {
    for (const frame of pending) { releaseFrame(frame, true); rejected++; } pending.length = 0;
    latest = null; reason = message;
  }
  function poll() {
    if (disposed || gl.isContextLost()) { if (!disposed) rejectPending('WebGL context lost'); return; }
    disjoint = Boolean(gl.getParameter(extension.GPU_DISJOINT_EXT));
    if (disjoint) { rejectPending('GPU timing disjoint; samples discarded'); return; }
    while (pending.length) {
      const frame = pending[0];
      if (!frame.passes.every(item => gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE))) break;
      pending.shift(); const rows = frame.passes.map(item => ({name: item.name, ms: Number(gl.getQueryParameter(item.query, gl.QUERY_RESULT)) / 1e6}));
      if (frame.invalid || rows.some(row => !Number.isFinite(row.ms) || row.ms < 0)) { rejected++; releaseFrame(frame); continue; }
      let foreground = 0, environmental = 0; const latestPasses = {};
      for (const row of rows) {
        if (/^Foreground/.test(row.name)) foreground += row.ms; else environmental += row.ms;
        if (!histories.has(row.name)) histories.set(row.name, createFrameHistory(240)); histories.get(row.name).record(row.ms);
        latestPasses[row.name] = (latestPasses[row.name] || 0) + row.ms;
      }
      scene.record(foreground); remainder.record(environmental); total.record(foreground + environmental); samples++; reason = '';
      latest = Object.freeze({sample: samples, sceneMs: foreground, environmentAndPresentationMs: environmental, submittedGpuSpanMs: null, gpuPassSumMs: foreground + environmental, measurement: 'elapsed-query pass sums', passes: Object.freeze(latestPasses)});
      releaseFrame(frame);
    }
  }
  function endFrame() {
    const frame = current; if (!frame) return;
    if (frame.depth) { if (frame.active) gl.endQuery(extension.TIME_ELAPSED_EXT); frame.depth = 0; frame.active = null; frame.invalid = true; }
    current = null;
    if (frame.passes.length) pending.push(frame);
  }
  function beginFrame(frameNumber) {
    if (disposed) return null; endFrame(); poll();
    if (gl.isContextLost() || disjoint || frameNumber % cadence !== 0) return null;
    if (pending.length >= maxFrames) { skipped++; return null; }
    const frame = {passes: [], depth: 0, active: null, invalid: false}; current = frame;
    return {
      begin(name) {
        if (disposed || current !== frame) return;
        frame.depth++;
        if (frame.depth !== 1) { frame.invalid = true; return; }
        if (frame.passes.length >= maxPasses) { frame.invalid = true; return; }
        const query = free.pop() || gl.createQuery(); if (!query) { frame.invalid = true; return; }
        frame.active = {name: String(name).slice(0, 80), query}; frame.passes.push(frame.active);
        gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
      },
      end() {
        if (disposed || current !== frame || frame.depth <= 0) return;
        frame.depth--;
        if (frame.depth === 0 && frame.active) { gl.endQuery(extension.TIME_ELAPSED_EXT); frame.active = null; }
      }
    };
  }
  return {beginFrame, endFrame, poll,
    stats({fresh = false} = {}) {
      poll(); const options = {minimumIntervalMs: fresh ? 0 : 250};
      const ownedQueries = free.length + pending.reduce((sum, frame) => sum + frame.passes.length, 0) + (current?.passes.length || 0);
      return {available: !disposed && !gl.isContextLost(), reason, samples, latest, cadence, rejected, skipped, pending: pending.length, maxPending: maxFrames, maxPasses, ownedQueries, disjoint, units: 'ms', measurement: 'elapsed-query pass sums',
        scene: scene.snapshot(options), environmentAndPresentation: remainder.snapshot(options), submittedGpuSpan: null, gpuPassSum: total.snapshot(options), passes: Object.fromEntries([...histories].map(([name, history]) => [name, history.snapshot(options)])),
        interpretation: 'Sum of separately measured GPU operations; excludes gaps, browser composition and physical display presentation'};
    },
    dispose() {
      if (disposed) return; endFrame(); disposed = true;
      for (const frame of pending) releaseFrame(frame, true); pending.length = 0;
      for (const query of free) gl.deleteQuery(query); free.length = 0; latest = null;
    }
  };
}
