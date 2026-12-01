/** Lightweight synthesized movement cues. Call unlock() only from a user gesture. */
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const level = (value, fallback = 1) => Number.isFinite(value) ? clamp(value, 0, 1) : fallback;

export function movementAudioTargets(state = {}, {active = true, windVolume = 1, contactVolume = 1} = {}) {
  const measured = Number.isFinite(state.speed) ? state.speed : Math.hypot(state.velocity?.[0] || 0, state.velocity?.[2] || 0);
  const strength = Number.isFinite(measured) ? clamp(measured / 2200, 0, 1) : 0;
  const touching = active && ['SURF', 'GROUND'].includes(state.contact), ice = state.surface === 'ice', grip = state.surface === 'grip';
  return {windGain: active ? .34 * strength * strength * level(windVolume) : 0, windHz: 220 + strength * 1800,
    contactGain: touching ? (.06 + .10 * strength) * level(contactVolume) * (ice ? .45 : state.contact === 'GROUND' ? .8 : 1) : 0,
    contactHz: (ice ? 1100 : grip ? 340 : state.contact === 'GROUND' ? 260 : 650) + strength * (ice ? 1000 : 800)};
}
const cues = Object.freeze({
  land: [[135, 0, .04], [80, .025, .07]],
  checkpoint: [[660, 0, 0.10], [880, 0.08, 0.16]],
  split: [[520, 0, 0.09], [780, 0.06, 0.13]],
  teleport: [[220, 0, 0.08], [440, 0.055, 0.10], [880, 0.11, 0.14]],
  boost: [[180, 0, 0.08], [360, 0.04, 0.10]],
  bounce: [[240, 0, 0.09], [420, 0.04, 0.10]],
  fall: [[190, 0, 0.13], [125, 0.10, 0.18]],
  finish: [[523.25, 0, 0.18], [659.25, 0.12, 0.18], [783.99, 0.24, 0.28]],
  pb: [[659.25, 0, 0.14], [783.99, 0.10, 0.16], [1046.5, 0.21, 0.33]],
});
export function createAudioFeedback(options = {}) {
  let context = null, master, windGain, contactGain, windFilter, contactFilter, noise;
  let enabled = Boolean(options.enabled ?? options.audio ?? false), volume = level(options.volume, 0.28);
  let windVolume = level(options.windVolume), contactVolume = level(options.contactVolume), eventVolume = level(options.eventVolume), previousTick = null, previousContact = 'AIR';
  let active = false, voices = 0, destroyed = false, warning = '';
  const lastCue = new Map();
  const target = (param, value, seconds = 0.06) => { if (context) param.setTargetAtTime(value, context.currentTime, seconds); };
  function build() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) { warning = 'Web Audio is unavailable in this browser.'; return false; }
    context = new Context({ latencyHint: 'interactive' });
    master = context.createGain(); master.gain.value = 0;
    const limiter = context.createDynamicsCompressor(); limiter.threshold.value = -12; limiter.ratio.value = 6;
    master.connect(limiter); limiter.connect(context.destination);
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate), samples = buffer.getChannelData(0);
    let seed = 0x51f15e;
    for (let i = 0; i < samples.length; i++) { seed = Math.imul(seed, 1664525) + 1013904223 | 0; samples[i] = ((seed >>> 0) / 4294967296 * 2 - 1) * 0.5; }
    noise = context.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    windFilter = context.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 350;
    windGain = context.createGain(); windGain.gain.value = 0;
    contactFilter = context.createBiquadFilter(); contactFilter.type = 'bandpass'; contactFilter.frequency.value = 700; contactFilter.Q.value = 1;
    contactGain = context.createGain(); contactGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.connect(contactFilter); contactFilter.connect(contactGain); contactGain.connect(master);
    noise.start(); return true;
  }
  const api = {
    async unlock() {
      if (destroyed || !enabled) return false;
      try { if (!context && !build()) return false; if (context.state === 'suspended') await context.resume(); target(master.gain, volume * 0.3); return context.state === 'running'; }
      catch { warning = 'Audio could not start. Enable it again after clicking Play.'; return false; }
    },
    setOptions(next = {}) {
      enabled = Boolean(next.enabled ?? next.audio ?? enabled); volume = level(next.volume ?? volume, volume);
      windVolume = level(next.windVolume ?? windVolume, windVolume); contactVolume = level(next.contactVolume ?? contactVolume, contactVolume); eventVolume = level(next.eventVolume ?? eventVolume, eventVolume);
      if (context) target(master.gain, enabled ? volume * 0.3 : 0);
      if (!enabled && context) { target(windGain.gain, 0); target(contactGain.gain, 0); }
    },
    update(state = {}, playing = true) {
      active = Boolean(state.active ?? playing);
      if (!context || !enabled || context.state !== 'running') return;
      const targets = movementAudioTargets(state, {active, windVolume, contactVolume});
      target(windGain.gain, targets.windGain, .12); target(windFilter.frequency, targets.windHz, .12);
      target(contactGain.gain, targets.contactGain, .04); target(contactFilter.frequency, targets.contactHz, .08);
      if (active && Number.isInteger(state.tick)) {
        if (previousTick !== null && state.tick > previousTick && previousContact !== 'GROUND' && state.contact === 'GROUND') api.event('land');
        if (state.tick !== previousTick) { previousTick = state.tick; previousContact = state.contact; }
      } else { previousTick = null; previousContact = 'AIR'; }
    },
    event(type) {
      if (!context || !enabled || context.state !== 'running' || !cues[type] || eventVolume < 0.000001) return;
      const now = context.currentTime;
      if (now - (lastCue.get(type) ?? -100) < 0.12) return;
      lastCue.set(type, now);
      for (const [frequency, delay, duration] of cues[type]) {
        if (voices >= 12) break;
        const oscillator = context.createOscillator(), gain = context.createGain(), start = now + delay;
        oscillator.type = type === 'boost' || type === 'teleport' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        if (type === 'boost') oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.6, start + duration);
        gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(0.22 * eventVolume * (type === 'land' ? .25 : 1), start + 0.008);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.00000001, 0.001 * eventVolume * (type === 'land' ? .25 : 1)), start + duration);
        oscillator.connect(gain); gain.connect(master); voices++;
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices--; };
        oscillator.start(start); oscillator.stop(start + duration + 0.02);
      }
    },
    pause() { active = false; previousTick = null; previousContact = 'AIR'; if (context) { target(windGain.gain, 0, 0.025); target(contactGain.gain, 0, 0.025); } },
    async destroy() { if (destroyed) return; destroyed = true; if (context) { noise?.stop(); await context.close(); } },
    get status() { return { enabled, unlocked: context?.state === 'running', active, volume, windVolume, contactVolume, eventVolume, voices, warning }; },
  };
  return api;
}
