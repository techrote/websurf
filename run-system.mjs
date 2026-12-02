import { hashData, ReplayRecorder, verifyReplay, verifyReplayAsync, validateReplay, captureState, validateRunIdentity } from './replay.mjs';
import { SpeedTrace, gateObservationSpeed } from './speed-analysis.mjs';
import { withTriggerCollation } from './runtime-identity.mjs';
import { validateMovementProfile,isClassicMovement } from './movement-profile.mjs';

export const RUN_STORAGE_KEY = 'websurf-runs-v2';
export const RUN_STORE_LIMITS = Object.freeze({ entries: 64, bytes: 4_000_000, replayBytes: 2_000_000 });
export const RUN_STATES = Object.freeze(['ready', 'running', 'verifying', 'finished', 'invalid', 'assisted', 'reset']);

/** Supply all simulation-affecting settings; presentation settings must not enter this identity. */
export function makeRunIdentity({ course, courseId, physicsVersion, hz, settings = {} }) {
  if (!course || typeof physicsVersion !== 'string' || !physicsVersion || physicsVersion.length > 128 || ![66, 100].includes(hz)) throw new Error('A course, physics version and supported tick rate are required');
  const descriptor = { version: 2, courseId: String(courseId || course.id || course.name || 'custom').slice(0, 100),
    courseHash: hashData(course), physicsVersion, hz, settingsHash: hashData(withTriggerCollation(settings)) };
  if(settings.movementProfile!==undefined) {
    const profile=validateMovementProfile(settings.movementProfile);
    if(isClassicMovement(profile)||settings.gravity!==profile.gravity)throw Error('Non-canonical movement profile settings');
    descriptor.movementProfile=profile;
  }
  return Object.freeze({ ...descriptor, key: 'surf2-' + hashData(descriptor) });
}

function defaultStorage() { try { return globalThis.localStorage || null; } catch { return null; } }
const clone = value => value == null ? value : structuredClone(value);
const sameIdentity = (a, b) => a?.key === (typeof b === 'string' ? b : b?.key);

function validRecord(record) {
  try { validateRunIdentity(record?.identity); } catch { return false; }
  if (!record || !record.identity || !/^surf2-[a-f0-9]{16}$/.test(record.identity.key) || ![66, 100].includes(record.identity.hz)) return false;
  if (!Number.isInteger(record.ticks) || record.ticks < 1 || record.ticks > record.identity.hz * 900 || record.verified !== true || record.clean !== true || !Number.isFinite(record.maxSpeed) || record.maxSpeed < 0) return false;
  if (!Array.isArray(record.splits) || record.splits.length > 512 || record.splits.some(s => !s || typeof s.id !== 'string' || s.id.length > 100 || !Number.isInteger(s.tick) || s.tick < 0 || s.tick > record.ticks || !Number.isFinite(s.speed) || s.speed < 0 || (s.label !== undefined && (typeof s.label !== 'string' || s.label.length > 100)))) return false;
  return Array.isArray(record.route) && record.route.length <= 512 && record.route.every(s => typeof s === 'string' && s.length <= 100);
}

/** Resilient bounded local PB store. Storage failure never stops a run. */
export class RunStore {
  constructor(storage = defaultStorage()) {
    this.storage = storage; this.records = new Map(); this.warning = ''; this.durable = Boolean(storage);
    try {
      const raw = storage?.getItem(RUN_STORAGE_KEY);
      if (!raw) { if (!storage) this.warning = 'Browser storage is unavailable; records last for this session only.'; return; }
      if (raw.length > RUN_STORE_LIMITS.bytes) throw new Error('Saved records exceed the size limit');
      const data = JSON.parse(raw);
      if (data.version !== 2 || !Array.isArray(data.records) || data.records.length > RUN_STORE_LIMITS.entries) throw new Error('Unsupported saved records');
      for (const record of data.records) {
        if (!validRecord(record)) throw new Error('A saved record is invalid');
        if (record.replay) {
          try { validateReplay(record.replay, record.identity); if (!record.replay.complete || !record.replay.final.done || record.replay.final.assisted || record.replay.final.invalid || record.replay.ticks !== record.ticks || record.replay.final.falls) throw new Error('Saved replay does not match its clean PB'); }
          catch { delete record.replay; this.warning = 'A damaged ghost was ignored; its PB summary was preserved.'; }
        }
        record.time = record.ticks / record.identity.hz;
        for (const split of record.splits) split.time = split.tick / record.identity.hz;
        this.records.set(record.identity.key, record);
      }
    } catch (error) { this.records.clear(); this.warning = 'Saved records could not be read: ' + error.message; this.durable = false; }
  }
  get(identity) { return clone(this.records.get(typeof identity === 'string' ? identity : identity.key) || null); }
  list() { return [...this.records.values()].map(clone); }
  getReplay(identity) { return clone(this.records.get(typeof identity === 'string' ? identity : identity.key)?.replay || null); }
  save(record, replay) {
    if (!validRecord(record)) return { ok: false, durable: false, reason: 'Only a verified clean finish can become a PB' };
    const current = this.records.get(record.identity.key);
    if (current && current.ticks <= record.ticks) return { ok: true, improved: false, durable: this.durable, record: clone(current) };
    const saved = clone(record);
    if (replay) {
      try { validateReplay(replay, record.identity); if (!replay.complete || !replay.final.done || replay.final.assisted || replay.final.invalid || replay.ticks !== record.ticks || replay.final.falls) throw new Error('PB record and replay do not describe the same clean finish'); if (JSON.stringify(replay).length <= RUN_STORE_LIMITS.replayBytes) saved.replay = clone(replay); }
      catch (error) { return { ok: false, durable: false, reason: error.message }; }
    }
    this.records.delete(record.identity.key); this.records.set(record.identity.key, saved);
    while (this.records.size > RUN_STORE_LIMITS.entries) this.records.delete(this.records.keys().next().value);
    const result = this.persist();
    return { ...result, improved: true, ghostStored: Boolean(this.records.get(record.identity.key)?.replay), record: this.get(record.identity) };
  }
  persist() {
    const serialise = () => JSON.stringify({ version: 2, records: [...this.records.values()] });
    let text = serialise();
    for (const record of this.records.values()) {
      if (text.length <= RUN_STORE_LIMITS.bytes) break;
      if (record.replay) { delete record.replay; text = serialise(); }
    }
    if (!this.storage) { this.durable = false; this.warning = 'Browser storage is unavailable; records last for this session only.'; return { ok: true, durable: false, reason: this.warning }; }
    try { this.storage.setItem(RUN_STORAGE_KEY, text); this.durable = true; this.warning = ''; return { ok: true, durable: true, reason: '' }; }
    catch {
      // Quota is shared with workshop drafts: preserve summaries before giving up.
      for (const record of this.records.values()) delete record.replay;
      try {
        this.storage.setItem(RUN_STORAGE_KEY, serialise()); this.durable = true;
        this.warning = 'Storage is full; PB summaries were saved without ghosts.';
        return { ok: true, durable: true, reason: this.warning };
      } catch {
        this.durable = false; this.warning = 'Browser storage is blocked or full; this PB is available for this session only.';
        return { ok: true, durable: false, reason: this.warning };
      }
    }
  }
  remove(identity) { this.records.delete(typeof identity === 'string' ? identity : identity.key); return this.persist(); }
  clear() { this.records.clear(); return this.persist(); }
  export() { return JSON.stringify({ version: 2, records: [...this.records.values()] }, null, 2); }
}

export const createRunStore = storage => new RunStore(storage);

export function formatTime(seconds, precision = 3) {
  if (!Number.isFinite(seconds)) return '—';
  const value = Number(Math.max(0, seconds).toFixed(precision)), minutes = Math.floor(value / 60), remainder = value - minutes * 60;
  return minutes ? minutes + ':' + remainder.toFixed(precision).padStart(precision ? precision + 3 : 2, '0') : remainder.toFixed(precision);
}
/** Label decimal seconds; a minute:second clock already carries its time units. */
export function formatDuration(seconds, precision = 3) {
  const value = formatTime(seconds, precision);
  return value === '—' || value.includes(':') ? value : value + ' s';
}
export function formatDelta(seconds) { return Number.isFinite(seconds) ? (seconds > 0 ? '+' : seconds < 0 ? '−' : '±') + Math.abs(seconds).toFixed(3) : '—'; }

export class RunTracker {
  constructor({ identity, storage, store, simulationFactory, ranked = true, verificationMode = 'sync', verificationOptions = {} } = {}) {
    if (!identity?.key) throw new Error('Run tracker requires a physics/course identity');
    if (!['sync', 'async'].includes(verificationMode)) throw new Error('Unsupported run verification mode');
    this.identity = identity; this.store = store || new RunStore(storage); this.simulationFactory = simulationFactory;
    this.verificationMode = verificationMode;
    this.verificationOptions = Object.freeze({chunkTicks: verificationOptions.chunkTicks ?? 256, sliceMs: verificationOptions.sliceMs ?? 4,
      ...(typeof verificationOptions.schedule === 'function' ? {schedule: verificationOptions.schedule} : {})});
    this._verificationGeneration = 0; this._verificationTask = null; this._verificationDone = Promise.resolve(null);
    this.ranked = ranked; this.previousReplay = null; this.resets = 0; this.reset();
  }
  reset(initialState) {
    this._verificationGeneration++;
    if (this._verificationTask) { this._verificationTask.controller.abort(); this._verificationTask.resolve(null); this._verificationTask = null; }
    this._verificationDone = Promise.resolve(null); this.verifying = false; this.verificationProgress = null;
    if (this.recorder?.ticks) { this.previousReplay = this.recorder.finish(this.lastState); this.resets++; }
    this.status = 'ready'; this.finished = false; this.invalidReason = ''; this.assistReasons = [];
    this.ticks = 0; this.maxSpeed = initialState ? Math.hypot(initialState.velocity[0], initialState.velocity[2]) : 0; this.falls = 0; this.assists = 0; this.route = []; this.splits = [];
    this.splitIds = new Set(); this.routeIds = new Set(); this.speedSampler = new SpeedTrace(this.identity.hz); this.speedSampler.add(0, this.maxSpeed); this.speedTrace = this.speedSampler.points; this.losses = []; this.previousSpeed = null;
    this.best = this.store.get(this.identity); this.bestBeforeFinishTicks = this.best?.ticks; this.replay = null; this.verification = null; this.result = null; this.lastState = initialState ? captureState(initialState) : null;
    this.recorder = new ReplayRecorder(this.identity, { initialState });
    this.storageWarning = this.store.warning;
    return this;
  }
  start(initialState) {
    if (this.status !== 'ready') return;
    if (initialState) { this.lastState = captureState(initialState); this.recorder.start(initialState); }
    if (!this.recorder.initial) throw new Error('Start the run with the initial simulation state');
    this.maxSpeed = Math.max(this.maxSpeed, Math.hypot(this.recorder.initial.velocity[0], this.recorder.initial.velocity[2]));
    if (initialState) { this.speedSampler = new SpeedTrace(this.identity.hz); this.speedSampler.add(0, this.maxSpeed); this.speedTrace = this.speedSampler.points; }
    this.status = this.ranked ? 'running' : 'assisted';
    if (!this.ranked) this.assist('Experimental LAB / practice course');
  }
  assist(reason = 'Assist used') {
    if (this.finished) return;
    if (!this.assistReasons.includes(reason)) { this.assistReasons.push(reason); this.assists++; }
    if (this.status !== 'invalid') this.status = 'assisted';
  }
  invalidate(reason = 'Run invalid') { if (this.finished) return; this.invalidReason ||= reason; this.status = 'invalid'; }
  pause(reason = 'Paused during the run') { if (this.ticks > 0 && !this.finished) this.assist(reason); }
  step(input, state) { return this.update(input, state); }
  update(input, state) {
    if (this.finished) return this.snapshot();
    if (this.status === 'ready') this.start();
    if (!this.recorder.record(input, state)) this.invalidate(this.recorder.reason);
    try { this.lastState = captureState(state); } catch (error) { this.invalidate(error.message); return this.snapshot(); }
    this.ticks = this.recorder.ticks;
    this.falls = Math.max(this.falls, state.falls || 0);
    if (state.assisted || this.falls > 0) this.assist('Checkpoint recovery / fall');
    if (state.invalid) this.invalidate(typeof state.invalid === 'string' ? state.invalid : 'Simulation invalid');
    const speed = Math.hypot(...[state.velocity[0], state.velocity[2]]);
    this.maxSpeed = Math.max(this.maxSpeed, speed);
    const discontinuity=(state.events||[]).some(event=>['teleport','fall','recover','respawn'].includes(event.type));
    if (!discontinuity && this.previousSpeed !== null && this.previousSpeed - speed > Math.max(80, this.previousSpeed * 0.12)) {
      if (this.losses.length < 128) this.losses.push({ tick: this.ticks, from: this.previousSpeed, to: speed, contact: state.contact });
    }
    this.previousSpeed = speed;
    this.speedSampler.add(this.ticks, speed);
    for (const event of state.events || []) {
      const id = String(event.id ?? event.stage ?? event.type).slice(0, 100);
      if (event.type === 'invalid' || event.type === 'collision-budget') this.invalidate(event.reason || event.message || event.type);
      if (['recover', 'respawn'].includes(event.type)) this.assist('Checkpoint recovery / fall');
      if (event.type === 'teleport' && this.route.length < 512) this.route.push(id);
      if (['split', 'checkpoint'].includes(event.type) && !this.splitIds.has(id) && this.splits.length < 512) {
        this.splitIds.add(id);
        const previousTick = this.splits.at(-1)?.tick || 0;
        const reference = this.best?.splits.find(s => s.id === id);
        this.splits.push({ id, label: String(event.label || id).slice(0, 100), tick: this.ticks,
          time: this.ticks / this.identity.hz, segment: (this.ticks - previousTick) / this.identity.hz,
          speed: gateObservationSpeed(event,speed), delta: reference ? (this.ticks - reference.tick) / this.identity.hz : null });
      }
    }
    if (state.done) return this.finish();
    return this.snapshot();
  }
  finish() {
    if (this.finished) return this.snapshot();
    if (!this.lastState?.done) this.invalidate('A finish gate has not been reached');
    this.speedSampler.finish();
    this.replay = this.recorder.finish(this.lastState);
    const clean = this.status === 'running' && this.assists === 0 && this.falls === 0 && !this.invalidReason && this.ranked;
    // The authored finish closes input eligibility immediately. Focus changes
    // while the detached recording is checked cannot retroactively assist it.
    this.finished = true; this.previousReplay = this.replay;
    if (clean && this.verificationMode === 'async' && typeof this.simulationFactory === 'function') {
      this._beginVerification();
      return this.snapshot();
    }
    let verification = null;
    if (clean) {
      verification = typeof this.simulationFactory === 'function'
        ? verifyReplay(this.replay, this.simulationFactory, this.identity)
        : { ok: false, tick: 0, reason: 'Replay verifier is unavailable' };
    }
    this._completeFinish(clean, verification);
    this._verificationDone = Promise.resolve(this.result);
    return this.snapshot();
  }
  _beginVerification() {
    const generation = ++this._verificationGeneration;
    const controller = new AbortController(), factory = this.simulationFactory;
    const replay = clone(this.replay), identity = clone(this.identity);
    const schedule = this.verificationOptions.schedule || (() => new Promise(resolve => setTimeout(resolve, 0)));
    const task = {generation, controller, replay, resolve: null};
    this._verificationDone = new Promise(resolve => { task.resolve = resolve; });
    this._verificationTask = task; this.verifying = true; this.status = 'verifying';
    this.verificationProgress = {tick: 0, total: replay.ticks, fraction: 0};
    const current = () => this._verificationTask === task && this._verificationGeneration === generation && !controller.signal.aborted;
    void (async () => {
      let verification;
      try {
        // Give the finished UI and cancel control a turn before the first slice.
        await schedule();
        if (!current()) return;
        verification = await verifyReplayAsync(replay, factory, identity, {...this.verificationOptions,
          schedule, signal: controller.signal, onProgress: progress => { if (current()) this.verificationProgress = {...progress}; }});
      } catch (error) { verification = {ok: false, tick: 0, reason: error.message}; }
      if (!current()) return;
      this._verificationTask = null;
      // Store exactly the detached inputs checked above, even if a caller has
      // retained and changed the public export object while verification ran.
      this.replay = replay; this.previousReplay = replay;
      this._completeFinish(true, verification);
      task.resolve(this.result);
    })();
  }
  _completeFinish(clean, verification) {
    this.verification = verification; this.verifying = false;
    if (clean && !verification?.ok) {
      const prefix = verification?.cancelled ? 'Replay verification cancelled: ' : 'Replay verification failed: ';
      this.invalidReason ||= prefix + (verification?.reason || 'Verification did not complete');
      this.status = 'invalid';
    }
    const verifiedClean = clean && this.verification?.ok === true;
    const record = { identity: clone(this.identity), ticks: this.ticks, time: this.ticks / this.identity.hz,
      maxSpeed: this.maxSpeed, splits: clone(this.splits), route: [...this.route], clean: verifiedClean,
      verified: this.verification?.ok === true, achievedAt: new Date().toISOString() };
    let stored = { improved: false, durable: this.store.durable };
    if (verifiedClean) { stored = this.store.save(record, this.replay); this.best = this.store.get(this.identity); this.storageWarning = stored.reason || this.store.warning; }
    this.finished = true;
    if (verifiedClean) this.status = 'finished';
    this.result = { ...record, status: this.status, newBest: Boolean(stored.improved), durable: Boolean(stored.durable),
      ghostStored: Boolean(stored.ghostStored), verification: this.verification, reason: this.invalidReason || this.assistReasons.join(' · '),
      falls: this.falls, assists: this.assists, resets: this.resets, speedTrace: clone(this.speedTrace), peakTick: this.speedSampler.peakTick, speedTraceSampling: 'five-Hz buckets retain first/min/max/last ticks', losses: clone(this.losses),
      delta: this.bestBeforeFinishTicks === undefined ? null : (this.ticks - this.bestBeforeFinishTicks) / this.identity.hz };
    this.previousReplay = this.replay;
    return this.result;
  }
  /** Resolves to this run's result, or null when reset supersedes its check. */
  whenVerified() { return this._verificationDone; }
  /** Cancellation retains a complete input export but cannot create a PB. */
  cancelVerification(reason = 'Cancelled by the player') {
    const task = this._verificationTask;
    if (!task) return false;
    task.controller.abort(); this._verificationGeneration++; this._verificationTask = null;
    this.replay = task.replay; this.previousReplay = task.replay;
    this._completeFinish(true, {ok: false, cancelled: true, tick: this.verificationProgress?.tick || 0,
      reason: String(reason).slice(0, 300)});
    this._verificationDone = Promise.resolve(this.result); task.resolve(this.result);
    return true;
  }
  snapshot() {
    return { status: this.status, finished: this.finished, clean: this.status === 'running' || this.status === 'finished',
      ticks: this.ticks, time: this.ticks / this.identity.hz, maxSpeed: this.maxSpeed, falls: this.falls,
      assists: this.assists, resets: this.resets, splits: this.splits, lastSplit: this.splits.at(-1) || null,
      route: this.route, best: this.best, verifying: this.verifying, verificationProgress: this.verificationProgress ? {...this.verificationProgress} : null,
      verification: this.verification, result: this.result,
      invalidReason: this.invalidReason, assistReasons: this.assistReasons, storageWarning: this.storageWarning };
  }
  exportReplay() {
    const replay = this.finished ? this.replay : this.recorder.finish(this.lastState);
    validateReplay(replay, this.identity);
    return JSON.stringify(replay);
  }
  clearPB() { const result = this.store.remove(this.identity); this.best = null; this.storageWarning = result.reason || ''; return result; }
}
export const createRunTracker = options => new RunTracker(options);
