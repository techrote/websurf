/** Lightweight synthesized movement cues. Call unlock() only from a user gesture. */
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const cues = Object.freeze({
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
  let enabled = Boolean(options.enabled ?? options.audio ?? false), volume = clamp(options.volume ?? 0.28, 0, 1);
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
      enabled = Boolean(next.enabled ?? next.audio ?? enabled); volume = clamp(next.volume ?? volume, 0, 1);
      if (context) target(master.gain, enabled ? volume * 0.3 : 0);
      if (!enabled && context) { target(windGain.gain, 0); target(contactGain.gain, 0); }
    },
    update(state = {}, playing = true) {
      active = Boolean(state.active ?? playing);
      if (!context || !enabled || context.state !== 'running') return;
      const speed = Number.isFinite(state.speed) ? state.speed : Math.hypot(state.velocity?.[0] || 0, state.velocity?.[2] || 0);
      const strength = clamp(speed / 2200, 0, 1);
      target(windGain.gain, active ? 0.34 * strength * strength : 0, 0.12);
      target(windFilter.frequency, 220 + strength * 1800, 0.12);
      const surface = active && ['SURF', 'GROUND'].includes(state.contact);
      target(contactGain.gain, surface ? 0.06 + 0.10 * strength : 0, 0.04);
      target(contactFilter.frequency, 500 + strength * 900, 0.08);
    },
    event(type) {
      if (!context || !enabled || context.state !== 'running' || !cues[type]) return;
      const now = context.currentTime;
      if (now - (lastCue.get(type) ?? -100) < 0.12) return;
      lastCue.set(type, now);
      for (const [frequency, delay, duration] of cues[type]) {
        if (voices >= 12) break;
        const oscillator = context.createOscillator(), gain = context.createGain(), start = now + delay;
        oscillator.type = type === 'boost' || type === 'teleport' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        if (type === 'boost') oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.6, start + duration);
        gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(0.22, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        oscillator.connect(gain); gain.connect(master); voices++;
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices--; };
        oscillator.start(start); oscillator.stop(start + duration + 0.02);
      }
    },
    pause() { active = false; if (context) { target(windGain.gain, 0, 0.025); target(contactGain.gain, 0, 0.025); } },
    async destroy() { destroyed = true; if (context) { noise?.stop(); await context.close(); } },
    get status() { return { enabled, unlocked: context?.state === 'running', active, volume, warning }; },
  };
  return api;
}
