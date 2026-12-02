/** Compact fixed-tick input replays. Ghost samples are a visual aid, never physics. */
import { validateMovementProfile,isClassicMovement } from './movement-profile.mjs';
export const REPLAY_VERSION = 1;
export const REPLAY_LIMITS = Object.freeze({ seconds: 900, bytes: 3_000_000, checkpoints: 1801, samples: 30001, events: 2048 });

export function canonicalStringify(value) {
  const visit = (x, depth = 0) => {
    if (depth > 32) throw new Error('Data nesting is too deep');
    if (x === null || typeof x === 'boolean' || typeof x === 'string') return JSON.stringify(x);
    if (typeof x === 'number') {
      if (!Number.isFinite(x)) throw new Error('Numbers must be finite');
      return JSON.stringify(Object.is(x, -0) ? 0 : x);
    }
    if (Array.isArray(x)) return '[' + x.map(v => visit(v, depth + 1)).join(',') + ']';
    if (x && typeof x === 'object' && Object.getPrototypeOf(x) !== null && Object.getPrototypeOf(x) !== Object.prototype) throw new Error('Expected plain data');
    if (x && typeof x === 'object') return '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + visit(x[k], depth + 1)).join(',') + '}';
    throw new Error('Unsupported data value');
  };
  return visit(value);
}

/** Two independent 32-bit noncryptographic hashes: identity/integrity, not anti-cheat. */
export function hashData(value) {
  const text = typeof value === 'string' ? value : canonicalStringify(value);
  let a = 2166136261, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
export function validateRunIdentity(identity) {
  const i = identity;
  if (!i || i.version !== 2 || typeof i.courseId !== 'string' || i.courseId.length > 100 || typeof i.physicsVersion !== 'string' || !i.physicsVersion || i.physicsVersion.length > 128 || ![66, 100].includes(i.hz) || !/^[a-f0-9]{16}$/.test(i.courseHash) || !/^[a-f0-9]{16}$/.test(i.settingsHash)) throw new Error('Invalid run identity');
  const descriptor = { version: 2, courseId: i.courseId, courseHash: i.courseHash, physicsVersion: i.physicsVersion, hz: i.hz, settingsHash: i.settingsHash };
  if (i.movementProfile!==undefined) {
    const profile=validateMovementProfile(i.movementProfile);
    if(isClassicMovement(profile))throw Error('Classic movement must use its original identity');
    descriptor.movementProfile=profile;
  }
  if (i.key !== 'surf2-' + hashData(descriptor)) throw new Error('Run identity does not match its course/physics/settings descriptors');
  return i;
}
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export function normaliseInput(input = {}) {
  const number = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
  return { forward: clamp(number(input.forward), -1, 1), strafe: clamp(number(input.strafe), -1, 1),
    jump: Boolean(input.jump), yaw: number(input.yaw), pitch: clamp(number(input.pitch), -Math.PI / 2, Math.PI / 2) };
}
const packInput = input => { const i = normaliseInput(input); return [i.forward, i.strafe, i.jump ? 1 : 0, i.yaw, i.pitch]; };
const unpackInput = row => ({ forward: row[1], strafe: row[2], jump: row[3] === 1, yaw: row[4], pitch: row[5] });
const sameInput = (row, input) => input.every((value, i) => row[i + 1] === value);
const recordedTypes = new Set(['teleport', 'checkpoint', 'split', 'finish', 'fall', 'recover', 'respawn', 'bounce', 'boost']);
const portableEvent = (event, tick) => ({ tick, type: event.type, id: String(event.id ?? event.objectId ?? event.stage ?? '').slice(0, 100) });
const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function captureState(state) {
  if (!state || !Number.isInteger(state.tick) || state.tick < 0 || !vector(state.position) || !vector(state.velocity)) throw new Error('Invalid simulation state');
  if (['yaw', 'pitch'].some(k => state[k] !== undefined && !Number.isFinite(state[k])) || ['falls', 'teleports'].some(k => state[k] !== undefined && (!Number.isInteger(state[k]) || state[k] < 0))) throw new Error('Invalid simulation counters or view');
  return { tick: state.tick, position: [...state.position], velocity: [...state.velocity],
    yaw: Number.isFinite(state.yaw) ? state.yaw : 0, pitch: Number.isFinite(state.pitch) ? state.pitch : 0,
    contact: String(state.contact || 'AIR'), falls: state.falls || 0, teleports: state.teleports || 0,
    assisted: Boolean(state.assisted), done: Boolean(state.done), invalid: state.invalid || false };
}
export const stateFingerprint = state => hashData(captureState(state));

export class ReplayRecorder {
  constructor(identity, options = {}) {
    validateRunIdentity(identity);
    this.identity = structuredClone(identity);
    this.sampleEvery = Math.max(1, Math.floor(options.sampleEvery || identity.hz / 20));
    this.checkpointEvery = Math.max(1, Math.floor(options.checkpointEvery || identity.hz * 2));
    this.maxTicks = identity.hz * Math.min(REPLAY_LIMITS.seconds, options.maxSeconds || REPLAY_LIMITS.seconds);
    this.start(options.initialState);
  }
  start(initialState) {
    this.frames = []; this.checkpoints = []; this.samples = []; this.events = [];
    this.ticks = 0; this.startTick = initialState?.tick || 0; this.lastTeleport = initialState?.teleports || 0;
    this.complete = true; this.reason = ''; this.initial = initialState ? captureState(initialState) : null; this.final = null;
    if (initialState) this.sample(initialState, true);
    return this;
  }
  record(input, state) {
    if (!this.complete) return false;
    try {
      const snapshot = captureState(state);
      if (snapshot.tick !== this.startTick + this.ticks + 1) throw new Error('Simulation ticks are not consecutive');
      if (this.ticks >= this.maxTicks) throw new Error('Replay recording reached its duration limit');
      const packed = packInput(input), previous = this.frames.at(-1);
      if (previous && sameInput(previous, packed)) previous[0]++; else this.frames.push([1, ...packed]);
      this.ticks++; this.final = snapshot;
      const jumped = snapshot.teleports !== this.lastTeleport || (state.events || []).some(e => ['teleport', 'recover', 'respawn', 'fall'].includes(e.type));
      if (this.ticks % this.sampleEvery === 0 || snapshot.done || jumped) this.sample(state, jumped);
      if (this.ticks % this.checkpointEvery === 0 || snapshot.done) this.checkpoint(state);
      for (const event of state.events || []) {
        if (!recordedTypes.has(event.type)) continue;
        if (this.events.length >= REPLAY_LIMITS.events) throw new Error('Replay recording reached its event limit; later events are unavailable');
        this.events.push(portableEvent(event, this.ticks));
      }
      this.lastTeleport = snapshot.teleports; return true;
    } catch (error) { this.complete = false; this.reason = error.message; return false; }
  }
  checkpoint(state) {
    const point = { tick: this.ticks, hash: stateFingerprint(state) };
    if (this.checkpoints.at(-1)?.tick === this.ticks) this.checkpoints[this.checkpoints.length - 1] = point; else this.checkpoints.push(point);
  }
  sample(state, jump = false) {
    const point = [this.ticks, ...state.position, state.yaw || 0, state.pitch || 0, Math.hypot(state.velocity[0], state.velocity[2]), jump ? 1 : 0];
    if (this.samples.at(-1)?.[0] === this.ticks) { point[7] = Math.max(point[7], this.samples.at(-1)[7]); this.samples[this.samples.length - 1] = point; } else this.samples.push(point);
  }
  finish(state = this.final) {
    if (state) {
      const candidate=captureState(state);
      if(candidate.tick===this.startTick+this.ticks)this.final=candidate;
      else if(this.complete){this.complete=false;this.reason='Final state lies outside the recorded input prefix';}
    }
    // A live simulation may continue after a recorder limit. Finalize the last
    // retained state, so an explicitly incomplete export has a coherent prefix.
    if(this.final){this.sample(this.final,false);this.checkpoint(this.final);}
    const replay = { version: REPLAY_VERSION, identity: structuredClone(this.identity), ticks: this.ticks,
      startTick: this.startTick, initial: this.initial, final: this.final, complete: this.complete, reason: this.reason,
      frames: this.frames.map(row => [...row]), checkpoints: this.checkpoints.map(p => ({ ...p })),
      samples: this.samples.map(row => [...row]), events: this.events.map(e => ({ ...e })) };
    if (JSON.stringify(replay).length > REPLAY_LIMITS.bytes) { replay.complete = false; replay.reason = 'Replay exceeds the portable size limit'; }
    return replay;
  }
}

export function validateReplay(input, expectedIdentity) {
  if (typeof input === 'string') { if (input.length > REPLAY_LIMITS.bytes) throw new Error('Replay is too large'); input = JSON.parse(input); }
  const r = input;
  if (!r || r.version !== REPLAY_VERSION || !r.identity || typeof r.identity.key !== 'string' || r.identity.key.length > 180 || ![66, 100].includes(r.identity.hz)) throw new Error('Unsupported replay format');
  validateRunIdentity(r.identity);
  if (expectedIdentity && r.identity.key !== (typeof expectedIdentity === 'string' ? expectedIdentity : expectedIdentity.key)) throw new Error('Replay belongs to a different course, physics version, tick rate or settings');
  if (!Number.isInteger(r.ticks) || r.ticks < 1 || r.ticks > r.identity.hz * REPLAY_LIMITS.seconds || !Number.isInteger(r.startTick) || r.startTick < 0) throw new Error('Invalid replay duration');
  if (!Array.isArray(r.frames) || r.frames.length < 1 || r.frames.length > r.ticks) throw new Error('Invalid replay inputs');
  let ticks = 0;
  for (const f of r.frames) {
    if (!Array.isArray(f) || f.length !== 6 || !f.every(Number.isFinite) || !Number.isInteger(f[0]) || f[0] < 1 || Math.abs(f[1]) > 1 || Math.abs(f[2]) > 1 || ![0, 1].includes(f[3]) || Math.abs(f[4]) > 1e9 || Math.abs(f[5]) > Math.PI / 2) throw new Error('Invalid replay input frame');
    ticks += f[0]; if (ticks > r.ticks) throw new Error('Replay input count exceeds duration');
  }
  if (ticks !== r.ticks) throw new Error('Replay input count does not match duration');
  if (!r.initial || !r.final) throw new Error('Replay is missing its initial or final state');
  captureState(r.initial); captureState(r.final);
  if (r.initial.tick !== r.startTick || r.final.tick !== r.startTick + r.ticks) throw new Error('Replay state timeline does not match duration');
  if (!Array.isArray(r.checkpoints) || r.checkpoints.length < 1 || r.checkpoints.length > REPLAY_LIMITS.checkpoints) throw new Error('Invalid replay integrity checkpoints');
  let previous = 0;
  for (const c of r.checkpoints) {
    if (!c || !Number.isInteger(c.tick) || c.tick <= previous || c.tick > r.ticks || !/^[a-f0-9]{16}$/.test(c.hash)) throw new Error('Invalid replay integrity checkpoint');
    previous = c.tick;
  }
  if (r.checkpoints.at(-1).tick !== r.ticks) throw new Error('Replay lacks a final integrity checkpoint');
  if (!Array.isArray(r.samples) || r.samples.length > REPLAY_LIMITS.samples) throw new Error('Invalid ghost samples');
  previous = -1;
  for (const p of r.samples) {
    if (!Array.isArray(p) || p.length !== 8 || !p.every(Number.isFinite) || !Number.isInteger(p[0]) || p[0] <= previous || p[0] > r.ticks || p[6] < 0 || ![0, 1].includes(p[7]) || p.slice(1, 4).some(n => Math.abs(n) > 1e7)) throw new Error('Invalid ghost sample');
    previous = p[0];
  }
  if (!Array.isArray(r.events) || r.events.length > REPLAY_LIMITS.events || r.events.some(e => !e || !Number.isInteger(e.tick) || e.tick < 0 || e.tick > r.ticks || typeof e.type !== 'string' || e.type.length > 30 || typeof e.id !== 'string' || e.id.length > 100)) throw new Error('Invalid replay events');
  if (JSON.stringify(r).length > REPLAY_LIMITS.bytes) throw new Error('Replay is too large');
  return r;
}

/** A single verification engine serves game checks and yielding theatre analysis.
 * Observation copies cannot mutate the authoritative simulation. */
function* verificationSteps(replay, simulationFactory, expectedIdentity, onState) {
  try {
    const r = validateReplay(replay, expectedIdentity);
    if (!r.complete) return { ok: false, tick: 0, reason: r.reason || 'Replay recording is incomplete' };
    const sim = simulationFactory();
    if (stateFingerprint(sim.state) !== stateFingerprint(r.initial)) return { ok: false, tick: 0, reason: 'Initial simulation state differs' };
    const checkpoints = new Map(r.checkpoints.map(c => [c.tick, c.hash]));
    const samples = new Map(r.samples.map(sample => [sample[0], sample]));
    const events = [];
    const sampleMatches = (sample, state) => sample.slice(1, 4).every((value, i) => value === state.position[i]) && sample[4] === state.yaw && sample[5] === state.pitch && sample[6] === Math.hypot(state.velocity[0], state.velocity[2]);
    const observe = (input, tick) => {
      if (onState) onState({ ...captureState(sim.state), normal: [...(sim.state.normal || [0, 0, 0])],
        surface: String(sim.state.surface || 'surf'), events: (sim.state.events || []).map(e => ({ ...e })),
        hz: r.identity.hz, time: sim.state.tick / r.identity.hz }, input ? { ...input } : null, tick);
    };
    if (samples.has(0) && !sampleMatches(samples.get(0), sim.state)) return { ok: false, tick: 0, reason: 'Initial ghost sample differs' };
    observe(null, 0);
    let tick = 0;
    for (const frame of r.frames) {
      const input = unpackInput(frame);
      for (let i = 0; i < frame[0]; i++) {
        sim.step(input); tick++;
        for (const event of sim.state.events || []) if (recordedTypes.has(event.type)) {
          if(events.length>=REPLAY_LIMITS.events)return {ok:false,tick,reason:'Simulation event count exceeds the replay event limit'};
          events.push(portableEvent(event, tick));
        }
        if (samples.has(tick) && !sampleMatches(samples.get(tick), sim.state)) return { ok: false, tick, reason: 'Ghost sample differs from replayed simulation' };
        if (checkpoints.has(tick) && stateFingerprint(sim.state) !== checkpoints.get(tick)) return { ok: false, tick, reason: 'Simulation diverged at integrity checkpoint' };
        observe(input, tick);
        yield tick;
      }
    }
    if (hashData(events) !== hashData(r.events)) return { ok: false, tick, reason: 'Recorded event timeline differs from simulation' };
    if (stateFingerprint(sim.state) !== stateFingerprint(r.final)) return { ok: false, tick, reason: 'Final simulation state differs' };
    return { ok: true, ticks: tick, checkpoints: checkpoints.size, reason: 'Input replay matches every recorded integrity checkpoint' };
  } catch (error) { return { ok: false, tick: 0, reason: error.message }; }
}

/** Factory creates the original simulation with matching compiled scene/settings. */
export function verifyReplay(replay, simulationFactory, expectedIdentity = replay?.identity, options = {}) {
  const steps = verificationSteps(replay, simulationFactory, expectedIdentity, options.onState);
  let next;
  do { next = steps.next(); } while (!next.done);
  return next.value;
}

/** Exact verification in cancellable slices. Spectating never relaxes integrity. */
export async function verifyReplayAsync(replay, simulationFactory, expectedIdentity = replay?.identity, options = {}) {
  let r;
  try { r = structuredClone(validateReplay(replay, expectedIdentity)); }
  catch (error) { return { ok: false, tick: 0, reason: error.message }; }
  const steps = verificationSteps(r, simulationFactory, expectedIdentity, options.onState);
  const chunk = Math.max(1, Math.min(10000, Math.floor(options.chunkTicks || 400)));
  const milliseconds = Math.max(1, Math.min(40, Number(options.sliceMs) || 8));
  const schedule = options.schedule || (() => new Promise(resolve => setTimeout(resolve, 0)));
  const clock = () => globalThis.performance?.now?.() ?? Date.now();
  let tick = 0;
  try {
    options.onProgress?.({ tick: 0, total: r.ticks, fraction: 0 });
    while (true) {
      if (options.signal?.aborted) { steps.return(); return { ok: false, cancelled: true, tick, reason: 'Replay inspection cancelled' }; }
      const started = clock();
      for (let i = 0; i < chunk; i++) {
        const next = steps.next();
        if (next.done) { options.onProgress?.({ tick, total: r.ticks, fraction: tick / r.ticks }); return next.value; }
        tick = next.value;
        if (i % 16 === 15 && clock() - started >= milliseconds) break;
      }
      options.onProgress?.({ tick, total: r.ticks, fraction: tick / r.ticks });
      await schedule();
    }
  } catch (error) { steps.return(); return { ok: false, tick, reason: error.message }; }
}

/** Non-colliding interpolation of samples. Teleport intervals are never interpolated. */
export class GhostTrack {
  constructor(replay, expectedIdentity) {
    const r = validateReplay(replay, expectedIdentity);
    this.identity = r.identity; this.samples = r.samples; this.ticks = r.ticks;
    this.duration = r.ticks / r.identity.hz;
  }
  atTick(tick) {
    const points = this.samples;
    if (!points.length || tick < points[0][0] || tick > this.ticks) return null;
    let lo = 0, hi = points.length - 1;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (points[mid][0] <= tick) lo = mid; else hi = mid - 1; }
    const a = points[lo], b = points[Math.min(lo + 1, points.length - 1)];
    const f = b[7] || a[0] === b[0] ? 0 : clamp((tick - a[0]) / (b[0] - a[0]), 0, 1);
    const yawDelta = Math.atan2(Math.sin(b[4] - a[4]), Math.cos(b[4] - a[4]));
    return { position: a.slice(1, 4).map((v, i) => v + (b[i + 1] - v) * f), yaw: a[4] + yawDelta * f, pitch: a[5] + (b[5] - a[5]) * f, speed: a[6] + (b[6] - a[6]) * f, tick };
  }
  atTime(seconds) { return this.atTick(seconds * this.identity.hz); }
}
