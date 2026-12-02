# Runs, replays and movement feedback

## Run lifecycle

`run-system.mjs` tracks one attempt in simulation ticks. The first simulated tick starts the clock; an authored finish stops it. A reset creates a new attempt and returns the world to tick zero, including all kinematic motion phases. Time is `ticks / hz` and never uses a render timestamp.

| State | Meaning | Eligible for a local PB |
| --- | --- | --- |
| Ready | Course loaded; no simulated tick yet | No result yet |
| Running | Active clean attempt | After a verified finish |
| Verifying | Authored finish reached; detached input recording is being checked | No PB until verification succeeds |
| Finished | Clean finish with successful replay verification | Yes |
| Assisted | A fall, recovery, active-run pause, focus loss, or LAB/practice mode | No |
| Invalid | Simulation budget/error, discontinuous recording, or replay divergence | No |
| Reset | Transition into a new ready attempt | Previous attempt is retained only for ghost comparison |

A checkpoint saves a recovery location and records a split. Merely crossing it does not assist the run. Using recovery does. Pausing an active attempt marks it assisted: the static world and machinery stop together, but a clean run cannot gain unlimited planning time by pausing. Pausing while ready is harmless. Presentation options do not silently alter simulation parameters.

An assisted attempt can still reach the finish and receive its splits, route, maximum speed and speed trace. It never overwrites the clean PB. LAB courses are marked practice even if the recorded inputs replay exactly.

`RunTracker` supports `verificationMode: 'async'` for the browser and keeps synchronous verification as the default for existing tools and Node callers. Authored finish immediately closes the attempt (`finished: true`), freezes its eligibility and retains a complete export. A clean attempt then reports `status: 'verifying'`, `result: null` and a `{tick, total, fraction}` progress observation. Pointer release or focus loss after that finish cannot retroactively assist it. `whenVerified()` resolves to the final result; a reset superseding the attempt resolves that attempt's promise to `null`.

`cancelVerification(reason)` settles immediately with an explicitly cancelled, unverified result and preserves the recorded inputs. It never writes a PB or removes an existing one. Reset and replacement invalidate the old verification generation, including a success already queued for a later microtask. The verifier retains its own input copy and factory value. Integrations must also capture that factory's compiled world and simulation options for the specific course/rate, and cancel a pending tracker before replacing it. Cooperative verification defaults to 256 ticks or a four-millisecond target per slice, checked every 16 steps, with an initial yield for the finished UI. Input validation/copying and one simulation step remain indivisible work; these targets are not a claim about owner-device latency.

## Identity and local persistence

The browser uses the yielding tracker. Its finish panel appears as soon as the authored finish is reached, releases pointer lock and offers complete input export while checking continues. Cancel keeps an explicitly unverified finish without changing the PB. Courses dismisses the panel; a later verification result stays dismissed, and View result reopens it. Restart, a different course/rate, leaving the page or clearing the PB cancels the pending writer. A persisted page restoration refreshes the cancelled result instead of leaving a stale checking panel.

Ordinary ghost imports use the same strict cooperative verifier. A request claims its generation before reading the local file. Rejected, cancelled or superseded work preserves the previous compatible imported ghost. Choosing Off or another ghost cancels the pending import, so it cannot silently reverse that later choice. Imported inputs never create a PB or advance the live player simulation.

`makeRunIdentity()` hashes canonical course data, an explicit physics version, 66 or 100 Hz, and all simulation-affecting settings. Object key ordering does not change the hash. A change in geometry, launch speed, gravity, physics implementation identity or tick rate creates a new comparison class. The caller supplies the exact course document used by that run, preserving absent optional fields, and effective simulation options including launch/gravity/kill threshold. The game also includes `numericRuntime: navigator.userAgent` in the hashed identity settings as a conservative browser/runtime partition. The central factory adds the actual seven resolved `Intl.Collator` options as the reserved `triggerCollation` setting; callers cannot substitute another locale. Equal-time trigger ordering uses this default collation, and accepted ASCII IDs such as `a` and `A` can order differently under en-US and da-DK. Raw runtime descriptors are hashed rather than added as separate replay identity fields. A runtime or collation change deliberately starts a new PB comparison class, even when a particular course might produce the same numbers. These descriptors do not prove numerical equivalence and cannot replace exact replay verification. Sensitivity, FOV, HUD scale, audio and visual effects do not belong in that identity.

PBs created before the collation setting remain under their original keys. They remain stored and exportable but are not silently migrated into the new comparison class. The [same-UA browser qualification](../evidence/runtime-identity-browser/qualification.json) used sequential Chromium en-US and da-DK contexts: coincident portals actually chose different destinations at both tick rates, and the updated identities separated them. An ordinary-input clean game run and its ghost/Theatre playback verified in the originating locale. The other locale retained the PB bytes while excluding that record from comparison and rejecting ghost, Theatre and Race imports. A separate migration fixture reproduced the former identity algorithm around a fresh strictly verified simulation; its old-format PB exported unchanged but was not compared, and its import was rejected before replay simulation. This fixture is explicitly generated evidence, not a claimed historical owner record.

The local store keeps at most 64 identities and four million JSON characters. An individual persistent replay is capped at two million characters. When quota is tight, it discards older replay payloads before discarding PB summaries. If storage is blocked or still full, the PB remains in memory for the current tab and the API exposes a warning. Corrupt records and damaged ghosts fail clearly. Nothing is uploaded.

A PB is committed only after the run's input replay matches the fresh simulation. This protects engineering consistency; local JavaScript and local storage are not an anti-cheat system. Old prototype `websurf-best-*` times are deliberately not migrated into the new physics identity.

## Replay contract

`replay.mjs` records the actual fixed-tick input: forward, strafe, jump, full-precision yaw and pitch. Unchanged inputs use run-length encoding. Inputs are not quantised after the simulation has consumed them. A normal run retains approximately 20 position samples per second for its non-colliding ghost and an integrity checkpoint every two simulated seconds. Finish, teleport and recovery boundaries are retained explicitly.

A replay contains:

- its complete course/physics/settings identity;
- initial and final authoritative state;
- compact input rows and total tick count;
- periodic and final state fingerprints;
- bounded ghost samples;
- discrete split, checkpoint, teleport, boost, fall and finish events.

`verifyReplay(replay, simulationFactory, identity)` creates the original initial world, feeds each recorded input into the actual simulation, and checks initial state, all integrity checkpoints, every ghost sample, the recorded event timeline and the final state. Import validation rejects incompatible identities, invalid numbers, malformed input counts, bad event bounds and missing final checkpoints. Portable recordings are bounded to 15 minutes, three million JSON characters and 2,048 discrete events. Exactly 2,048 retained events, including a finish at that boundary, can still verify. The first additional event makes the recording explicitly incomplete; later event observations are unavailable and it cannot become a PB. Verification counts the simulation's events independently, so an imported completion flag cannot conceal an omitted tail.

If the live game continues after a recording limit, finalization retains the last recorded state, input count, ghost endpoint and integrity checkpoint together. It does not attach a later live state to an earlier input prefix. The coherent incomplete prefix can be exported or retained in the attempt library with its reason, but exact theatre playback remains unavailable. An ordinary voluntarily stopped attempt whose entire input/event prefix was retained is a different case: it can verify as unfinished without becoming a finished PB. The replay format remains version one; this stricter event-budget check also rejects older silently truncated recordings.

`replay-boundary.test.mjs` uses an explicitly synthetic recording-contract fixture, independent of the movement version, to exercise 2,047/2,048/2,049 events, two events crossing the boundary in one tick, altered imported flags and event timelines, continued live state after event/duration exhaustion, PB exclusion and exportable attempt context. These are recorder-boundary checks, not evidence that a physical course produces thousands of events or is human-completable.

Reproducibility is demonstrated for the implementation and environment that ran the verification. This is not a guarantee of bit-identical trigonometry on every JavaScript engine forever. A browser or implementation that diverges rejects the replay rather than silently comparing incompatible times.

A baseline-physics-version-1 [cross-engine probe](../evidence/cross-engine-replay.json) exercised Helix, Foundry II and Tidal Bowl at 66 Hz in Node 24.22.3, Chromium 141.0.7390.37 and Firefox 142.0.1. All three specimens reproduced exactly when recorded and replayed within the same tested runtime. Node recordings were correctly rejected by the other engines at the following first differing sample/checkpoint ticks:

| Specimen | Chromium rejection tick | Firefox rejection tick |
| --- | ---: | ---: |
| helix | 45 | 27 |
| foundry-ii | 360 | 9 |
| tidal-bowl | 235 | 40 |

These are observed numerical differences, not movement or rendering failures. Same-runtime local ghosts are supported; interchange across browser engines or versions may be incompatible. The production runtime partition rejects known identifier differences before simulation, and exact verification remains the final check.

`GhostTrack` interpolates only the sparse display samples. It never participates in collision or changes the player's position. It snaps across teleport and recovery discontinuities rather than drawing a fake flight between distant points. PB and previous-attempt ghosts are distinct selections. A selected imported replay remains a comparison artefact until verification succeeds.

The renderer hides a ghost within 48 world units of the viewing camera and fades it to its usual opacity by 96 units. This prevents an overlapping start or transfer from projecting the ghost's direction marker across the riding face. The source samples, simulation and HUD target status remain unchanged. The [actual renderer probe](../evidence/renderer-ghost-proximity/qualification.json) observes identical pixels to a no-ghost frame at 0, 24 and 48 units, a half fade at 72, and visible ghosts at their usual opacity at 96 and 160. A spectator camera 300 units away retains the ghost. Twenty visibility changes retain the same four geometry and two texture resources in that isolated specimen.

## Splits and analysis

Splits record their stable authored ID, label, cumulative time, segment time and horizontal speed. The PB delta is available only when the previous best actually crossed the same split ID. Branches can therefore have different split histories without inventing a missing comparison. The run preserves the teleport route in encounter order.

When the solver provides an explicit gate-crossing speed, both the run summary and verified theatre analysis retain that observation. A later collision in the same tick can reduce the final state speed without rewriting the earlier crossing. Missing or invalid event speeds use the final-state fallback. The accepted event range is bounded by the simulation's horizontal component limits. A real split-before-wall regression at both tick rates records a 3,500 u/s crossing followed by zero final horizontal velocity; the speed chart continues to show the final authoritative state for that tick.

The post-run model contains exact maximum speed and its tick, falls, assists, restart count, a bounded speed trace and major one-tick speed losses. The trace groups observations into approximately five buckets per second and retains each bucket's first, minimum, maximum and final tick in chronological order. This keeps short boost peaks and impacts that a regular 10 Hz display sample could miss. The 900-second recording limit needs at most 18,001 points at either supported tick rate. Both run results and the theatre chart use this same trace; camera samples have a separate purpose and limit. A loss is currently defined as a drop exceeding both 80 units/s and 12% of the previous horizontal speed. It is a useful inspection marker, not a judgement that the manoeuvre was wrong.

Teleport, fall and recovery discontinuities are excluded from speed-loss markers in both the result panel and theatre. Ordinary impacts remain visible. An intentional reset portal can change speed sharply without indicating a failed transfer.

`speed-analysis.test.mjs` includes an actual booster-to-wall simulation: the exact 659.776 u/s peak occurs at tick 3, before an old regular sample would have observed it. A later clean finish verifies its input replay and reports the identical peak in the result and chart data. Long-duration tests cover both 66 and 100 Hz and verify the trace's size bound, ordering and extrema.

## Replay Theatre

Open [`replay-theatre.html`](../../replay-theatre.html) to inspect a local PB, a transferred attempt, a raw input replay, or a portable replay-and-course bundle. The theatre recreates the exact course and current simulation options, checks the browser/runtime identity, then feeds the inputs through the same authoritative verifier used by the game. Verification runs in cancellable slices so long imports can show progress. Incompatible imports never become playback references or PBs.

The viewer provides first-person, chase, orbit, free and course-overview cameras. Orbit uses drag and scroll. Free camera uses drag to look, WASD to translate and Q/E to move vertically; Shift increases camera speed. Pause/play, quarter-to-four-times speed, loop, single-tick steps and timeline scrubbing move a separate spectator cursor. These controls cannot step the live game, change input, or save a PB.

`replay-analysis.mjs` derives at most 30,001 display samples, with separate teleport/recovery discontinuity markers. Every original tick contributes to maximum/mean horizontal speed, distance and contact totals. Contact-strip changes are capped at 4,096 with a truncation note; major one-tick speed losses are capped at 128. If the strip reaches its limit, the last retained span ends at the first omitted change and is never extended across omitted states. Later displayed contact falls back to the bounded view samples, while aggregate timing still includes every tick. Camera interpolation never crosses teleport/recovery gaps and never returns to physics. Dynamic geometry renders at the recorded absolute simulation time.

A comparison recording must have the identical course, physics, tick rate and runtime/settings identity. Comparison uses elapsed time and common authored gate IDs. It does not infer progress from spatial proximity because branches can intersect. Ordered split/checkpoint/finish observations are compared alongside portal history, so Braid's physical branches remain distinguishable even though neither uses a portal. The UI distinguishes equal observations, an unfinished shared prefix and differing observations. Segment deltas require a shared preceding gate; course-wide finish times can still compare permitted alternate routes. The route panel displays stage-labelled observations in encounter order, and summary exports retain both the gate sequence and portal history. These observations do not prove every part of a physical path was identical.

`run-analysis.test.mjs` exercises both actual Braid routes at 66/100 Hz, their shared prefix and reconvergence, an actual boost-to-reset-portal finish, a void recovery and a genuine wall impact. A separate explicitly synthetic contact sequence tests the exact 4,096-span budget and confirms that a later AIR sample cannot be painted as a retained SURF span. The same test checks a final unchanging contact that may safely extend to the end without truncation.

The [rendered analytics follow-up](../evidence/replay-analytics/qualification.json) compares both actual Braid branches in the theatre, checks the visible observed-stage sequence and exports their differing gate routes while their portal histories remain empty. Its desktop comparison screenshot was visually inspected. The [full theatre follow-up](../evidence/replay-analytics-regression/qualification.json) retains the local PB/attempt, history-return, camera, exact contact, export and cancellation checks, with unchanged PB storage and stable geometry/texture counts across repeated loads.

**Playback verification and competitive eligibility are separate facts.** A pause between ticks is not in the movement input stream. An imported replay can reproduce perfectly without proving a clean attempt. The theatre identifies an existing stored PB by its source and treats transferred run-status notes as non-authoritative context. It never promotes an import or writes the PB store.

File selection claims a new load generation before awaiting the local file read. A slower earlier read, failed read or verification cannot replace a newer selection or overwrite its notice. Cancel works while reading and while checking inputs, preserving the previous verified recording and its identity. Spectator pointer capture and camera keys are suspended during the load so the viewport cannot consume clicks on its Cancel button. The [import-order browser gate](../evidence/replay-import-order/qualification.json) exercised rapid valid/invalid replacements, a delayed read failure, a real Cancel click in free-camera mode, same-file reloads and the existing complete theatre/contact regression. Test waits observe the requested generation settling rather than mistaking the previous recording's ready state for completion.

Game integration uses `stageTheatreReplay({ replay, course, result, context }, sessionStorage)` from `replay-session.mjs`, then navigates to its returned `href` in the same tab. `makeReplayBundle()` embeds the exact bounded course and recording. The separate [attempt library](ATTEMPT-LIBRARY.md) captures detached snapshots at finish, reset and explicit inspection boundaries. Inspect awaits that write before navigation, allowing `replay-theatre.html?attempt=<id>` to recover a durable recording when session storage is unavailable. Memory-only attempts still need the session handoff or portable export/import.

The Local recordings picker groups recent attempts and personal bests. Source-assisted, invalid and unfinished labels remain explicit; verification does not change those observations into clean runs. Attempt export and removal leave PB storage untouched. `replay-theatre.html?pb=<identity.key>` opens an existing local PB directly and can recover its exact course from a compatible saved attempt if the current Workshop draft has changed. Use local PB provides one-click comparison only for the identical course, physics, tick rate and runtime/settings identity. The theatre closes its native attempt connection on pagehide and reopens it on a restored pageshow.

The [first theatre qualification](../evidence/replay-theatre/qualification.json) exercised actual Chromium/SwiftShader rendering, all five camera modes, local PB/session loading, transport, comparison, incompatible/tampered import rejection, JSON/CSV downloads and a 390 px layout. Three repeated loads retained 10 geometry and three texture resources. PB storage remained byte-for-byte unchanged. Desktop and compact screenshots were visually inspected. These are cloud functionality checks, not physical mouse or owner-device acceptance.

The [recent-attempt follow-up](../evidence/replay-attempts/qualification.json) adds the grouped selector, unfinished playback, source-assisted context, local PB reference, attempt export/removal, durable links and original-course recovery. It checks return through browser history and preserves byte-identical PB storage; it does not assume that history return used the back/forward cache. Repeated loads with the contact overlay retained 13 geometries and three textures. The compact layout has no horizontal overflow, and the desktop comparison view was visually inspected.

### Race a verified line

Race this line transfers the primary verified theatre recording to a fresh game run as an optional, non-colliding target ghost. The handoff carries the exact original course document and tick rate, including the absence of optional fields; adding normalisation defaults would change the recorded course hash. Source status, assistance notes and recorded duration remain visible. An unfinished recording is a target only for its retained duration. An exhausted recording whose inputs or events are incomplete cannot be a target.

The destination verifies the full input replay again in cancellable slices before creating the ghost. It accepts no caller-supplied verification credential. A new player simulation starts at tick zero and waits for the normal Play action. The source's assistance or demonstration status describes the target; it does not alter the player's own clean-run eligibility. The exact course's LAB/practice policy still applies. A target recording never becomes a PB through this workflow.

`replay-race.mjs` stores one bounded portable handoff in `websurf-race-target-v1`, using `index.html?race=1` in the same tab. When session storage is blocked, an already durable attempt may provide `?race-attempt=<id>` only if its complete bundle matches, including source context. Imported and generated targets are not automatically added to the attempt library. If neither transport is available, the theatre remains open with export/import guidance. The handoff does not write PBs, preferences or the Workshop draft.

Integration uses `stageRaceReplay({bundle, source}, {storage, fallbackAttempt})`, then `readRaceReplay({search, storage, loadAttempt})` on the game page. `verifyRaceReplay(handoff, {numericRuntime, signal, onProgress})` returns either a failure with no target or a verified target containing the exact course, compiled world, simulation options, identity, original replay, `GhostTrack` and source summary. `loadAttempt(id)` reads the existing attempt library. A durable fallback supplies its `id`, `bundle`, `playbackAvailable` and an explicitly observed durable-storage flag.

`replay-race.test.mjs` covers detached transport, unchanged PB/draft sentinels, exact durable fallback, source-context mismatch, missing and malformed handoffs, actual simulation verification at both rates, cancellation, runtime incompatibility, sample tampering and unfinished scope. It checks that an assisted controller target produces an ordinary unassisted initial player simulation without changing the course's policy. Browser workflow qualification is recorded separately from these pure checks.

The [Race browser gate](../evidence/replay-race/qualification.json) passed with physics version four and the 24-course snapshot. It exercises the actual theatre button, fresh ready state, a real Loom example, both rates, an unfinished target, restart, ghost selection/removal, course/rate changes, raw-course identity after leaving/returning and after section practice, durable fallback, unavailable transport, tampered arrival and cancellation of a 10,000-tick prefix. The target alone leaves PB storage unchanged; a newly completed 65-tick player attempt verifies before creating its own clean PB. The Workshop draft remains unchanged. The target-ready desktop and compact views were visually inspected, including removal of the overlapping ghost obstruction.

The image named `race-example-input-capture.png` records the pointer-capture/HUD handoff only. Its mostly sky-facing view may reflect the automation harness's cursor relocation; it is not evidence of a readable course line or physical mouse behavior. The ready-view images and the separate controlled renderer specimens support the presentation checks.

### Example lines

Watch an example line creates a local learning reference for Loom, Spiral Atrium, both Braid Junction routes, Counterweight, Meridian Observatory or the LAB course Springwell. Choose the route and 66/100 Hz, then create it explicitly. The controller supplies ordinary strafe/view inputs to the real simulation, follows every authored physical section and split, and must reach the finish without a fall, recovery or portal. Generation has a 60-second simulation budget and supports cancellation. The resulting recording passes strict input verification before the theatre prepares its timeline.

The viewer labels these recordings **Controller demonstration** and **assisted learning reference**. They start paused and never enter the personal-best store or automatically save into recent attempts. A controller-completed route does not demonstrate human completion, subjective surf feel or a competitive human time. Portable exports retain the explicit demonstration/source context; viewing or importing them cannot promote them to a PB. All ordinary theatre tools, including camera choice, speed/contact analysis and contact inspection, remain available.

`replay-theatre.html?example=braid-junction&route=1&hz=100` selects a curated alternate route. Invalid course, route and rate combinations fail visibly. The game's Watch an example link appears only for eligible original built-ins, follows the current rate, and awaits capture of an existing attempt before leaving the game. An imported Workshop document cannot obtain a curated demonstration merely by copying a built-in course ID. Try this course returns to the corresponding ordinary course; it does not automatically start a live run.

The first generation-model qualification covered twelve curated route/rate combinations in [Chromium](../evidence/course-demonstrations/chromium.json) and [Firefox](../evidence/course-demonstrations/firefox.json) with WebGL disabled; Meridian later expands the catalog to fourteen combinations. The separate [actual theatre/game UI gate](../evidence/replay-examples/qualification.json) exercises rendered Loom at 66 Hz and the alternate Braid route at 100 Hz, query and form selection, paused arrival, explicit playback, cancellation retaining the previous recording, exported provenance, invalid links and unchanged PB storage. It also checks the actual game link's eligibility/rate behavior and retention of a twenty-tick attempt before navigation. The desktop and expanded 390 px example views were visually inspected; the compact view has no horizontal overflow. Firefox graphics acceptance remains a separate owner evaluation.

### Exact contact inspection

The collapsed Contact inspector connects a real recorded course run to the solver observations used by the Physics Laboratory. Choose the playhead and an 8-, 16- or 32-tick radius, then explicitly inspect. The full recording is replayed and verified in cancellable slices while only that short window is retained. A cancelled, divergent or incompatible inspection discards all partial rows. The model requires the ordinary simulation's opt-in `trace: true`; it never injects a state or modifies the movement inputs.

The returned window has at most 65 states, 1,024 contacts, 2,048 swept path segments and 1,024 trigger observations. Per-tick and whole-window omitted counters are retained and shown if any limit is reached. Each contact exposes its surface normal, incoming/outgoing world velocity and the contacted surface's velocity at impact. Relative normal and tangent speeds subtract the moving surface velocity, which makes carrier and rotating-contact behavior inspectable. These are observations inside the collision solver; later forces and triggers can change the final tick velocity.

Select a retained tick to read its contacts or export the bounded window as JSON/CSV. An optional overlay shows that tick's swept paths and normal/incoming/outgoing/surface-motion arrows. It is off by default, uses one reusable line draw, displays at most 12 contacts and 32 path segments, and caps arrow lengths. Contact anchors are the swept player reference positions. The overlay never enters collision, bounds, replay verification or PB storage; scrubbing outside the retained window hides it until another explicit inspection.

The [contact theatre browser gate](../evidence/replay-contacts/qualification.json) checks exact solver rows, selected-tick overlay bounds, JSON/CSV exports, cancellation of a longer Helix recording, spectator controls, unchanged PB storage and repeated resource lifecycle. It is a hosted Chromium/SwiftShader observation. Listening quality, physical mouse behavior and real GPU acceptance remain with the owner.

## Audio and presentation

`audio.mjs` uses Web Audio only after an explicit user gesture. It is muted by default. A short deterministic noise buffer drives low-pass wind and filtered surface contact. Wind strength follows horizontal speed; surf/ground contact adds a quieter contact layer. Ice has quieter, brighter contact noise, while grounded/grip contact uses a lower frequency band. Checkpoint, split, teleport, booster, bounce, fall, finish and PB events have distinct short synthesized cues. A quiet landing cue follows an observed transition onto ground. Wind, contact and event levels can be adjusted independently from the master volume. Cue voices and repeated-event rate are bounded. Master output has conservative gain and a compressor. The audio stream does not drive physics.

`movement-feedback.mjs` provides a read-only fixed-tick observation model. `createMovementFeedback({hz})`, followed by `reset(state)` and one `update(state)` per simulation tick, yields labelled contact state, a view-relative ramp-face glyph, a surface label, a short-window speed delta and a bounded event caption. `snapshot()` returns a copy. Captions have priority and expire in simulation time; duplicate display frames do not repeat them. The speed trend reports its actual observed interval, and restarts clear history. These labels carry the same information when audio is disabled and never change run eligibility.

`settings.mjs` validates sensitivity, FOV, reduced motion, effect intensity, HUD scale, master and independent audio levels, pixel ratio, ghost selection and movement presentation interpolation. The independent levels default to one, preserving the previous mix for older version-two preferences. Interpolation defaults on and does not enter the physics identity. Key bindings reject duplicates and reserve Escape for browser/pointer-lock recovery. Browser reduced-motion preference is respected when no saved preference exists.

`render-world.mjs` batches static ramp and box triangles by material/color and reuses grid textures. Static outlines and signal cues are batched; authored moving objects remain separate pivot groups. Every moving mesh samples the same analytic `sampleMotion()` function at the same simulation time used by collision. Signals use distinct shapes as well as color. Checkpoints and splits show short entrance-plane corner brackets and a small glyph near the upper boundary; they do not draw full-height cages or translucent volume faces across the riding surface. Their complete authored trigger bounds remain unchanged in simulation and the Workshop. Finish and portal treatment remains distinct. Finish/checkpoint/split labels are bounded to 18 sprites per course, with finish allocated first. A label cannot exceed 220 CSS pixels or 24% of the viewport width; near-camera and viewport-edge fading prevents a close recovery gate from covering the course or masthead.

The surf-facing ramp side is brighter than its reverse without adding geometry or draw calls. Six restrained sky/scenery themes retain each course's authored ramp colors. The original nine reference courses retain their sparse backdrop. New courses add an unanimated directional sky and one batched group of distant architectural silhouettes, at most two draw calls. These silhouettes never enter collision, course bounds or replay state. Glass uses pointed vertical crystals rather than horizontal slabs that could resemble recovery platforms. Reduced motion removes speed FOV response, and the atmosphere has no time-driven animation.

The first-person camera uses the supplied presentation position directly, with no additional eye-height offset. The game can interpolate fixed-tick positions while preserving the latest raw view direction and snapping over teleport/recovery boundaries. Mouse yaw/pitch are applied without view smoothing or forced roll. Speed response adds at most eight degrees of FOV multiplied by effect intensity; reduced motion removes that response. The overview camera is a rendering option only. It cannot change the run's physics or time.

## Integration sketch

```js
const store = createRunStore();
const options = { hz, launch: course.launch, gravity: 800, killY: compiled.killY };
const identity = makeRunIdentity({
  course, courseId: course.id, physicsVersion: PHYSICS_VERSION, hz,
  settings: { ...options, numericRuntime: navigator.userAgent },
});
const worldForThisRun = compiled;
const simulationFactory = () => createSimulation(worldForThisRun, options);
const sim = simulationFactory();
const run = createRunTracker({ identity, store, simulationFactory,
  ranked: cleanRunsAllowed(course), verificationMode: 'async' });
run.reset(sim.state);

// Once per fixed tick, after an explicit Play gesture:
const input = movementInput(pressedKeys, settings, sim.state.yaw, sim.state.pitch);
sim.step(input);
run.update(input, sim.state);

// Before pausing an active run:
run.pause('Pointer lock released');
audio.pause();

// Run update closes an authored finish and begins exact verification.
// The finish UI awaits run.whenVerified(); course replacement first calls
// run.cancelVerification('Course or tick rate changed').
const hud = run.snapshot();
const pbReplay = store.getReplay(identity);
const ghost = pbReplay ? new GhostTrack(pbReplay, identity) : null;
view.render(sim.state, { ...settings, ghost: ghost?.atTick(sim.state.tick) });
```

## Automated evidence and owner boundary

`node run-product.test.mjs` exercises real simulation replay rather than a mock movement engine. Its groups cover clean finish/PB, splits, identity separation, pause assistance, divergence, ghost and event tampering, malformed replay import, blocked/corrupt storage, quota fallback, reset, preference/keymap handling, teleport discontinuity, analytic moving geometry at 66/100 Hz and recording exhaustion.

`node --test run-verification.test.mjs` checks both-rate agreement between synchronous and yielding clean finishes, no write before exact verification, finished-run focus changes, assisted exclusion, cancellation, existing-PB retention, reset/course/rate supersession, captured factory/input integrity, cancellation at the final verification microtask, divergence and blocked storage. It uses actual simulation finishes and controlled scheduler boundaries; browser UI responsiveness is qualified separately.

The [asynchronous Game browser gate](../evidence/game-verification/qualification.json) was regenerated against the recovered source tree. A real Play/capture followed by 10,000 neutral standing ticks and ordinary forward inputs produced a 10,200-tick clean finish. The recorder exported while verification was pending; exactly one PB storage write followed successful exact verification. The browser processed 122 timer callbacks during the measured check, and 72 during a later import of the same long recording. Those observations establish cooperative scheduling in this cloud specimen, not a frame-time or owner-latency guarantee.

The same gate checks progressed cancellation, complete cancelled export, stale results after reset/course/rate replacement, PB clearing, real page departure/history navigation, dismissed-result reopening, prior-ghost retention, Off selection, delayed valid/invalid/failed reads and compact layout. Controlled DOM actions establish the required race ordering; the persisted lifecycle fallback explicitly dispatches PageTransitionEvents and does not claim native BFCache use. Runtime source hashes matched before and after the gate. The desktop verified and cancelled result panels were visually inspected; the endurance fixture is a functional timing specimen, not a course-design or movement-feel assessment.

Time labels round before choosing their representation: `59.9996` seconds becomes `1:00.000`, and `119.9996` becomes `2:00.000`. `formatTime()` supplies a bare clock; `formatDuration()` adds `s` only to decimal-second values, so a minute:second label never reads `1:05.136 s`. Raw ticks and comparison identity are unchanged. Boundary checks live in `run-product.test.mjs`. The focused [duration browser specimen](../evidence/duration-display/qualification.json) completed an actual 4,299-tick clean run at 66 Hz and checked pending/final results, its earlier split, the speed-chart label, Theatre, the recording picker and Collection. Its four screenshots were visually reviewed. The compact capture scrolls to the actual import status and Cancel control; cancelling the controlled pending file read preserves the PB and cannot later replace the selection.

These checks establish functional consistency. They do not establish listening quality, the owner's mouse latency, subjective surf feel, the owner's GPU performance or physical Firefox WebGL acceptance. Those remain part of the owner evaluator.

### Standalone renderer qualification

`renderer-browser.test.mjs` runs the rendering module independently of the main UI. The cloud Chromium/SwiftShader pass rendered all 18 course specimens, compared moving groups with the simulation's analytic pose, checked the camera reference point and reduced-motion FOV, and cycled through the complete catalogue three times. Overview draw calls ranged from 7 to 36; the largest observed triangle count was 3,312 for Tidal Bowl. Foundry II rendered with 36 calls, 1,152 triangles and five moving objects. Returning to Training Ridge after each cycle retained exactly six GPU geometries and three textures. No page or console errors were recorded, and disposal removed the canvas.

The first-person pixel check observed 79 coarse color bins, complementing the draw-call check. Screenshots of Training Ridge, Glass River, Helix and Foundry II were inspected for visible geometry. These are standalone module specimens, not claims of finished-game frame rate or owner-device performance. Evidence is in [`../evidence/renderer-surf-renaissance-001/renderer-qualification.json`](../evidence/renderer-surf-renaissance-001/renderer-qualification.json), with the four screenshots alongside it.

Those counts describe the original renderer checkpoint. The later [presentation qualification](../evidence/renderer-presentation/qualification.json) measured a visibly darker ramp reverse, exact reduced-motion image stability, bounded high-DPI buffers and the two-draw atmosphere budget. Its paired software-rendering timings are observations of those submissions, not gameplay frame-rate claims. The [close-label follow-up](../evidence/renderer-labels/qualification.json) additionally verifies projected size limits, near-plane hiding, an approachable distant label, finish allocation under the 64-stage stress case and the new Glass crystal silhouettes. Its stage-two practice screenshot was visually checked against the earlier oversized-label defect. Hidden distant/near labels reduce draw counts; label allocation priority is unchanged.

The [lighter-gate follow-up](../evidence/renderer-gate-cues/qualification.json) verifies that checkpoint/split cues add no filled triangles, keep compiled trigger data unchanged, and follow analytic motion when attached to a moving object. Pure checks bound each corner arm to 80 world units and glyph height below 60. Loom and Counterweight player-height views and Spiral Atrium's player-height/overview views were compared visually with the earlier full-cage screenshots. The next riding face remains visible while labels and non-color symbols identify the gates. Profile draw counts with atmosphere were 14 for Glass River, 15 for Helix, 28 for Foundry II and 47 for the 64-stage stress specimen in that source snapshot.


## Local owner evaluator

Open [`evaluator.html`](../../evaluator.html) for the ten-check desktop route. It links directly to Training Ridge, the new conventional and technical courses, Foundry II, competitive runs, the Workshop, curved geometry, LAB courses and the separate Firefox/Chromium checks. Six overall observations cover movement feel, adhesion/seams, mouse response, speed/readability, authoring and stutters.

Every check starts **not evaluated**. Passing all ten checks does not change the fixed **Draft/HOLD** disposition or grant acceptance. The report distinguishes hosted observations, unconfirmed observations and owner observations made after explicitly selecting a physical desktop context and checking the physical-test attestation. Final acceptance remains an explicit owner decision outside the page.

The page stores a bounded local draft when browser storage is available and keeps working in memory when storage is blocked, full or damaged. Downloadable JSON includes the check statuses/notes, overall observations, recommendation, explicit evaluation classification, candidate/device details and the exporting browser's user agent, pixel ratio, viewport, timezone and physics version. It does not send answers over the network or create a WebGL context. Export a report from each browser, or record the other browser's tested version in the relevant fields.

`product-runtime-browser.test.mjs` exercises the actual game with a short authored Workshop fixture: input-driven clean finish, replay verification before PB save, replay download/import, previous ghost, assisted exclusion, tick-rate identity, preference/keymap persistence, a real Web Audio gesture and pointer-lock pause/reset. This is functional cloud evidence; it does not fill in or attest the owner's evaluator form.
