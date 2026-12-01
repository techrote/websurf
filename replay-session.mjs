import {validateReplay, hashData, REPLAY_LIMITS} from './replay.mjs';
import {validateDocument} from './map-schema.mjs';

export const THEATRE_SESSION_KEY = 'websurf-theatre-transfer-v1';
export const THEATRE_BUNDLE_FORMAT = 'websurf-replay-bundle';
export const THEATRE_BUNDLE_LIMIT = REPLAY_LIMITS.bytes + 800_000;
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';

/** Context describes where a recording came from. It never grants PB eligibility:
 * pauses between ticks cannot be inferred from an input replay. */
function portableContext(value = {}) {
  return { label: text(value.label, 160), status: text(value.status, 30),
    reason: text(value.reason, 400), source: text(value.source, 60),
    competitiveEligibility: 'not-established-by-playback' };
}

export function makeReplayBundle({replay, course, context, result} = {}) {
  const r = validateReplay(replay);
  if (course) {
    validateDocument(course);
    if (hashData(course) !== r.identity.courseHash) throw Error('Course document does not match the recording');
    if (JSON.stringify(course).length > 750_000) throw Error('Course document exceeds the portable size limit');
  }
  const bundle = {format: THEATRE_BUNDLE_FORMAT, version: 1, replay: structuredClone(r),
    course: course ? structuredClone(course) : null,
    context: portableContext({...result, ...context})};
  if (JSON.stringify(bundle).length > THEATRE_BUNDLE_LIMIT) throw Error('Replay bundle is too large');
  return bundle;
}

/** Raw version-one replays remain importable; a bundle also carries its exact
 * original course so a Workshop recording can be inspected on another device. */
export function parseReplayBundle(value) {
  if (typeof value === 'string') {
    if (value.length > THEATRE_BUNDLE_LIMIT) throw Error('Replay bundle is too large');
    value = JSON.parse(value);
  }
  if (value?.format === THEATRE_BUNDLE_FORMAT) {
    if (value.version !== 1) throw Error('Unsupported replay bundle version');
    return makeReplayBundle(value);
  }
  return makeReplayBundle({replay: value});
}

/** Root integration: call before navigating to href in the same tab. This writes
 * only an ephemeral handoff, never the PB store or the Workshop draft. */
export function stageTheatreReplay(data, storage = session()) {
  try {
    const bundle = makeReplayBundle(data);
    if (!storage) throw Error('Session storage is unavailable; export the replay and import it in the theatre.');
    storage.setItem(THEATRE_SESSION_KEY, JSON.stringify(bundle));
    return {ok: true, href: 'replay-theatre.html?session=1', reason: ''};
  } catch (error) { return {ok: false, href: 'replay-theatre.html', reason: error.message}; }
}

export function readTheatreReplay(storage = session()) {
  try {
    const value = storage?.getItem(THEATRE_SESSION_KEY);
    if (!value) throw Error('No recording was transferred. Choose a local PB or import a replay.');
    return {ok: true, bundle: parseReplayBundle(value), reason: ''};
  } catch (error) { return {ok: false, bundle: null, reason: error.message}; }
}
