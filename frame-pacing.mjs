/** Application render submission policy, not control of the display compositor. */
export const FRAME_LIMITS = Object.freeze([0, 30, 60, 90, 120, 144, 165, 240, 360]);
export function createRenderPacer() {
  let previousLimit = null, deadline = null;
  return {
    reset() { previousLimit = null; deadline = null; },
    shouldRender(now, limit = 0) {
      if (!Number.isFinite(now)) return false;
      if (!FRAME_LIMITS.includes(limit)) limit = 0;
      if (limit !== previousLimit) { previousLimit = limit; deadline = null; }
      if (limit === 0) return true;
      const interval = 1000 / limit;
      // A small tolerance avoids losing an entire refresh to timestamp rounding.
      // Advance from the old deadline to avoid quantising e.g. 60 FPS to 48 on
      // a 144 Hz display. Never issue catch-up render bursts.
      const tolerance = Math.min(.25, interval / 10);
      if (deadline === null) { deadline = now + interval; return true; }
      if (now + tolerance < deadline) return false;
      deadline += interval * (Math.floor((now + tolerance - deadline) / interval) + 1);
      return true;
    }
  };
}

/** Timer experiments run only while playing in the foreground. No busy wait. */
export function frameSource(mode, playing, hidden) {
  return mode === 'timer' && playing && !hidden ? 'timer' : 'refresh';
}

export function createFrameMeter(start = 0) {
  let since = start, callbacks = 0, submissions = 0, ticks = 0;
  let result = {callbackHz: 0, submissionHz: 0, tickHz: 0};
  return {
    observe(now, submitted, steps) {
      callbacks++; submissions += Number(Boolean(submitted)); ticks += steps;
      const span = now - since;
      if (span >= 1000) {
        result = {callbackHz: callbacks * 1000 / span, submissionHz: submissions * 1000 / span, tickHz: ticks * 1000 / span};
        since = now; callbacks = submissions = ticks = 0;
      }
      return {...result};
    }
  };
}
