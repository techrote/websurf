# Investigating a surf line

The [Physics Laboratory](../lab.html) records the actual gameplay simulation and exposes its collision responses. It is an investigation tool for geometry and movement behavior. A clean graph or repeatable trajectory does not establish subjective surf feel or owner-device latency.

## A useful first session

Choose **Matched taper & bank**, then **Record all**. This creates five seconds of input-driven simulation using two physically joined Workshop primitives. The recording preserves every tick independently. Select a point on the trajectory or move **Inspect tick** to review the state at that time.

Use **Event →** to move between discrete events and contact transitions. At a collision tick, choose a contact in **Contact at this tick**. The orange arrow follows its normal. The panel shows incoming and outgoing velocity, the surface velocity, and normal/tangential components relative to the surface. Incoming and outgoing vectors are captured inside the collision solver; the final tick velocity can differ because the second gravity half-step runs afterward.

Switch from **Top** to **Side** or **Isometric** to understand height and ramp orientation. Drag to pan, use the mouse wheel to zoom, or choose **Focus inspected tick**. **Fit path & geometry** restores a complete view. **Follow inspected tick** centers each selected snapshot without changing the simulation.

Scrubbing is inspection. It does not rewind the live simulation or introduce a new input path. While a recording still has time remaining, **Run** and **Single tick** continue from its newest state. At the selected duration the recording stops; **Reset** creates a fresh deterministic fixture.

## Presets that reveal specific behavior

| Preset | What to inspect |
| --- | --- |
| Reference ramp entry | The first surface normal and the tangent retained during impact. |
| 3,500 u/s seam crossing | Contact across separately authored finite faces at the component speed limit. |
| Matched taper & bank | Changing width, slope, bank and grade across a real Workshop join. |
| Walk, then leave a carrier | Ground control relative to a translating platform, followed by a timed jump. |
| Release from a turntable | Tangential surface velocity and the free airborne line after departure. |
| Bounce with jump held | Immediate airborne release; jump input does not replace the bounce impulse. |
| Checkpoint before a void | The saved crossing occurs before the later same-tick hazard endpoint. This intentionally hostile arrangement can still require a restart. |
| Portal / booster overlap | Booster occupancy ends when the source path transitions through the portal. |
| Support ends at the edge | Release after the finite support face ends, with no invisible extension. |

The experiment selector also retains curved/banked ribbons, ordinary boost and teleport policy investigations, ground friction and jumping, vertical platform motion, a rotating obstacle, and explicit LAB gravity. The independent air-strafe primitive exposes acceleration, uncapped wish speed and the projected speed cap separately.

## Comparing 66 and 100 Hz

**Compare 66 / 100 Hz** runs the same selected policy and parameters at both rates. It leaves the current inspection recording intact. The purple path and speed curve show the other rate; the table reports both endpoint states and contact totals.

The distance plot uses exact shared tick boundaries every half second: tick 33 at 66 Hz and tick 50 at 100 Hz, then their integer multiples. It does not interpolate a third trajectory. Endpoint sample times are reported explicitly when a chosen duration does not fall exactly on both rates.

Timed fixture actions use elapsed seconds and round to the nearest supported tick. For example, the ground-jump fixture targets 0.18 seconds: tick 12 at 66 Hz is approximately 0.181818 seconds, while tick 18 at 100 Hz is 0.18 seconds. The event-delta list reports that difference rather than treating two identical tick numbers as identical elapsed time.

Different rates can produce different surface contacts, speed and position. The comparison records these differences; it does not assert equivalence. Competitive and replay identities continue to include the tick rate and physics version.

## Saving an investigation

**Save scenario** exports a small JSON document containing the movement identity, experiment, input policy, duration and all parameters. **Share link** places the same document in a URL fragment, so a static-hosted copy can reconstruct it without a backend. Loading it creates the initial fixture; choose **Run** or **Record all** to reproduce the investigation.

Scenario loading validates the complete document before replacing anything. Unknown fields, non-finite or out-of-range numbers, unsupported rates and mismatched physics identities are rejected. Files are limited to 16 KiB. Fractional parameter values survive roundtrips exactly even when they lie between the ordinary slider steps.

**Trajectory CSV** includes every recorded tick, position, velocity, contact normal, wish vector, actual input axes/view, speed gain, surface state, collision workload and policy parameters. **Contacts CSV** emits one row per captured impact, including its precise solver time, normal, incoming/outgoing velocity, moving-surface velocity and response. Both exports identify the physics version and rate.

## Reading the limits honestly

The player uses the game's support-point convention: ramp contact sweeps a point 16 units below the camera reference against finite upper-face triangles. It is not a general rigid body or an edge-swept capsule. Dynamic collision samples bounded relative-motion slices. The Laboratory shows the implementation's actual result; it does not hide its approximation.

Recordings stop at 30 seconds. Contact inspection retains at most 256 contacts, 128 swept segments and 256 trigger crossings per tick. If those inspection limits are exceeded, omitted-record counts appear explicitly; authoritative movement continues unchanged. Ordinary gameplay and replay verification do not allocate this trace history.

Local Chromium 141 and Firefox 142 Canvas2D qualification under movement version 3 is recorded in [laboratory-browser.json](evidence/laboratory-browser.json). Both engines passed all 18 modes, timeline/contact inspection, spatial manipulation, CSV downloads, scenario roundtrips and invalid-import preservation with GPU acceleration disabled. Firefox Canvas2D/module success does not establish physical Firefox WebGL behavior. Owner desktop-browser evaluation remains necessary for adhesion, seams, mouse response, speed readability and stutters.
