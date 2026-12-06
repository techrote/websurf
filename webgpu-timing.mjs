import { createFrameHistory } from './renderer-policy.mjs';

/** Sampled asynchronous timestamps. Query readback is bounded to three slots;
 * no image readbacks or waits occur in the presentation loop. Display is unmeasured. */
export function createWebGPUTimer(device, { cadence = 15, maxPasses = 24 } = {}) {
  const available = device.features.has('timestamp-query');
  const scene = createFrameHistory(240), remainder = createFrameHistory(240), span = createFrameHistory(240), pending = new Set(), passHistories = new Map();
  let disposed = false, samples = 0, rejected = 0, skipped = 0, latest = null;
  if (!available) return { begin: () => null, writes: () => undefined, pass: () => undefined, resolve() {}, submitted() {}, dispose() {}, stats: () => ({ available: false, reason: 'timestamp-query unavailable', samples: 0, latest: null, scene: null, environmentAndPresentation: null, submittedGpuSpan: null, passes: null }) };
  const passLimit = Math.max(4, Math.min(64, Math.floor(maxPasses))), queryCount = passLimit * 2, bufferSize = Math.ceil(queryCount * 8 / 256) * 256;
  const query = device.createQuerySet({ label: 'WebSurf sampled GPU pass timestamps', type: 'timestamp', count: queryCount });
  const resolveBuffer = device.createBuffer({ label: 'WebSurf GPU timestamp resolve', size: bufferSize, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const slots = Array.from({ length: 3 }, (_, i) => ({ buffer: device.createBuffer({ label: 'WebSurf GPU timestamp readback ' + i, size: bufferSize, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false, passes: [], count: 0 }));
  function pass(slot, name) {
    if (!slot || slot.count + 2 > queryCount) return undefined;
    const begin = slot.count; slot.count += 2; slot.passes.push({name, begin, end: begin + 1});
    return {querySet: query, beginningOfPassWriteIndex: begin, endOfPassWriteIndex: begin + 1};
  }
  return {
    begin(frame) {
      if (disposed || frame % cadence !== 0) return null;
      const slot = slots.find(slot => !slot.busy); if (!slot) { skipped++; return null; }
      slot.busy = true; slot.passes = []; slot.count = 0; return slot;
    },
    writes(slot, section) { return pass(slot, section === 0 ? 'Foreground geometry' : 'GPU span endpoint'); }, pass,
    resolve(encoder, slot) { if (!slot?.count) return; encoder.resolveQuerySet(query, 0, slot.count, resolveBuffer, 0); encoder.copyBufferToBuffer(resolveBuffer, 0, slot.buffer, 0, slot.count * 8); },
    submitted(slot) {
      if (!slot || disposed) return;
      const read = slot.buffer.mapAsync(GPUMapMode.READ).then(() => {
        if (disposed) return;
        const ticks = new BigUint64Array(slot.buffer.getMappedRange()); const last = slot.count - 1;
        if (ticks[0] > 0n && ticks[1] >= ticks[0] && ticks[last] >= ticks[1]) {
          scene.record(Number(ticks[1] - ticks[0]) / 1e6); remainder.record(Number(ticks[last] - ticks[1]) / 1e6); span.record(Number(ticks[last] - ticks[0]) / 1e6); samples++;
          const latestPasses = {};
          for (const item of slot.passes) {
            if (item.name === 'GPU span endpoint' || ticks[item.end] < ticks[item.begin]) continue;
            if (!passHistories.has(item.name)) passHistories.set(item.name, createFrameHistory(240));
            const ms = Number(ticks[item.end] - ticks[item.begin]) / 1e6; passHistories.get(item.name).record(ms); latestPasses[item.name] = (latestPasses[item.name] || 0) + ms;
          }
          latest = Object.freeze({sample: samples, sceneMs: Number(ticks[1] - ticks[0]) / 1e6, environmentAndPresentationMs: Number(ticks[last] - ticks[1]) / 1e6, submittedGpuSpanMs: Number(ticks[last] - ticks[0]) / 1e6, passes: Object.freeze(latestPasses)});
        } else rejected++;
      }).catch(() => { rejected++; }).finally(() => { if (slot.buffer.mapState === 'mapped') slot.buffer.unmap(); slot.busy = false; pending.delete(read); });
      pending.add(read);
    },
    stats({fresh = false} = {}) { const options = {minimumIntervalMs: fresh ? 0 : 250}; return { statisticsRefreshMs: 250, available: true, cadence, samples, latest, rejected, skipped, pending: pending.size, maxPasses: passLimit, units: 'ms', scene: scene.snapshot(options), environmentAndPresentation: remainder.snapshot(options), submittedGpuSpan: span.snapshot(options), passes: Object.fromEntries([...passHistories].map(([name, history]) => [name, history.snapshot(options)])), interpretation: 'GPU timestamps; excludes browser composition and physical display presentation' }; },
    dispose() { if (disposed) return; disposed = true; query.destroy(); resolveBuffer.destroy(); for (const slot of slots) slot.buffer.destroy(); }
  };
}
