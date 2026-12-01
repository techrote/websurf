# Movement and Laboratory contract

Candidate: SURF-RENAISSANCE-001. Disposition: Draft/HOLD for owner desktop-browser evaluation.

## Fixed-tick identity

`simulation.mjs` exports `PHYSICS_VERSION = websurf-surf-renaissance-3`. The supported gameplay rates are 66 and 100 Hz. Simulation time derives from integer ticks, never the render clock. Course identity, movement version, tick rate and relevant settings must all participate in competitive/replay identity. Version 2 corrected carrier-relative ground acceleration, separating bounce contact, checkpoint crossing snapshots and source-path boost truncation. Version 3 corrects simultaneous resting-face constraints, duplicate-face separation and narrow-corner projection. Earlier personal bests and replays retain their earlier movement identity.

`createSimulation(compiled, options)` consumes pure compiled course data. `step(input)` and `reset()` return the same state object. Inputs are forward/strafe axes, jump, yaw and pitch. The browser must place the camera directly at `state.position`; that is already the eye/clearance reference. Do not add another eye-height offset.

Gravity uses half a tick before and after motion. Air acceleration adds only the remaining projected wish-speed budget; it does not clamp total horizontal speed to the air cap. Ground friction remains explicit. `ice` reduces that friction; `grip` increases friction and ground acceleration. Neither silently alters air strafing. `bounce` bounds its normal exit impulse to 1,400 u/s.

Ground friction and ground acceleration both use the moving carrier's local velocity frame. A player travelling with a fast platform can therefore walk in either direction relative to it. Jumping retains the world horizontal velocity already acquired and adds the jump impulse to the carrier's vertical velocity. It does not add the carrier's horizontal velocity a second time. Once airborne, the player no longer follows changing platform velocity. A separating bounce is airborne immediately, so a following jump input cannot replace the bounce or apply grounded friction.

## Contact geometry and constraints

This is an explicit surf controller, not a general rigid-body engine. Ramp collision follows the original support-point convention: a foot point 16 units below the eye sweeps against finite upper-face triangles. Boxes are swept in their local yaw frame with a 16-unit player padding. The model deliberately releases the ramp edge; it is not a capsule swept around every triangle edge or vertex.

Triangle edge tolerance is 0.04 world units and the separation bias is at most 0.001 per impact manifold. Coplanar edges share exact authored vertices. A deterministic static AABB tree reduces collision candidates; dynamic geometry is a separate bounded candidate list. Metrics report candidates, contacts, peak unique contact planes, motion slices and budget hits rather than hiding discarded work.

Contact velocity solves the small set of constraints `normal · velocity >= normal · surfaceVelocity`. A closest feasible projection over at most three active planes avoids alternating clips when a moving wall meets a ramp. Inconsistent opposing constraints cause explicit crush recovery. The Foundry II sliding gate exposed the former alternating-clip problem at tick 493; the retained regression now survives that path without exhausting its contact budget.

At an impact, the manifold includes other finite faces actually touching the eye/foot reference, even if the incoming velocity was separating from them. Clipping against the first wall can otherwise turn velocity inward toward a second resting wall. The manifold is rebuilt at each impact, with a 0.002-unit contact sampling tolerance, so a departed finite ramp edge does not remain an invisible constraint. Same oriented normals within 1e-10 vector distance share a required constraint; narrow but distinct corner planes remain separate. One projected separation vector is applied after the impact group. Repeated triangles therefore cannot multiply the bias or push the player into a neighboring wall.

Independent walls are conjunctive constraints: the velocity must satisfy each of them. The faces of one resting convex box edge are an alternative group: remaining outside any one of those faces keeps the player outside that box. Requiring every face at such an edge would incorrectly stop a valid diagonal escape. `projectContactVelocity(velocity, requiredPlanes, alternativeGroups)` checks the complete conjunction/disjunction for each candidate, while still enumerating only subsets of at most three active plane equations. It does not expand an exponential list of box-face combinations. The retained oblique-wall/finite-box regression preserves the v2 escape velocity instead of collapsing horizontal speed to zero.

A solid-box sweep ignores a grazing edge intersection when the local trajectory is already leaving or following another touched face. Trigger-volume semantics are independent and unchanged. Ramp sweeps likewise reject a fictitious infinite-plane impact when the trajectory immediately leaves that finite triangle through an edge. Convex ridge exits therefore remain airborne; the corresponding concave seam still clips toward its actual supporting face. These finite-edge decisions are tested at both rates alongside high-speed compound surfaces.

The velocity projection uses an orthogonal contact basis rather than solving a Gram matrix that squares the condition number. Regression cases retain free motion along the corner while constraining horizontal penetration down to a 0.000001-degree feasible angle. This is a numerical robustness result for the explicit support model, not a claim about arbitrary rigid-body contact.

The per-component safety limit remains 3,500 u/s. Moving contact that demands more than that explicitly invalidates the run and recovers the player instead of silently clipping an impossible contact velocity. A tick permits 12 contact iterations per motion slice and 12 unique planes per impact manifold. More unique planes produce an explicit `contact-manifold-budget` invalidation and assisted recovery before expensive active-set enumeration. Exhausting the collision or motion budget also marks the run invalid. Initial solid overlap and blocked teleport arrival are separated and mark the run invalid; this state cannot become a clean PB by continuing to play.

`tools/movement-regression.mjs` applies five preserved v2 ordinary input streams to v3, checking frozen input and unchanged course hashes. All five still finish clean on their original tick. Training Ridge at 66 Hz, Canyon at 100 Hz and Helix at 66 Hz remain position-exact at every stored checkpoint. Peak checkpoint position changes are approximately 6.386 units for Foundry II at 66 Hz and 3.309 for Glass River at 100 Hz. These are intended changes in finite-edge contact semantics, not floating-point noise. Adaptive feedback controllers can choose a different later input after a state change, so some independently regenerated route timings also change. The frozen comparison is retained in `movement-v2-v3-comparison.json`; it does not make a v2 PB or replay compatible with v3.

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

`lab-analysis.test.mjs` verifies all 18 modes at both rates, exact scenario roundtrips, independent snapshots, contact timelines, recorded inputs/CSV, common-time observations and hostile trigger presets. `lab-browser.test.mjs` exercises the real controls, both rates, timeline scrubbing, contact selection, spatial manipulation, both CSV downloads, fractional-parameter import/export, invalid import preservation and scenario-link reproduction. The current local version-3 report passes this expanded Canvas2D interface in Chromium 141 and Firefox 142 with GPU acceleration disabled. Earlier reports remain historical evidence for their source versions. No Laboratory result qualifies Firefox WebGL or physical movement feel.

`node tools/movement-witness.mjs` now regenerates 62 input-only completion witnesses covering all twenty-three current courses and all thirty-one finite authored start-to-finish paths at both rates. This includes the nine original reference courses, every side of the original junctions, all four Switchyard combinations, both Momentum Garden branches, the four connected courses and Springwell LAB. The controllers provide only ordinary movement inputs. They do not call state injection, move the player directly or synthesize finish events. Authored teleports remain ordinary gameplay objects. Additional portal branch paths use perpendicular air strafing toward the selected authored face.

Physical contacts and split/portal events confirm logical stage progression along the authored topology. Incidental contact with an unrelated stage does not create a topology transition. JSON evidence records the exact route, every required route split, visited physical stages, portal transitions, course/input/final-state SHA-256 hashes and collision metrics. The script asserts finish, zero falls, no assistance, no invalid flag, no omitted trace records and complete route-split coverage. Bounded path enumeration reports cycles or truncation instead of claiming complete coverage of an unexpanded graph.

`WITNESS_SET=candidates node tools/movement-witness.mjs` separately checks the four connected designs and Springwell LAB; these same documents are now included in the catalog gate. Twelve witnesses cover six routes at both rates. These controllers use bounded, local, monotonic geometric lookahead and ordinary A/D inputs, with view along horizontal momentum. Recorded parameters make the synthetic guidance reproducible; it is qualification tooling, not a runtime player assist. Each physical-route witness additionally requires contact with every route stage and zero teleports. Counterweight witnesses make actual contact with the flywheel, and Springwell witnesses emit the authored bounce.

The Springwell mechanism experiment is stronger than a finish-only check: `tools/lab-relay-witness.mjs` replays the exact successful inputs against unchanged geometry with only the receiver surface changed from bounce to grip. The bounce specimens reach the raised entry from above with approximately 82.8 and 60.9 units of foot clearance at 66 and 100 Hz. The grip controls remain in the well and do not finish during those same recorded inputs. This establishes the mechanism's consequence in these bounded specimens, without claiming global impossibility or human completion.

Host Node simulation timing in that JSON now includes opt-in contact trace capture and excludes controller computation and rendering. It is observational evidence from this cloud host, not a frame-rate promise for a browser or the owner's hardware. It should not be compared directly with the earlier untraced witness timings. Synthetic route reachability does not prove human difficulty, subjective surf feel, mouse precision, audiovisual quality or owner acceptance.

## Contact cost observation

`node tools/movement-cost-comparison.mjs` measures the preserved v2 source against final v3 using the same compiled geometry, v2-recorded ordinary inputs and explicit reset schedule. Reference source hashes must match the frozen regression fixture. Three alternating version-order passes run 4,000 ticks each, excluding the first 200 from timing. Trace capture and rendering are disabled; initialization, reset, input lookup and assertions sit outside the timed `step()` window. The detailed report is `movement-cost-v2-v3.json`.

| Specimen | Rate | v2 step p95 | v3 step p95 | v3 peak planes |
| --- | ---: | ---: | ---: | ---: |
| Existing 64-stage stress map, 4,096 triangles, 16 moving objects | 66 Hz | 0.3697 ms | 0.4829 ms | 2 |
| Same stress map | 100 Hz | 0.3329 ms | 0.3896 ms | 2 |
| Contact-heavy 12,000-triangle tessellated ribbon | 66 Hz | 0.1217 ms | 0.2229 ms | 1 |
| Same tessellated ribbon | 100 Hz | 0.1508 ms | 0.2461 ms | 1 |

Every measured state stayed finite and valid with zero falls. The sparse specimen averaged approximately 31–33 collision candidates per tick; the tessellated ribbon averaged 146–149 and maintained approximately one resolved contact per tick. The latter intentionally repeats a two-second passage with an explicit reset schedule and has no completion claim. Each version reproduced its own final state across all three passes.

The additional finite-face sampling has measurable cost: observed p95 increases were approximately 17–31% on the sparse map and 63–83% on the contact-heavy ribbon. These cloud Node observations include JIT, garbage collection and host scheduling; maxima are retained rather than discarded. They have no arbitrary pass threshold and do not predict owner-device frame time or browser rendering cost. Correct contact topology is retained despite the extra work.

## Cross-engine replay observation

The observations below were regenerated under movement version 3 after the contact-manifold repair. Earlier reports are not relabelled as qualification of new source.

`node cross-engine-browser.test.mjs` records Helix at 66 Hz, Foundry II at 66 Hz and Tidal Bowl at 100 Hz in Node, then exercises the same recorded inputs in Chromium and Firefox without WebGL. All three runtimes verify their own recordings exactly. The tested browser runs reach the same finish tick as Node, with zero falls and no invalid flag.

Exact Node replay import is nevertheless rejected in both browsers: the earliest recorded mismatch occurs at ticks 45/360/235 in Chromium and 27/9/40 in Firefox for those three specimens. Observed final position differences are approximately 1.4e-12 to 1.5e-11 world units. These are floating-point residues, but the replay verifier deliberately does not substitute a numerical tolerance for exact recorded state and ghost samples.

The supported claim is verified local replay within the tested runtime. Portable replay exchange across engines or engine versions may be rejected. The result is retained in `cross-engine-replay.json`; it does not weaken the physical Firefox WebGL acceptance boundary.
