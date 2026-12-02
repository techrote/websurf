# Kinematic phase and velocity research

This research measures the current deterministic kinematic approximation and its explicit work limits. It does not change v4 physics or promote a finer subdivision setting into ordinary play. The runner and raw reports were reconstructed and regenerated after the executor reset; the data below comes from the recovered source, not from a recreated historical report.

## Method

Run `node tools/kinematic-matrix.mjs` and `node tools/kinematic-budget-reproduction.mjs` from the repository root. They need Node only and finish in a few seconds in this cloud environment.

The matrix uses eight initialized scenes: a translating carrier, rotating carrier, thin rotating bar, rotating ramp, oscillating ramp, bar followed by a portal, moving portal, and a deliberate motion-budget boundary. Each has eight starting phases, four requested speeds (0, 650, 1800 and 3500 u/s), and both supported gameplay rates. That produces **512 cases**. Each observes at most one second and stops at the first invalid state, recovery or finish.

These are explicit initialized research states, separate from ordinary-input course completion witnesses. For carriers, requested speed is relative to the carrier at initialization and its point velocity is added. For the other scenes it sets the initial world approach component. Eight carrier initializations exceed a component limit before simulation clamps them; the report flags those cases. The speed axis is therefore called `requestedSpeed`, not a universal relative approach speed.

Each result records actual first-contact time and normal, incoming/body/outgoing velocity, relative normal and tangential speed, contact object order, event timeline, observed window, final state, candidate/contact/plane/slice peaks, trace omissions, and hashes. Carrier ground-to-air transitions record the maximum horizontal velocity drift during the following uninterrupted contact-free, boost-free air interval.

Twenty-four selected cases also run against two temporary reference copies of the same source. Fixed tick rate, input, friction, gravity halves, trigger ordering and collision responses remain unchanged. Only motion subdivision and observation capacity change:

| Version | Maximum angular slice | Translation chord-error setting | Slice cap |
| --- | --- | --- | --- |
| Production v4 | 2 degrees | 0.25 units | 8 |
| Fine A research copy | 0.125 degrees | 0.001 units | 256 |
| Fine B research copy | 0.0625 degrees | 0.00025 units | 512 |

The references raise contact/segment/trigger trace capacities to 4096 for observation. Their source hashes and explicit experimental physics identities are recorded. They are removed after the run and are never imported by the application. Fine B is not designated ground truth. A fine-to-finer residual is reported alongside the production difference; a topology or rejection difference is retained rather than hidden behind a position tolerance.

## Observed production outcomes

| Outcome in the finite observation window | Cases |
| --- | ---: |
| Contact observed without rejection | 142 |
| No contact observed | 80 |
| Portal handoff without rejection | 88 |
| Explicit rejection | 202 |

The 202 rejections comprise 128 collision-budget cases, 40 kinematic-speed-limit cases, 32 motion-budget cases and two later solid-penetration cases. These intentionally aggressive states are not a random sample of gameplay, so these counts are not a course reliability percentage. No case is relabeled clean to make the matrix appear successful.

All 128 observed carrier-release windows retained horizontal velocity exactly during their uninterrupted air intervals. There were no trace omissions and no recorded source contacts after a selected terminal crossing. Selected production reruns matched exactly. Those results establish the measured behavior of these windows, not every possible carrier transition.

Fourteen of the 24 reference comparisons retain the same observed event/contact topology. The other ten have explicit production rejections: eight contact-budget, one motion-budget and one speed-limit. Numerical differences are not silently ignored in the fourteen comparable cases. For example:

| Scene, phase and requested speed | Rate | Production → Fine A final position difference | Fine A → Fine B difference |
| --- | ---: | ---: | ---: |
| Moving portal, 0.125, 1800 u/s | 66 Hz | 0.077903 units | 0.000559 units |
| Moving portal, 0.125, 1800 u/s | 100 Hz | 0.046405 units | 0.000400 units |
| Rotating bar, 0.375, 3500 u/s | 66 Hz | 0.043834 units | 0.000043 units |
| Rotating bar, 0.375, 3500 u/s | 100 Hz | 0.056904 units | 0.000185 units |

These measurements explain approximation sensitivity; they are not acceptance thresholds or a promise that every finer reference converges. The report also preserves comparisons whose production trajectory stops earlier, without presenting unequal-duration endpoints as a comparable final error.

## A concrete rotating-contact boundary

The named reproduction retains the last three full ticks plus local-frame sweep calculations. In `bar-before-portal`, 100 Hz, phase 0.375 and requested speed 650 u/s, the player starts tick 76 **outside** the padded bar by approximately 0.001469 units. The local endpoint chord predicts an impact at 0.7500593 seconds. At that predicted instant the actual rotating face is still outside and instantaneous relative normal velocity is separating, approximately +0.89360 u/s. The current separating-contact filter rejects the chord candidate.

The rotating face curves back into the player later in that same slice. The first slice ends about 0.122408 units inside; tick 76 ends about 0.517562 units inside. At the beginning of tick 77, overlap resolution explicitly marks `solid-penetration`. This is a later rotating-contact approximation failure, **not an overlapping imported spawn**. The phase 0.875 counterpart has the same observed rejection class.

The corresponding 66 Hz case reaches the finite contact budget at tick 50. A separate thin-bar case (phase 0.125, speed 1800 u/s) reaches it at tick 46 at 66 Hz and tick 70 at 100 Hz. Multiple progressively later impacts can consume a slice's twelve iterations while contact positions remain just outside the actual face. Raising limits alone would not explain or correct the local chord/instantaneous-velocity mismatch.

No physics repair is folded into this research. A future change needs its own bounded collision proposal, regression, course/replay comparison and physics identity decision. The current candidate retains explicit rejection reasons and the known clean catalog witnesses; static terminal pruning changes none of these motion outcomes.

## Evidence and interpretation

`docs/evidence/kinematic-matrix-v4.json` contains the full matrix and reference comparisons; the matching CSV provides the flat production observations for analysis. `docs/evidence/kinematic-budget-reproduction-v4.json` preserves exact local-frame endpoints, candidate normals, separating-filter values and actual box gaps for the named boundary cases.

This is cloud numerical evidence. It does not establish owner-device latency, physical mouse feel, subjective contact quality, or Firefox GPU behavior. Cross-engine strict replay portability remains unpromised; each runtime must verify replay against its own authoritative simulation.
