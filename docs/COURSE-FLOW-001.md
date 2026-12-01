# SURF-COURSE-FLOW-001 — physical continuity, first wave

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

No portals are compiled for these three. All use standard course schema and the same v4 movement kernel. Qualification must demonstrate actual contacts, splits and no portals through both rates; owner physical acceptance remains required. Further archive replacements (especially branching Switchyard / Tenfold Junction and machinery maps) are outstanding.

## Qualification

Run npm test and npm run test:witnesses. Node tests audit the exact compiled catalog, check finite route inventory and archive classification, and enforce portal-free new lines. The existing full-catalog witnesses automatically include the new routes; do not weaken prior tests or claim human playability from their outcome. Run real browser/render qualification and exact-package evaluation before any promotion. No automatic merge.
