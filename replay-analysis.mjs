import {validateReplay, verifyReplayAsync} from './replay.mjs';
import {SpeedTrace,gateObservationSpeed} from './speed-analysis.mjs';

export const ANALYSIS_LIMITS = Object.freeze({samples: 30001, contacts: 4096, losses: 128});
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const speedOf = s => Math.hypot(s.velocity[0], s.velocity[2]);
const jumps = new Set(['teleport', 'fall', 'recover', 'respawn']);
const routeGateTypes = new Set(['split','checkpoint','finish']);
const mix = (a, b, f) => a.map((n, i) => n + (b[i] - n) * f);
const lower = (values, tick, key = p => p.tick) => {
  let lo = 0, hi = values.length - 1;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (key(values[mid]) <= tick) lo = mid; else hi = mid - 1; }
  return lo;
};

/** Renderable, bounded observations regenerated from a verified input replay.
 * Interpolation belongs to presentation only; never feed these states to physics. */
export class ReplayAnalysis {
  constructor(data) { Object.assign(this, data); }
  atTick(value) {
    const tick = clamp(finite(value), 0, this.ticks), points = this.samples;
    if (!points.length) return null;
    const index = lower(points, tick), a = points[index], b = points[Math.min(index + 1, points.length - 1)];
    const jumpIndex = this.discontinuities.length ? lower(this.discontinuities, a.tick, n => n) : -1;
    const nextJump = jumpIndex < 0 ? undefined : this.discontinuities[jumpIndex] > a.tick ? this.discontinuities[jumpIndex] : this.discontinuities[jumpIndex + 1];
    const discontinuity = b.jump || (nextJump !== undefined && nextJump <= b.tick);
    const f = discontinuity || a.tick === b.tick ? 0 : clamp((tick - a.tick) / (b.tick - a.tick), 0, 1);
    const dyaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    const contact = this.contacts.length ? this.contacts[lower(this.contacts, tick, p => p.from)] : null;
    return {tick: this.startTick + tick, replayTick: tick, hz: this.hz, time: (this.startTick + tick) / this.hz,
      position: mix(a.position, b.position, f), velocity: mix(a.velocity, b.velocity, f),
      yaw: a.yaw + dyaw * f, pitch: a.pitch + (b.pitch - a.pitch) * f,
      speed: a.speed + (b.speed - a.speed) * f, normal: [...a.normal],
      contact: contact && tick < contact.to ? contact.contact : a.contact,
      surface: contact && tick < contact.to ? contact.surface : a.surface,
      falls: a.falls, teleports: a.teleports, assisted: a.assisted, invalid: a.invalid,
      done: tick >= this.ticks && this.finished, sampledTick: a.tick,
      interpolated: f > 0 && f < 1, discontinuity: Boolean(discontinuity), events: []};
  }
  atTime(seconds) { return this.atTick(finite(seconds) * this.hz); }
  inputAtTick(value) {
    const tick = clamp(Math.ceil(finite(value)), 1, this.ticks);
    let lo = 0, hi = this.inputEnds.length - 1;
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (this.inputEnds[mid].end < tick) lo = mid + 1; else hi = mid; }
    const row = this.inputEnds[lo].input;
    return {...row};
  }
  eventAtOrBefore(tick) {
    if (!this.events.length || this.events[0].tick > tick) return null;
    return this.events[lower(this.events, tick)];
  }
  toCSV() {
    const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
    const rows = [['tick','seconds','x','y','z','vx','vy','vz','horizontal_speed','yaw_radians','pitch_radians','contact','surface','discontinuity']];
    for (const s of this.samples) rows.push([s.tick,s.tick/this.hz,...s.position,...s.velocity,s.speed,s.yaw,s.pitch,s.contact,s.surface,s.jump?1:0]);
    return rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
  }
  summary() {
    return {identity: {...this.identity}, ticks: this.ticks, duration: this.duration, finished: this.finished,
      maxSpeed: this.maxSpeed, peakTick: this.peakTick, meanSpeed: this.meanSpeed, distance: this.distance,
      falls: this.falls, teleports: this.teleports, assisted: this.assisted,
      contactSeconds: {...this.contactSeconds}, surfaceSeconds: {...this.surfaceSeconds},
      sampleCount: this.samples.length, sampleStrideTicks: this.sampleStride,
      contactTimelineTruncated: this.contactTimelineTruncated,
      route: [...this.route], gateRoute:[...this.gateRoute], observedStages:[...this.observedStages], splits: this.splits.map(s => ({...s})), losses: this.losses.map(s => ({...s})),
      competitiveEligibility: 'not-established-by-playback'};
  }
}

/** Verification and analysis run together, yielding to the UI between bounded
 * slices. Partial observations are discarded if any authoritative check fails. */
export async function inspectReplay(replay, simulationFactory, expectedIdentity, options = {}) {
  let r;
  try { r = structuredClone(validateReplay(replay, expectedIdentity)); }
  catch (error) { return {ok: false, verification: {ok: false, tick: 0, reason: error.message}, analysis: null}; }
  const limit = clamp(Math.floor(finite(options.maxSamples, ANALYSIS_LIMITS.samples)), 257, ANALYSIS_LIMITS.samples);
  const sampleStride = Math.max(1, Math.ceil((r.ticks + 1) / Math.max(2, limit - Math.min(4096, limit / 4))));
  let samples = [], contacts = [], losses = [], discontinuities = [], previous = null;
  let contactTimelineTruncated = false, maxSpeed = 0, speedSum = 0, distance = 0, inputEnd = 0;
  const contactSeconds = {}, surfaceSeconds = {}, splitSpeeds = new Map(), speedSampler = new SpeedTrace(r.identity.hz);
  const inputEnds = r.frames.map(f => ({end: inputEnd += f[0], input: {forward:f[1],strafe:f[2],jump:f[3]===1,yaw:f[4],pitch:f[5]}}));
  const append = (state, tick, jump = false) => {
    const point = {tick, position: [...state.position], velocity: [...state.velocity], yaw: state.yaw, pitch: state.pitch,
      normal: [...state.normal], contact: state.contact, surface: state.surface, speed: speedOf(state),
      falls: state.falls, teleports: state.teleports, assisted: state.assisted, invalid: state.invalid, jump};
    if (samples.at(-1)?.tick === tick) { point.jump ||= samples.at(-1).jump; samples[samples.length - 1] = point; }
    else samples.push(point);
    // Extreme repeated discontinuities remain bounded. The separate tick index
    // still prevents interpolation across every observed teleport/recovery.
    if (samples.length > limit) samples = samples.filter((_, i) => i === 0 || i % 2 === 1 || i === samples.length - 1);
  };
  const verification = await verifyReplayAsync(r, simulationFactory, expectedIdentity, {...options, onState(state, input, tick) {
    const speed = speedOf(state), jump = tick > 0 && state.events.some(event => jumps.has(event.type));
    maxSpeed = Math.max(maxSpeed, speed); speedSampler.add(tick, speed);
    if (tick > 0) {
      speedSum += speed;
      contactSeconds[state.contact] = (contactSeconds[state.contact] || 0) + 1 / r.identity.hz;
      surfaceSeconds[state.surface] = (surfaceSeconds[state.surface] || 0) + 1 / r.identity.hz;
      if (!jump && previous) distance += Math.hypot(...state.position.map((n,i) => n - previous.position[i]));
      const loss = previous ? speedOf(previous) - speed : 0;
      if (!jump && loss > Math.max(80, speedOf(previous) * .12) && losses.length < ANALYSIS_LIMITS.losses) losses.push({tick, from:speedOf(previous), to:speed, loss, contact:state.contact});
    }
    if (!contactTimelineTruncated) {
      const old = contacts.at(-1);
      if (!old || old.contact !== state.contact || old.surface !== state.surface) {
        if (old) old.to = tick;
        if (contacts.length < ANALYSIS_LIMITS.contacts) contacts.push({from:tick,to:tick+1,contact:state.contact,surface:state.surface});
        else contactTimelineTruncated = true;
      } else old.to = tick + 1;
    }
    for (const event of state.events) if (['split','checkpoint','finish'].includes(event.type)) splitSpeeds.set(tick + ':' + event.id, gateObservationSpeed(event,speed));
    if (jump) {
      discontinuities.push(tick);
      if (previous) append(previous, tick - 1);
      append(state, tick, true);
    } else if (tick === 0 || tick % sampleStride === 0 || tick === r.ticks) append(state, tick);
    previous = state;
  }});
  if (!verification.ok) return {ok:false,verification,analysis:null};
  const events = r.events.map(event => ({...event, label:String(options.labels?.[event.id] || event.id || event.type), time:event.tick/r.identity.hz}));
  const seen = new Set(); let priorSplit = 0;
  const splits = events.filter(e => ['split','checkpoint','finish'].includes(e.type)).flatMap(e => {
    if (seen.has(e.id)) return []; seen.add(e.id);
    const split = {...e,segment:(e.tick-priorSplit)/r.identity.hz,speed:splitSpeeds.get(e.tick+':'+e.id) ?? null}; priorSplit=e.tick; return [split];
  });
  const gateRoute=events.filter(event=>routeGateTypes.has(event.type)).map(event=>event.id),observedStages=[];
  for(const id of gateRoute){const match=/^stage:(\d+):/.exec(id);if(match&&observedStages.at(-1)!==Number(match[1]))observedStages.push(Number(match[1]));}
  const analysis = new ReplayAnalysis({identity: structuredClone(r.identity), hz:r.identity.hz, startTick:r.startTick,
    ticks:r.ticks,duration:r.ticks/r.identity.hz,finished:Boolean(r.final.done),samples,contacts,losses,discontinuities,
    sampleStride,contactTimelineTruncated,events,splits,inputEnds,
    route:events.filter(e=>e.type==='teleport').map(e=>e.id),gateRoute,observedStages,speedTrace:speedSampler.finish(),peakTick:speedSampler.peakTick,maxSpeed,meanSpeed:speedSum/r.ticks,distance,
    falls:r.final.falls,teleports:r.final.teleports,assisted:Boolean(r.final.assisted),contactSeconds,surfaceSeconds});
  return {ok:true,verification,analysis};
}

/** Comparisons use elapsed time and matching authored gates. Spatial-nearest
 * matching is intentionally avoided because branching routes can cross. */
export function compareAnalyses(primary, reference) {
  if (!primary || !reference || primary.identity.key !== reference.identity.key) throw Error('Comparison needs matching course, physics, tick rate and runtime settings');
  const sequenceRelation=(a,b)=>{
    for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return 'different';
    return a.length===b.length?'same':'prefix';
  };
  const gateRouteA=[...primary.gateRoute],gateRouteB=[...reference.gateRoute];
  const portalRelation=sequenceRelation(primary.route,reference.route),gateRelation=sequenceRelation(gateRouteA,gateRouteB);
  const routeRelation=[portalRelation,gateRelation].includes('different')?'different':[portalRelation,gateRelation].includes('prefix')?'prefix':'same';
  const referenceSplits = new Map(reference.splits.map((s,i)=>[s.id,{...s,previous:reference.splits[i-1]?.id||''}]));
  const splits = primary.splits.map((s,i) => { const other=referenceSplits.get(s.id), sameSegment=Boolean(other && other.previous===(primary.splits[i-1]?.id||'')); return {...s, referenceTick:other?.tick ?? null, sameSegment,
    delta:other ? (s.tick-other.tick)/primary.hz : null, segmentDelta:sameSegment ? s.segment-other.segment : null}; });
  return {sameRoute:routeRelation==='same',samePortalRoute:portalRelation==='same',sameGateRoute:gateRelation==='same',routeRelation,gateRouteA,gateRouteB,routeA:[...primary.route],routeB:[...reference.route],splits,
    finishDelta:primary.finished&&reference.finished ? primary.duration-reference.duration : null,
    maxSpeedDelta:primary.maxSpeed-reference.maxSpeed,
    atTime(seconds) {
      const a=primary.atTime(seconds),b=reference.atTime(seconds),tick=seconds*primary.hz;
      const passed=splits.filter(s=>s.tick<=tick&&s.delta!==null).at(-1);
      return {primary:a,reference:seconds<=reference.duration?b:null,splitDelta:passed?.delta??null,splitLabel:passed?.label||'',speedDelta:b?a.speed-b.speed:null};
    }};
}

/** Pure spectator transport. Wall time advances only this cursor; it never steps
 * a game simulation, changes a run or stores a personal best. */
export class ReplayTransport {
  constructor(analysis) { this.analysis=analysis;this.tick=0;this.playing=false;this.rate=1;this.loop=false; }
  setRate(value) { this.rate=clamp(finite(Number(value),1),.1,4);return this.rate; }
  play() { if(this.tick>=this.analysis.ticks)this.tick=0;this.playing=true;return this; }
  pause() { this.playing=false;return this; }
  seekTick(value) { this.tick=clamp(finite(Number(value)),0,this.analysis.ticks);return this.state(); }
  seekTime(value) { return this.seekTick(finite(Number(value))*this.analysis.hz); }
  step(direction=1) { this.pause();return this.seekTick(Math.round(this.tick)+(direction<0?-1:1)); }
  advance(seconds) {
    if(this.playing){this.tick+=clamp(finite(seconds),0,.25)*this.analysis.hz*this.rate;
      if(this.tick>=this.analysis.ticks){if(this.loop)this.tick%=this.analysis.ticks;else{this.tick=this.analysis.ticks;this.pause();}}}
    return this.state();
  }
  state() { return this.analysis.atTick(this.tick); }
}
