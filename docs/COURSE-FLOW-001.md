# SURF-COURSE-FLOW-001 — physical continuity, waves 1–2

## Owner direction

Owner physical feedback on the exact 25-course Renaissance candidate: repetitive portal-per-ramp courses are boring; teleports should be exceptional, never routine. The default game experience should reward retained momentum, approach reading, continuous turning and actual transfers.

## Baseline: fecce64fce3db

The compiler emits stage portal volumes for linked stages unless their linkMode is explicitly physical. Do not globally change this legacy interpretation: imported maps, fixtures, PBs and replays depend on it.

Historical 66 Hz witness inventory from docs/evidence/course-movement-witnesses.json (also tested at 100 Hz in the previous qualified candidate):
- 25 courses / 33 routes; 14 courses require portals along all demonstrated routes; 11 have no portal crossings.
- Portal-free: Training Ridge, Canyon, Velocity, Glass River, Loom, Spiral Atrium, Braid Junction, Counterweight, Springwell LAB, Meridian Observatory and Spillway.
- Portal chains: Tenfold Junction (2), River Terraces (2), Garden Descent (3), Machine Drop (2), Fruit Chambers (2), Vegetable Foundry (3), Cathedral (4), Switchyard (4), Helix (3), Needle (4), Foundry II (3), Tidal Bowl LAB (2), Pendulum LAB (2).
- Mixed: Momentum Garden (2 portal transitions, then a physical transition).

The new compiled audit reports linked portal objects, exact matched seams, other physical transfers, route portal density, longest consecutive portal chain, authored ramp lengths and physical gap distances. Standalone portal volumes are separately counted; their necessity cannot be proven by stage topology. Cyclic/truncated routes are explicitly partial. These are topology/geometry facts, not proof of a satisfying or even reachable line.

## M0 catalogue and design

Original course documents and indices 0–24 are unchanged. UI-only archive classification excludes portal-dependent stock maps from the recommended physical group and featured flag; all remain accessible. Course Collection has portal-free and archive filters. The Workshop warns about portal chains and density without rejecting historical/custom documents. The existing physical course generator remains unchanged. Terminal-stage authoring defaults to physical when unspecified; the existing portal link mode remains explicit and old linked stages retain their interpretation.

Three independent-ID redesigns append at indices 25–27:
- River Terraces · Flow: connected banked valley turns, widened receiver, physical terrace flight, recovery ledge.
- Cathedral · Flow: broad entrance, curved vault, transept transfer, turning choir, outboard buttresses, broad sanctuary.
- Needle · Flow: gradually narrowing and widening continuously joined faces, alternating turns/banking. Narrowest face is still physically connected.

No portals are compiled for these three. All use standard course schema and the same v4 movement kernel. Qualification must demonstrate actual contacts, splits and no portals through both rates; owner physical acceptance remains required. Further archive replacements remain outstanding; the next section records the second wave.

## M1 — physical branching and machinery

The owner selected Switchyard, Tenfold Junction and Foundry II as the next wave. They append at indices 28–30, leaving all earlier course documents and IDs intact. Switchyard uses two independent physical forks and four routes; its shallow exchange allows changing sides. Tenfold contains ten stages and two two-stage viaducts followed by a shared five-stage architectural descent. Foundry II contains five sections, one open airborne gap and four kinematic colliders (feed gate, press head, rotor and lift). All normal transitions are physical and no portals are compiled. A route-specific ordinary-input example can select the approach face at a junction; this changes controller guidance only, not the physics or player input contract. The broader existing example catalog now includes six redesigns and ten additional finite routes (36 example/rate combinations total). This is not human playability or owner visual acceptance.

## Qualification

Run npm test and npm run test:witnesses. Node tests audit the exact compiled catalog, check finite route inventory and archive classification, and enforce portal-free new lines. The existing full-catalog witnesses automatically include the new routes; do not weaken prior tests or claim human playability from their outcome. Run real browser/render qualification and exact-package evaluation before any promotion. No automatic merge.

Prepublication development experiment: exact candidate documents and the repository's movement functions executed in an isolated JavaScript runtime via a lightweight named-module adapter. All fourteen route/rate combinations completed, contacted every authored stage, crossed the corresponding splits, and used zero teleports with no falls or invalidation. This experiment is not the official Node/Chromium/Firefox or exact-package CI run. Tick counts:

| Course | Route | Hz | Ticks |
|---|---|---:|---:|
| switchyard-flow | Freight → high freight | 66 | 1278 |
| switchyard-flow | Freight → high freight | 100 | 1012 |
| switchyard-flow | Freight → needle | 66 | 2134 |
| switchyard-flow | Freight → needle | 100 | 1345 |
| switchyard-flow | Express → high freight | 66 | 1015 |
| switchyard-flow | Express → high freight | 100 | 1116 |
| switchyard-flow | Express → needle | 66 | 1254 |
| switchyard-flow | Express → needle | 100 | 1030 |
| tenfold-junction-flow | Outer viaduct | 66 | 575 |
| tenfold-junction-flow | Outer viaduct | 100 | 874 |
| tenfold-junction-flow | Express viaduct | 66 | 617 |
| tenfold-junction-flow | Express viaduct | 100 | 910 |
| foundry-ii-flow | Industrial descent | 66 | 466 |
| foundry-ii-flow | Industrial descent | 100 | 695 |

## M2 — downhill canyon adventures

Owner requested much longer downhill canyon-themed maps. Three independent-ID expeditions append after M1, using ordinary schema geometry and unchanged stock physics. Redstone Gorge: 55,478 ramp units, 13 stages, 12 seams. Verdant Watershed: 54,578 ramp units, 13 stages, nine seams and three airborne gaps. The Long Rift: 70,017 ramp units, 18 stages, 17 seams. Standard portal-free geometry, broad switchbacks, changing profiles, named sections, recovery checkpoints and outboard physical strata. Prepublication JavaScript movement-kernel experiments on these geometric layouts completed all six route/rate combinations without a fall, invalidation or portal, contacting each intended stage and split. Those trials used a named-module adapter, not official CI. The final candidate still requires full Node/browser qualification.

M1 Node and Chromium passed; Firefox failed a Switchyard example at 66 Hz. M2 retries a bounded alternate ordinary-input guide only when fresh generation fails, never for failed exact verification or cancellation. All original physical-stage, split and replay checks remain. Cross-engine closure is pending CI.

Presentation: per-course sandstone, river-green and twilight skies, fog/background palettes and bounded layered mesa silhouettes outside the existing world bounds. These distant visuals remain decorative, while nearby authored cliff strata are actual collision geometry. Existing six themes retain their behavior. Added deterministic silhouette bounds tests; physical rendering/owner assessment pending.
