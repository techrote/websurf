# Movement and Laboratory contract

Candidate: SURF-RENAISSANCE-001. Disposition: Draft/HOLD for owner desktop-browser evaluation.

## Fixed-tick identity

`simulation.mjs` exports `PHYSICS_VERSION = websurf-surf-renaissance-2`. The supported gameplay rates are 66 and 100 Hz. Simulation time derives from integer ticks, never the render clock. Course identity, movement version, tick rate and relevant settings must all participate in competitive/replay identity. Version 2 corrects carrier-relative ground acceleration, separating bounce contact, checkpoint crossing snapshots and source-path boost truncation. Earlier personal bests and replays retain their earlier movement identity.

`createSimulation(compiled, options)` consumes pure compiled course data. `step(input)` and `reset()` return the same state object. Inputs are forward/strafe axes, jump, yaw and pitch. The browser must place the camera directly at `state.position`; that is already the eye/clearance reference. Do not add another eye-height offset.

Gravity uses half a tick before and after motion. Air acceleration adds only the remaining projected wish-speed budget; it does not clamp total horizontal speed to the air cap. Ground friction remains explicit. `ice` reduces that friction; `grip` increases friction and ground acceleration. Neither silently alters air strafing. `bounce` bounds its normal exit impulse to 1,400 u/s.

Ground friction and ground acceleration both use the moving carrier's local velocity frame. A player travelling with a fast platform can therefore walk in either direction relative to it. Jumping retains the world horizontal velocity already acquired and adds the jump impulse to the carrier's vertical velocity. It does not add the carrier's horizontal velocity a second time. Once airborne, the player no longer follows changing platform velocity. A separating bounce is airborne immediately, so a following jump input cannot replace the bounce or apply grounded friction.

## Contact geometry and constraints

This is an explicit surf controller, not a general rigid-body engine. Ramp collision follows the original support-point convention: a foot point 16 units below the eye sweeps against finite upper-face triangles. Boxes are swept in their local yaw frame with a 16-unit player padding. The model deliberately releases the ramp edge; it is not a capsule swept around every triangle edge or vertex.

Triangle edge tolerance is 0.04 world units and the separation bias is 0.001. Coplanar edges share exact authored vertices. A deterministic static AABB tree reduces collision candidates; dynamic geometry is a separate bounded candidate list. Metrics report candidates, contacts, motion slices and budget hits rather than hiding discarded work.

Contact velocity solves the small set of constraints `normal · velocity >= normal · surfaceVelocity`. A closest feasible projection over at most three active planes avoids alternating clips when a moving wall meets a ramp. Inconsistent opposing constraints cause explicit crush recovery. The Foundry II sliding gate exposed the former alternating-clip problem at tick 493; the retained regression now survives that path without exhausting its contact budget.

The per-component safety limit remains 3,500 u/s. Moving contact that demands more than that explicitly invalidates the run and recovers the player instead of silently clipping an impossible contact velocity. A tick permits 12 contact iterations per motion slice. Exhausting the collision or motion budget marks the run invalid. Initial solid overlap and blocked teleport arrival are separated and mark the run invalid; this state cannot become a clean PB by continuing to play.

## Kinematic motion

A motion descriptor contains `type`, an axis, amplitude, period in seconds, phase in cycles and rotation in degrees. Let `u = time / period + phase`. Translation is `normalizedAxis × amplitude × sin(2πu)`. Oscillating yaw is `rotation × sin(2πu)`; rotating yaw is `rotation × u`. `sampleMotion()` supplies the shared rendering/collision transform and analytic velocity.

Collision transforms segment endpoints into the moving object's local frame. Rotation uses adaptive slices of at most two degrees, and sinusoidal translation uses an acceleration bound targeting at most 0.25 units of chord error. Work is capped at eight slices per tick. Each slice is a straight relative-motion approximation, not an exact continuous sweep against an arbitrarily fast curved trajectory. Very fast authored machinery is diagnosed by the Workshop and can invalidate contact when it exceeds the bounded solver. Existing candidate courses use conservative motion.

Renderers should sample at `state.time` to match collision exactly. Optional render interpolation is visual only and must not advance the authoritative simulation. Pausing stops tick time; restarting restores every mechanism to its authored phase. Assisted checkpoint recovery keeps the running tick clock.

## Swept interactions and run validity

Boosts integrate actual swept occupancy time, truncated at the first valid teleport, finish or void on the source path. Splits, checkpoints, finish and teleports inspect the travelled path, so thin triggers are not missed merely because the endpoint passes beyond them. Trigger hits are ordered in traversal time. Activating a teleport terminates processing of the remaining source path; a finish behind that portal cannot accidentally end the arrival run, and a boost extending beyond the portal cannot add abandoned source-path acceleration.

A checkpoint volume snapshots the first crossing position and the swept segment velocity, together with the current yaw and pitch. It does not save the eventual endpoint of the tick, which may already be inside a later hazard. Portal checkpoints save the explicit arrival state. Recovery keeps the simulation clock and restores the recorded view; restart returns the original spawn view. A checkpoint near an unavoidable hazard still requires authored design and playtesting: this system does not infer a safer route or prove recoverability.

Teleport velocity policies are explicit: align preserves horizontal magnitude and adopts the exit heading; preserve retains velocity and view; rotate applies the authored entry-to-exit yaw difference; reset uses the launch velocity. Legacy portals retain align. Authored portal recovery and checkpoint volumes produce checkpoint events. Falling/recovering increments falls and marks the run assisted without resetting elapsed ticks. Only an explicit restart clears those states.

Gravity volumes are sampled at the beginning of each tick and only run when the compiled course mode is `lab`. If volumes overlap, compiled order chooses the last matching scalar. Baseline standard courses ignore such a volume even if one reaches the low-level simulation API.

## Laboratory and recorded evidence

The Laboratory retains the independent air-acceleration primitive and now offers seventeen experiments using the actual gameplay simulation. Alongside the original ten are translating carrier control/release, rotating carrier release, bounce release, a matched tapered/banked transfer, finite edge release, checkpoint-before-hazard and portal/booster overlap. The transition specimen uses the same `alignStageToExit`, signed stage faces and triangulation as the Workshop.

`createSimulation(scene,{trace:true})` enables observation-only per-tick contacts, swept segments, trigger crossings and discontinuities. Contact records contain the actual solver time, normal, incoming/outgoing velocity and moving-surface velocity. This option is off by default and does not change ordinary simulation state or movement. Per tick it retains at most 256 contacts, 128 segments and 256 triggers; explicit omitted-record counts expose truncation. Lab history stores independent copies, so selecting an earlier tick cannot mutate or rewind the authoritative instance.

The inspector supports a contact timeline, event navigation, top/side/front/isometric projections, pointer pan, wheel zoom, fit and follow. Two CSV formats preserve the trajectory/input policy and individual collision responses. Bounded scenario JSON and URL fragments preserve physics identity, initial conditions, input policy and parameters. Invalid imports leave the current recording intact. Scenario files from an incompatible physics identity are rejected explicitly.

66 and 100 Hz comparisons use the selected policy and parameters, with exact shared observations every half second (33 and 50 ticks). Scripted jump times target physical elapsed time and round independently to each rate's nearest tick; the event-delta display exposes that quantization. The comparison does not interpolate a new authoritative state or claim tick-rate equivalence.

`lab-analysis.test.mjs` verifies all 18 modes at both rates, exact scenario roundtrips, independent snapshots, contact timelines, recorded inputs/CSV, common-time observations and hostile trigger presets. `lab-browser.test.mjs` exercises the real controls, both rates, timeline scrubbing, contact selection, spatial manipulation, both CSV downloads, fractional-parameter import/export, invalid import preservation and scenario-link reproduction. The current local version-2 report covers Chromium Canvas2D; Firefox's corresponding UI gate remains a separate pending run. Earlier version-1 Chromium/Firefox reports are historical, not qualification of the expanded UI. No Laboratory result qualifies Firefox WebGL or physical movement feel.

`node tools/movement-witness.mjs` regenerates input-only completion evidence for all nine new courses at both rates. The controllers provide only normal movement inputs. They do not call state injection, move the player directly or synthesize finish events. Authored teleports remain ordinary gameplay objects. JSON evidence records course/input/final-state SHA-256 hashes, splits, route and collision metrics. The script asserts a finish, zero falls, no assistance and no invalid flag for every recorded path.

Host Node simulation timing in that JSON excludes controller computation and rendering. It is observational evidence from this cloud host, not a frame-rate promise for a browser or the owner's hardware. Synthetic route reachability does not prove human difficulty, subjective surf feel, mouse precision, audiovisual quality or owner acceptance.

## Cross-engine replay observation

The observations below were collected under movement version 1 and remain historical evidence for that exact source. Changes under version 2 require their own browser/replay qualification; the earlier measurements are not relabelled as results for new code.

`node cross-engine-browser.test.mjs` records Helix at 66 Hz, Foundry II at 66 Hz and Tidal Bowl at 100 Hz in Node, then exercises the same recorded inputs in Chromium and Firefox without WebGL. All three runtimes verify their own recordings exactly. The tested browser runs reach the same finish tick as Node, with zero falls and no invalid flag.

Exact Node replay import is nevertheless rejected in both browsers: the earliest recorded mismatch occurs at ticks 45/360/235 in Chromium and 27/9/40 in Firefox for those three specimens. Observed final position differences are approximately 1.4e-12 to 3.1e-11 world units. These are floating-point residues, but the replay verifier deliberately does not substitute a numerical tolerance for exact recorded state and ghost samples.

The supported claim is verified local replay within the tested runtime. Portable replay exchange across engines or engine versions may be rejected. The result is retained in `cross-engine-replay.json`; it does not weaken the physical Firefox WebGL acceptance boundary.
