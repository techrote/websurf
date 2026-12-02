/** Fixed-tick presentation history. This never changes authoritative simulation. */
const discontinuities = new Set(['teleport', 'recover', 'respawn', 'fall']);
const snapshot = state => ({position: [...state.position], velocity: [...state.velocity],
  time: state.time, tick: state.tick, hz: state.hz, yaw: state.yaw, pitch: state.pitch,
  teleports: state.teleports || 0, falls: state.falls || 0, done: Boolean(state.done),
  contact: state.contact, surface: state.surface, normal: state.normal ? [...state.normal] : [0, 0, 0]});
const lerp = (a, b, t) => a + (b - a) * t;

export function createPresentationBuffer(initial) {
  let previous = null, current = null;
  const reset = state => { current = snapshot(state); previous = snapshot(state); };
  if (initial) reset(initial);
  return {
    reset,
    advance(state) {
      if (!current || state.tick !== current.tick + 1 || (state.teleports || 0) !== current.teleports ||
          (state.falls || 0) !== current.falls || state.done || (state.events || []).some(event => discontinuities.has(event.type))) {
        reset(state); return;
      }
      previous = current; current = snapshot(state);
    },
    sample(alpha = 1, interpolate = true) {
      if (!current) throw new Error('Presentation buffer needs an initial state');
      const t = interpolate && Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
      return {...current, position: current.position.map((v, i) => lerp(previous.position[i], v, t)),
        velocity: current.velocity.map((v, i) => lerp(previous.velocity[i], v, t)),
        normal: [...current.normal], time: lerp(previous.time, current.time, t),
        fractionalTick: lerp(previous.tick, current.tick, t)};
    }
  };
}
