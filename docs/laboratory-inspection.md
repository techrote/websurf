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

## Measuring heading and launch speed

**Heading × launch speed** runs a bounded 5 × 5 grid twice, once at each supported tick rate. Choose **Ramp entry**, **Finite edge release**, or **Matched taper & bank**. The speed bounds produce five evenly spaced launch speeds; the heading spread produces five horizontal directions around downstream. Each cell uses the same actual fixture and movement solver as the trajectory inspector.

Heading changes the initial horizontal velocity and view direction. Vertical launch velocity stays unchanged. Negative angles point toward the ridge and positive angles point toward the lower edge of the starting face. This is separate from **Wish angle**, which controls movement input. **Coast · no movement inputs** isolates the launch and contact response. **Fixture steering** uses that experiment's ordinary scripted controls. The ramp angle and, for the matched transfer, bank parameter come from the main controls; the grid records their values so later edits cannot relabel an old result.

Start with **Finite edge release**, a two-second window, speeds **350–1550 u/s**, and headings **−30° to +30°**. At 950 u/s and zero heading, the player contacts the finite face and reaches its end. At +30°, the player can cross the same downstream plane without contacting the ramp. Both cells say whether contact occurred. Select either to reproduce its full trajectory, then inspect the first impact or the observed exit tick. Keyboard focus and Enter activate the same cell action.

The percentage is horizontal speed divided by launch speed. It samples the actual swept segment at the first downstream exit-plane crossing, or the final observation tick when no crossing was observed. Gravity and steering can increase it above 100%. It is not an energy-conservation score, a difficulty rating, or proof of a completed surf line. First-contact details separately report tangential speed before and after the collision, relative to the surface.

| Outcome | What was actually observed |
| --- | --- |
| Exit plane crossed | The swept path crossed the downstream section inside its authored width, with the support point at or above the section's surface height. This can happen while airborne; the separate contact label remains essential. |
| Exit outside width | The path crossed that plane beyond the finite surface width. |
| Below exit profile | The path crossed within the width but below the final cross-section profile. |
| Contact in window | At least one ramp impact occurred; no downstream crossing was observed during the selected time. |
| No contact in window | Neither ramp contact nor a downstream crossing was observed during that time. |
| Recovered, Invalid, or Trace capped | The observation encountered that explicit condition. It does not silently become a successful transfer. |

The window is finite: one, two, three, or five seconds in the interface. A slow line that has not reached the exit is still an unfinished observation. The model accepts at most five speeds, five headings and both rates, for a maximum of 50 cells and 25,000 fixed ticks. It yields cooperatively after 32 ticks or when a batch has used eight milliseconds; an individual simulation step is not preempted. Starting a valid sweep pauses any live inspector recording. Cancel retains only fully measured cells, and restarting discards stale callbacks from the previous job.

**Export completed cells CSV** includes the observed outcome, first-contact time and normal, tangential speeds, exit clearance, speed ratio and its sampling location, falls, trace omissions, and the complete scenario JSON for each cell. Completed/planned counts and a cancellation flag distinguish a partial grid from a complete one. The grid retains compact observations rather than 50 full trajectory histories. Selecting a cell reruns its exact scenario and checks the final state before loading its trajectory into the inspector.

## Saving an investigation

**Save scenario** exports a small JSON document containing the movement identity, experiment, input policy, duration and all parameters. **Share link** places the same document in a URL fragment, so a static-hosted copy can reconstruct it without a backend. Loading it creates the initial fixture; choose **Run** or **Record all** to reproduce the investigation.

Scenario loading validates the complete document before replacing anything. Unknown fields, non-finite or out-of-range numbers, unsupported rates and mismatched physics identities are rejected. Files are limited to 16 KiB. Fractional parameter values survive roundtrips exactly even when they lie between the ordinary slider steps.

**Trajectory CSV** includes every recorded tick, position, velocity, contact normal, wish vector, actual input axes/view, speed gain, surface state, collision workload and policy parameters, including the independent entry heading. **Contacts CSV** emits one row per captured impact, including its precise solver time, normal, incoming/outgoing velocity, moving-surface velocity and response. Both exports identify the physics version and rate.

## Reading the limits honestly

The player uses the game's support-point convention: ramp contact sweeps a point 16 units below the camera reference against finite upper-face triangles. It is not a general rigid body or an edge-swept capsule. Dynamic collision samples bounded relative-motion slices. The Laboratory shows the implementation's actual result; it does not hide its approximation.

Recordings stop at 30 seconds. Contact inspection retains at most 256 contacts, 128 swept segments and 256 trigger crossings per tick. If those inspection limits are exceeded, omitted-record counts appear explicitly; authoritative movement continues unchanged. Ordinary gameplay and replay verification do not allocate this trace history.

Local Chromium 141 and Firefox 142 Canvas2D qualification under movement version 4 is recorded in [laboratory-browser.json](evidence/laboratory-browser.json). Both engines passed all 18 modes, timeline/contact inspection, spatial manipulation, CSV downloads, scenario roundtrips and invalid-import preservation with GPU acceleration disabled. The sweep gate also completed all 50 cells, cancelled a partial grid, restarted without stale results, parsed both CSV forms, reproduced contact and air-only cells, rejected invalid axes without losing the existing grid, and checked a 480-pixel page width. The historical sweep image was not retained through the executor reset. The [current Laboratory browser gate in the online repository](https://github.com/techrote/websurf/blob/renaissance/surf-renaissance-001/lab-browser.test.mjs) reproducibly captures the finite-edge sweep as `docs/evidence/laboratory-sweep-chromium.png`; CI includes that newly generated capture in its `numerical-and-lab-evidence` artifact alongside the run's report and source provenance.

The heading feature leaves all 34 preserved zero-heading fixture/rate state hashes unchanged. That protects the existing experiment setup; it does not claim that different headings or tick rates produce identical movement. Firefox Canvas2D/module success does not establish physical Firefox WebGL behavior. Owner desktop-browser evaluation remains necessary for adhesion, seams, mouse response, speed readability and stutters.
