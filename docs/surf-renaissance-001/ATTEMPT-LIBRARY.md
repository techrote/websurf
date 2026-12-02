# Local attempt library contract

The attempt library keeps recent lines for replay and comparison. It is separate from competitive personal bests: its module never imports `RunStore`, writes the PB key or decides that an imported recording is a clean run. Captured status is context supplied by the game, while the theatre still verifies every input before playback.

## Integration API

```js
import {openAttemptLibrary, captureAttempt} from './attempt-library.mjs';

// Start storage while the game initializes; do not block play.
const attemptLibrary = openAttemptLibrary();

// Only at a pause, finish, reset boundary or explicit Inspect action.
// Copy before resetting or replacing the simulation/run objects.
const captured = captureAttempt({
  course: documentMap,
  replay: run.finished ? run.replay : run.recorder.finish(run.lastState),
  run: run.snapshot(),
  label: documentMap.name + ' / latest attempt',
});
const saved = await (await attemptLibrary).put(captured);
if (saved.warning) notice(saved.warning);
// saved: {ok, id, durable, recordingStored, warning}

const library = await attemptLibrary;
const summaries = await library.list(); // newest first, no replay payloads
const entry = await library.get(summaries[0].id); // detached capture + bundle
await library.remove(entry.id);
await library.clear();
library.close();
// A restored page can reopen explicitly; list/get/put also reopen a closed
// native connection automatically. Memory fallback remains in this page.
await library.reopen();
```

`captureAttempt()` is synchronous and returns a detached, validated snapshot. It accepts an input replay ending before the finish: a valid prefix can explain a failed transfer. Empty or structurally unrepresentable recordings are rejected with an error that the caller can report without stopping play. A structurally valid recording marked incomplete by its recorder can be retained for export, but its summary disables verified playback. `put()` persists asynchronously and never samples the running simulation.

Inspect navigation should await the write where practical. A write started immediately before leaving a page can be aborted by the browser. If the result is memory-only or has no retained recording, the existing session replay handoff still carries the exact bundle into the theatre; an attempt-ID URL cannot access another page's in-memory fallback. Finish/reset captures can continue asynchronously because their snapshot has already detached from the live simulation.

## Bounds and status

The implementation retains twelve recent summaries and at most eight million UTF-8 bytes of portable replay/course payloads. Old recording payloads are discarded before their summaries. A content-derived attempt ID deduplicates repeated finish/reset/inspect capture of the same recording. If an earlier observation of that same input recording was assisted or invalid, deduplication preserves the more restrictive label. Course, physics, rate and runtime identity remain attached to every entry.

Statuses are **finished**, **assisted**, **invalid** and **incomplete**. A finished label is a source observation, not an import-to-PB path. Assisted and invalid observations take precedence over a reached finish gate. Failure or cancellation to verify a recording in the theatre cannot produce a PB.

## Storage behavior

The library uses its own bounded IndexedDB database to avoid consuming the localStorage space used by PB ghosts, Workshop drafts and preferences. Missing, blocked, failed or full storage leaves the library available in memory for the current page session with an explicit warning. It never clears another application store to make room. Mutations use a read/write transaction so a failed write cannot leave half an attempt saved; separate tabs read the latest stored entries before applying changes.

Malformed entries are handled individually while valid neighbors remain available. A damaged recording payload can lose its playback data while retaining its valid summary. A quota rejection retries a small transaction containing summaries only; failure of that retry leaves a bounded memory copy. Storage warnings are returned with each write and never replace or clear a PB. Export uses the ordinary portable replay/course format. Captures and inspection remain local; there is no network upload or account.

`close()` suspends a native connection and retains its in-page cache. `reopen()` or the next library operation opens a fresh connection. The theatre can therefore survive a restored back/forward-cache page without using a closed IndexedDB handle. An unavailable-storage fallback remains in memory for that page and continues to report its limited durability.

## Theatre workflow

The theatre's Local recordings picker groups recent attempts and personal bests. Attempt entries show their source status, elapsed time and local capture date. An unfinished but complete input prefix is available for verified playback; an exhausted or structurally incomplete recording can still be exported. Entries whose recording has been pruned remain visible as summaries. Removing an attempt does not remove a PB or discard an already loaded, detached playback.

`replay-theatre.html?attempt=<id>` loads a retained durable recording without sessionStorage. The game awaits the Inspect write before using this fallback. The normal session handoff remains useful when the attempt store is memory-only. A personal-best link can recover its original course from a recent attempt of exactly the same identity, so an edited Workshop draft does not silently replace the geometry used to verify an older PB.

Use local PB opens a comparison only when the course, physics, tick rate and runtime/settings identity match. Both recordings pass the ordinary strict verifier. A source-assisted label remains visible after successful verification because pauses or other assistance can exist outside the movement input stream. Selection, playback, import, comparison, export and attempt removal never promote a recording to the PB store.

## Qualification

Seven pure tests cover snapshot detachment, status precedence, conservative deduplication, identity integrity, malformed captures, chronological pruning, payload budgeting, queued operations and absent/unresponsive storage. The real IndexedDB browser gate passes in [Chromium141](../evidence/attempt-library/qualification.json) and [Firefox142](../evidence/attempt-library-firefox/qualification.json), both with WebGL disabled. It covers persistence after reload, concurrent connections, connection reopening, atomic rollback, corrupt payload salvage, invalid neighbors, quota fallback, pruning/removal/clear and byte-identical PB localStorage.

Failure-path browser tests deliberately inject `DataCloneError` and `QuotaExceededError` at the native object-store write boundary; they do not claim to exhaust a physical device's quota. The operations still run through real browser transactions, including rollback and the retry that saves summaries.

The [theatre attempt gate](../evidence/replay-attempts/qualification.json) exercises the grouped picker, unfinished and source-assisted playback, compatible local PB comparison, durable attempt links, original-course recovery, export, removal and return through browser history. It also retains the theatre's camera, contact-inspection, tamper rejection and 390 px overflow checks. The desktop attempt screenshot was visually inspected. Returning through history is tested; that observation does not assert that the browser used its back/forward cache. PB localStorage remains byte-identical throughout. These are functional cloud checks, not owner acceptance or proof that a captured run was clean.
