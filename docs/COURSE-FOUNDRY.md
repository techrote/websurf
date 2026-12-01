# Course Foundry — SURF-RENAISSANCE-001

The Foundry edits the same bounded documents used by gameplay, the compiler and the movement laboratory. Its output is static JSON. No account, server, mesh-upload pipeline or general-purpose physics engine is involved.

## Course portfolio

The original nine courses retain their numeric catalog indices. Training Ridge, Canyon and Velocity still use physical gaps rather than added teleport links. The six original authored layouts remain available as templates.

| New course | Intended identity | Main geometry | Route structure | Disposition |
| --- | --- | --- | --- | --- |
| Glass River | Broad flowing descent | Four long ribbons; three physical gaps | Linear with recovery checkpoints | PROMOTE candidate |
| Cathedral | Large vertical chambers | Long ramps, banked ribbons and a gentle wave | Five linked chambers | PROMOTE candidate |
| Switchyard | Risk/reward route choice | Wide outer lines and narrow boosted express lines | Two branches and reconvergences | PROMOTE candidate |
| Momentum Garden | Momentum through terraces | Ribbons, a wave and a final physical transfer | Upper/lower branch | PROMOTE candidate |
| Helix | Sustained tangent control | Four descending banked arcs | Linked arcs with clear arrival tangent | CANDIDATE technical |
| Needle | Precision and controlled arrivals | Narrow curved faces | Five precision stages | CANDIDATE technical |
| Foundry II | Readable timed machinery | Static main ramps with sliding/rotating obstacles | Four stages; moving recovery lift and booster | CANDIDATE machinery |
| Tidal Bowl | Cross-section and gravity research | Genuine U-shaped cross sections | Three stages; bounded low-gravity zone | LAB |
| Pendulum | Moving surf surface research | Waves plus oscillating/rotating side ramps | Static main route; optional moving lines | LAB |

These are authored difficulty intentions, not measured human skill ratings. Speed, precision, transfer complexity, route complexity and recovery generosity are stored as five-point authoring dimensions. A cloud input controller can establish a completion witness; it cannot establish human feel, readability at owner-device latency or subjective difficulty. All content remains Draft/HOLD pending physical browser assessment.

## Editing loop

1. Choose a course template. Template changes remain undoable.
2. Click a ramp to select its stage. Click an authored object to select it; Shift-click objects to form a group.
3. Use **W / E / R** for move, rotate or scale. **Q** returns to selection/orbit. The viewport provides colored axis handles and optional X/Y/Z constraints. Width, slope, bend and bank handles operate on the selected geometry directly.
4. Keep precise values in the inspector. Grid and angle snaps are independently adjustable, including zero for unsnapped changes.
5. **F** frames the selection. Orbit, top, front and side views share the same editable scene. Drag to orbit, right-drag to pan, and scroll to zoom.
6. Use the link tool to select a source stage and click a destination. Physical links describe topology without introducing a teleport. Teleport links expose arrival velocity policy.
7. Save or playtest. The game reads `websurf-workshop`; returning to the Foundry restores that draft. A failed import leaves the current document and undo history untouched.

A transform preview is validated before it becomes visible. Pointer release commits one whole-document history item; Escape or pointer cancellation restores the previous state. Stage deletion repairs all affected link indices. Duplicated objects receive independent IDs and independent nested motion data. History is bounded to 80 transactions.

## Parametric geometry

Every surface has rendering, collision triangles, numeric editing, direct manipulation, validation and JSON serialization. All surface kinds compile to the same explicit triangle contact representation.

| Primitive | Parameters | Geometry |
| --- | --- | --- |
| Ramp | length, width, slope, bend, bank, drop | Existing signed surf face; linear or segmented |
| Ribbon | bend, bank, drop, segments | Longitudinal sine bend with independently banked cross section |
| Helix | arc length, signed curve angle, drop, bank | Circular centerline with a tangent-following cross section |
| Wave | wave height, frequency, bend, bank, drop | Bounded longitudinal vertical modulation |
| Bowl | width, slope, bend, bank, drop | Quadratic U cross section, subdivided across and along the face |

A stage has two signed faces. Positive and negative width/slope form opposite sides without duplicating movement code. A single authored surface object has one face and can be combined with other objects. The helix validator rejects an inner radius tight enough to fold the surface through its center. Triangles are generated in deterministic order and serialized-zero values are canonicalized.

The editor uses local pinned Three.js only for rendering. Geometry creation and validation have no renderer dependency.

## Version 2 document

Version 1 documents continue to load. Normalization produces version 2 and adds defaults without silently changing the six existing stage-array layouts.

The stage array remains:

```text
[x, y, z, yawDegrees, length, width, slope, outgoingStageIndices]
```

A document contains `version`, `name`, `theme`, `mode`, `launch`, `stages`, `stageProperties` and `objects`. Optional `spawn`, `yaw` and `killY` provide explicit evaluation/reference starts. Course ID and descriptive metadata travel with the map.

`stageProperties[i]` can specify `shape`, `bend`, `bank`, `curve`, `drop`, `waveHeight`, `frequency`, `segments`, `surface`, `scenery`, `boosters`, `ceiling`, `split`, `checkpoint`, `linkMode`, `velocityPolicy` and `finishDepth`. Unknown stage-property keys are rejected so an imported profile cannot override its stage's authoritative coordinates or dimensions.

Authored object kinds are ramp/ribbon/helix/wave/bowl, wall/floor/ceiling, booster, teleport, checkpoint, split, void and gravity. Physical surface behavior is one of surf, ice, grip or bounce. Gravity volumes require explicit `mode: "lab"` and carry `gravityScale` from 0.1 to 2.

Every compiled object has a stable ID. Stage splits use `stage:N:split`; checkpoints use `stage:N:checkpoint`; authored objects use `object:<authored-id>` or a stable index fallback. Branch splits are route-specific: the compiler declares `splitPolicy: "route"` instead of pretending all branches form one mandatory ordered sequence.

## Kinematic motion

The shared motion descriptor is:

```json
{
  "type": "oscillate",
  "axis": [1, 0, 0],
  "amplitude": 300,
  "period": 6,
  "phase": 0,
  "rotation": 12
}
```

Period is seconds, phase is cycles and rotation is degrees. For `u = t / period + phase`, translation is the normalized axis times `amplitude × sin(2πu)`. Oscillation rotates by `rotation × sin(2πu)`; continuous rotation rotates by `rotation × u`. Ramp pivots are their authored origin. Boxes use their center. The editor and game import the simulation's `sampleMotion` function, so visualization does not invent a second motion model.

Bounds are amplitude 0–1500, period 0.5–120 seconds and rotation ±360 degrees. Diagnostics additionally flag linear speeds above 2000 units/second and angular speeds above the 66 Hz motion-slice budget. The validity limits guarantee finite, bounded authored data; they do not promise every permitted extreme is a sensible obstacle.

Teleport velocity policy is explicit: align to destination, preserve world velocity, rotate by the portal orientation difference, or reset to launch speed. Existing maps default to align.

## Validation and limits

The retained limits are 64 stages and 128 authored objects. A new 12,000 collision-triangle budget prevents an apparently small parametric document from expanding into an excessive mesh. JSON imports are limited to 750 KB. These are bounded engineering limits, not claims that every limit-sized map will meet an owner's frame budget.

Errors include malformed stage dimensions, invalid links, unreachable stages, multiple or missing finish stages, stages with no finish route, nonfinite coordinates, invalid surface/motion values, duplicate object IDs, LAB-only features in standard courses, degenerate triangles and excessive complexity.

Warnings include spawn overlap, a finish center inside a solid, teleport arrival inside a solid, large physical gaps, an uphill physical destination, narrow precision lines, dense geometry and excessive moving-collider demand. Overlap diagnostics use oriented solid boxes. They are design hints, not full navigability or human-completion proofs.

## Seeded generation and mutation

`generateCourse(seed, {count, technical, branch})` creates a bounded descent/turn/transfer grammar with optional branch and reconvergence. The generator chooses coherent widths, slopes, bends and arrival routes, then emits the normal schema. It records its seed and version. It does not claim human completion.

`mutateCourse(document, seed, strength)` conservatively changes length, width, slope, bend and bank. It preserves route topology and authored machinery, constrains helix inner radius, and records parent identity and seed. Explicit reference spawns are cleared so entry placement follows the changed geometry. Both operations are undoable in the Workshop.

## Reproducible checks

- `node scene.test.mjs` preserves original compiler expectations.
- `node foundry.test.mjs` checks the 18-course portfolio, deterministic compilation/serialization, unique IDs, geometric and schema bounds, 100 generation/mutation seeds, invalid-import foundations, atomic history, duplication and link-index repair.
- `node tests/workshop-browser.mjs` runs actual Chromium interactions for every template, editing, undo/redo, objects and motion, malformed import, viewport drag/cancel, save/reload, responsive layout and playtest navigation. Screenshots are written under `artifacts/`.

Cloud rendering and automated input witnesses are engineering evidence. Firefox on the owner's GPU, physical mouse response and subjective surf feel remain separate owner acceptance gates.
