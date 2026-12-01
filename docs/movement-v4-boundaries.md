# Movement v4: causal course boundaries

`websurf-surf-renaissance-4` corrects the ordering of terminal course boundaries and collision recovery. Fixed-tick acceleration, contact projection, finite-face release, carrier control, geometry and work budgets remain the version-3 model. Competitive and replay identity changes because a different event order is a different movement contract.

## The concrete failure

At both 66 and 100 Hz, start at `[0, 100, 0]` with velocity `[0, 0, -3500]` and zero gravity. A thin preserve-velocity portal enters at `z = -7`; a wall's padded contact face lies later at `z = -23`. The portal is reached at **0.002 seconds**, and the wall would be reached at **0.0065714 seconds**.

Version 3 completed the entire source collision path before processing its triggers. It clipped the velocity to zero at the wall and then used that future velocity at the earlier portal. A bounce surface supplied its later bounce velocity to the destination. A void surface or closing crusher recovered the player before the portal was processed at all.

| Source-world obstacle after the portal | Preserved v3 observation | v4 observation |
| --- | --- | --- |
| Ordinary wall | Arrival velocity became zero. | Arrival retains `[0, 0, -3500]`. |
| Bounce wall | Arrival received the later bounce response. | The abandoned bounce never occurs. |
| Void surface | Recovery suppressed the earlier portal. | The portal occurs with no fall. |
| Closing crusher | Crush recovery suppressed the earlier portal. | The crusher is outside the retained path. |
| Wall after a finish | The finish reported the later clipped speed. | The player stops at the finish crossing with the handoff speed. |

[Historical v3 traces](evidence/trigger-order-v3.json) and [v4 traces](evidence/trigger-order-v4.json) retain the exact scenes, initial velocities, events and paths. `node tools/trigger-order-research.mjs` regenerates the report for the active version. It does not relabel the historical failure as a passing result.

## Source-path and tie rules

Before applying a solid impact, each collision slice checks its nearest eligible portal, finish or void crossing. A strictly earlier terminal stops the source path immediately. Later contacts, bounce/crush responses, trigger crossings and travelled segments never become part of that tick's observation.

An exactly simultaneous solid resolves first. The comparison uses a **1e-10-second tie tolerance** to absorb arithmetic differences between the solid and volume sweep representations. After a nonfatal contact and its separation correction, the solver checks whether the corrected point is inside a terminal. A wall that leaves the player outside a portal keeps its blocking effect. Fatal solid contacts win simultaneous trigger ties; only the strictly earlier trigger prefix survives.

Among terminal volumes at the same selected time, stable object ID ordering breaks the tie, matching the existing trigger rule. Portal eligibility uses the existing tick-end cooldown boundary. Ineligible portals do not stop motion. A malformed portal remains an explicit invalid trigger rather than a valid handoff.

The selected moving-volume crossing is retained directly. Re-sweeping a shortened segment could change its local linear approximation and lose a crossing already selected by collision advancement. The recorded crossing also supplies the moving portal's orientation. Version 3 used its later tick-end pose; the preserved specimen produced approximately 76.76 u/s and 19.74 u/s of resulting velocity error at 66 and 100 Hz respectively.

## Gravity, boost and destination timing

The bounded fixed-tick rule is explicit:

1. Input, ground control and the first source gravity half-step run normally.
2. Collision advances only to the first terminal or collision-terminal recovery point.
3. The second source gravity half-step still runs once. Booster occupancy integrates only through the retained cutoff and applies its existing deferred kick once.
4. Portal preserve/rotate/align/reset policy applies to that handoff velocity. Rotation uses the portal pose at the selected crossing time.
5. The destination starts at its authored arrival position. It receives no remainder movement, collision or trigger processing until the next fixed tick.

This retains the bounded handoff model with corrected causal ordering. It does not simulate an arbitrary chain of portals inside one tick. A blocked destination is still separated and invalidated on the following tick; it cannot produce a clean PB by then reaching a finish.

A finish retains its crossing position. Its tick counter and competitive time still use the authoritative fixed-tick clock. Finish speed includes the explicit source tick-end gravity/boost convention. Ordinary split and checkpoint events carry the horizontal speed of their captured crossing velocity, so a later collision or failure cannot rewrite those gate observations. Portal checkpoints carry the explicit arrival speed.

Nonfatal collision events and trigger events remain batched within a tick: for example, a bounce event may appear before an earlier checkpoint in the event array. Consumers must not interpret that array as sub-tick chronological ordering. Gate events retain their own path order, replay records the deterministic tick-level sequence, and the inspection trace supplies exact contact and trigger times. Movement feedback uses explicit event priorities. No global event reorder was introduced.

## Checkpoints before a fatal collision

A checkpoint or split crossed before a later void surface, crush, contact-manifold budget failure or kinematic speed overrun must survive. Version 3 recovered inline during collision and skipped the entire trigger pass, losing those earlier observations.

Version 4 retains one bounded pending recovery at the impact. The collision path stops there, its earlier checkpoint/split/boost prefix is processed, and the failure event and recovery then occur. The original invalid reason remains explicit. A checkpoint saves the actual segment position and velocity, together with the current view; it does not inherit a later contact response or an end-of-tick booster kick.

The second gravity half-step and deferred boost belong to the failed source state. Recovery restores the exact saved checkpoint or original spawn afterward. **No residual gravity, movement or boost is applied to the recovered state.** Its full 0.35-second portal cooldown starts there, matching volume-void recovery. This intentionally removes the previous inline-recovery quirk that applied a second gravity half-step and cooldown decrement after the reset. Recoveries remain assisted and retain elapsed tick time.

The prefix tests cover a checkpoint before a void surface, closing crusher, kinematic overrun and thirteen-plane manifold-budget failure. They also cover void before a checkpoint, exact-time fatal ties, earlier boost occupancy, and the absence of later source observations. Motion-budget rejection at tick start remains a separate explicit work-budget rule.

## Compatibility evidence and limits

Before editing the solver, `tools/capture-v3-reference.mjs` froze **62 ordinary-input witnesses across the original 23-course candidate**, including all 31 authored routes at both rates. The fixture records exact compact input runs, source/document/compiled hashes and authoritative snapshots. The capture tool refuses to regenerate that historical fixture under a different movement identity.

Applying those exact inputs to v4, without extending or adapting them, still finishes all 62 runs clean on the same finish tick. Sixty-one event timelines retain the same event IDs/types/ticks; Cathedral at 66 Hz reaches one checkpoint one tick earlier. Four runs have an observed pre-finish state change: Vegetable Foundry and Cathedral at both rates, where the retained portal prefix excludes a later contact. The largest sampled pre-finish position change is approximately **6.076 units** and velocity change **19.279 u/s**. The largest sampled position difference including the newly truncated finish endpoint is approximately **30.158 units**.

These are intentional state changes under a new physics identity. They are separate from the tiny cross-engine floating-point residues already documented for replay. `tools/movement-v3-v4.mjs` retains the full [migration comparison](evidence/movement-v3-v4-comparison.json). Current-version controller witnesses separately confirm clean route completion; neither check makes a v3 PB or replay compatible with v4.

All **34 preserved Laboratory fixture/rate endpoint hashes** remain exact under v4, so their historical fixture file was retained. The new boundary cases extend coverage beyond those fixtures. Strict replay verification, state/ghost fingerprints, and input integrity tolerances are unchanged.

The 13 focused groups in `simulation-boundaries.test.mjs` run both rates alongside the existing 41 simulation groups. They establish behavior in these numerical specimens. Cloud qualification still does not establish owner-device latency, physical mouse response, subjective surf feel or real Firefox GPU behavior. The candidate remains Draft/HOLD for owner desktop-browser evaluation.

## Observed terminal-scan cost

`COST_REFERENCE_VERSION=3 node tools/movement-cost-comparison.mjs` compares the preserved v3 source with v4. Reference core hashes must match the frozen v3 fixture. Both versions use the same geometry, reference-recorded ordinary input stream and reset schedule. Three alternating passes run 4,000 ticks each, excluding the first 200 ticks from timing. Only `step()` is timed; initialization, input lookup, resets and assertions sit outside that interval. Trace capture and rendering are disabled.

| Specimen | Rate | v3 p50 / p95 / max | v4 p50 / p95 / max |
| --- | ---: | ---: | ---: |
| 64-stage stress map | 66 Hz | 0.2426 / 0.4128 / 5.4507 ms | 0.3050 / 0.6043 / 4.5721 ms |
| 64-stage stress map | 100 Hz | 0.2382 / 0.3896 / 4.2653 ms | 0.2973 / 0.4943 / 3.0143 ms |
| Canyon | 66 Hz | 0.0172 / 0.0233 / 1.2869 ms | 0.0196 / 0.0380 / 0.8889 ms |
| Canyon | 100 Hz | 0.0165 / 0.0360 / 1.8590 ms | 0.0183 / 0.0379 / 3.1220 ms |
| Switchyard | 66 Hz | 0.0643 / 0.1238 / 2.1100 ms | 0.0754 / 0.1444 / 1.0796 ms |
| Switchyard | 100 Hz | 0.0656 / 0.1150 / 2.6945 ms | 0.0753 / 0.1650 / 4.2992 ms |

The stress map contains 384 compiled objects, 4,096 triangles, 16 moving objects and 64 terminal volumes. Switchyard contains 77 objects, 576 triangles and nine terminals, including eight portals. Canyon supplies a small ordinary course with one terminal. Average broadphase candidates per tick were approximately 31–33, 4.7–5.1 and 3.6–3.7 respectively; peak contact-plane counts were two, one and one. All measured states stayed finite and valid with zero falls, and each version reproduced its final state across its three passes.

The new terminal scan has a measurable cost. Observed p95 increases range from approximately 5% to 63% in these specimens, or 0.002–0.191 ms in absolute step time. These are cloud Node observations on an AMD EPYC 9V74 host using Node 24.22.3, with JIT, garbage collection and host scheduling included. They are not a browser frame-time prediction or an owner-device acceptance threshold. The full [cost report](evidence/movement-cost-v3-v4.json) retains each pass, workload counts, source hashes and host information.
