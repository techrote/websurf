/** Exact, bounded contact inspection of an existing input recording.
 * The caller creates an ordinary simulation with {trace:true}. No state is
 * injected, and no partial observation survives a failed integrity check. */
import {validateReplay, verifyReplayAsync} from './replay.mjs';

export const REPLAY_CONTACT_LIMITS = Object.freeze({radiusTicks: 32, rows: 65, contacts: 1024, segments: 2048, triggers: 1024});
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

export function contactComponents(contact) {
  if (!contact || !['normal', 'incoming', 'outgoing', 'bodyVelocity'].every(key => vector(contact[key]))) throw Error('Contact vectors must be finite.');
  const normalLength = Math.hypot(...contact.normal);
  if (Math.abs(normalLength - 1) > 1e-5) throw Error('Contact inspection needs a unit surface normal.');
  const relativeIn = contact.incoming.map((value, i) => value - contact.bodyVelocity[i]);
  const relativeOut = contact.outgoing.map((value, i) => value - contact.bodyVelocity[i]);
  const relativeNormalIn = dot(relativeIn, contact.normal), relativeNormalOut = dot(relativeOut, contact.normal);
  const relativeTangentIn = Math.sqrt(Math.max(0, dot(relativeIn, relativeIn) - relativeNormalIn ** 2));
  const relativeTangentOut = Math.sqrt(Math.max(0, dot(relativeOut, relativeOut) - relativeNormalOut ** 2));
  const horizontalIn = Math.hypot(contact.incoming[0], contact.incoming[2]), horizontalOut = Math.hypot(contact.outgoing[0], contact.outgoing[2]);
  return {relativeIn, relativeOut, relativeNormalIn, relativeNormalOut, relativeTangentIn, relativeTangentOut,
    horizontalIn, horizontalOut, totalIn: Math.hypot(...contact.incoming), totalOut: Math.hypot(...contact.outgoing),
    surfaceSpeed: Math.hypot(...contact.bodyVelocity), horizontalChange: horizontalOut - horizontalIn, tangentChange: relativeTangentOut - relativeTangentIn};
}

export async function inspectReplayContacts(replay, simulationFactory, expectedIdentity = replay?.identity, options = {}) {
  const reject = reason => ({ok: false, verification: {ok: false, tick: 0, reason}, inspection: null});
  let recording;
  try { recording = validateReplay(replay, expectedIdentity); } catch (error) { return reject(error.message); }
  const centerTick = options.tick ?? 0, radiusTicks = options.radiusTicks ?? 16;
  if (!Number.isInteger(centerTick) || centerTick < 0 || centerTick > recording.ticks) return reject('Inspection tick is outside this recording.');
  if (!Number.isInteger(radiusTicks) || radiusTicks < 0 || radiusTicks > REPLAY_CONTACT_LIMITS.radiusTicks) return reject('Contact window radius must be 0–32 ticks.');
  const fromTick = Math.max(0, centerTick - radiusTicks), toTick = Math.min(recording.ticks, centerTick + radiusTicks);
  const totals = {contacts: 0, segments: 0, triggers: 0, omitted: {contacts: 0, segments: 0, triggers: 0}}, rows = [];
  let simulation;
  const take = (trace, key, omitted) => {
    if (!Array.isArray(trace[key])) throw Error('The simulation did not provide a complete contact trace.');
    const available = Math.max(0, REPLAY_CONTACT_LIMITS[key] - totals[key]), retained = trace[key].slice(0, available);
    const extra = trace[key].length - retained.length + Math.max(0, Number(trace.omitted?.[key]) || 0);
    totals[key] += retained.length; totals.omitted[key] += extra; omitted[key] = extra;
    return structuredClone(retained);
  };
  const verification = await verifyReplayAsync(recording, () => {
    simulation = simulationFactory();
    if (!simulation?.state?.trace) throw Error('Create the inspection simulation with trace: true.');
    return simulation;
  }, expectedIdentity, {
    signal: options.signal, onProgress: options.onProgress, chunkTicks: options.chunkTicks, sliceMs: options.sliceMs, schedule: options.schedule,
    onState(state, input, replayTick) {
      if (replayTick < fromTick || replayTick > toTick) return;
      const trace = simulation.state.trace, omitted = {};
      const contacts = take(trace, 'contacts', omitted), segments = take(trace, 'segments', omitted), triggers = take(trace, 'triggers', omitted);
      for (const contact of contacts) contactComponents(contact);
      rows.push({replayTick, time: replayTick / recording.identity.hz, state: structuredClone(state), input: input && {...input},
        contacts, segments, triggers, discontinuities: structuredClone(trace.discontinuities || []), omitted});
    },
  });
  if (!verification.ok) return {ok: false, verification, inspection: null};
  return {ok: true, verification, inspection: {version: 1, identity: structuredClone(recording.identity), centerTick, fromTick, toTick,
    rows, totals, limits: {...REPLAY_CONTACT_LIMITS},
    note: 'Every recorded input was replayed and verified. Only this bounded tick window is retained. Contact velocities are captured inside the solver; final tick velocity also includes later forces and triggers. Playback does not establish clean-run eligibility.'}};
}

export function contactInspectionCSV(inspection) {
  if (inspection?.version !== 1 || !Array.isArray(inspection.rows) || inspection.rows.length > REPLAY_CONTACT_LIMITS.rows) throw Error('Invalid contact inspection.');
  const header = ['physics_version','hz','course_hash','replay_tick','impact_time','object_id','response','x','y','z','nx','ny','nz','incoming_x','incoming_y','incoming_z','outgoing_x','outgoing_y','outgoing_z','surface_x','surface_y','surface_z','relative_normal_in','relative_normal_out','relative_tangent_in','relative_tangent_out','contacts_omitted_at_tick'];
  const rows = [header];
  for (const row of inspection.rows) for (const contact of row.contacts) {
    const components = contactComponents(contact);
    rows.push([inspection.identity.physicsVersion, inspection.identity.hz, inspection.identity.courseHash, row.replayTick, contact.time, contact.id, contact.response,
      ...contact.position, ...contact.normal, ...contact.incoming, ...contact.outgoing, ...contact.bodyVelocity,
      components.relativeNormalIn, components.relativeNormalOut, components.relativeTangentIn, components.relativeTangentOut, row.omitted.contacts]);
  }
  const cell = value => { const text = String(value ?? ''); return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text; };
  return rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
