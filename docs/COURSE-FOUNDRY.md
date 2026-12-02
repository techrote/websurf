# Course Foundry — SURF-RENAISSANCE-001

The Foundry edits the same bounded documents used by gameplay, the compiler and the movement laboratory. Its output is static JSON. No account, server, mesh-upload pipeline or general-purpose physics engine is involved.

## Course portfolio

The original nine courses retain catalog indices 0–8: **Training Ridge, Canyon, Velocity, Tenfold Junction, River Terraces, Garden Descent, Machine Drop, Fruit Chambers and Vegetable Foundry**. Training Ridge, Canyon and Velocity retain physical gaps without new teleport links. All nine remain editable templates and useful reference lines.

| New course | Authored intent / difficulty | Route and recovery | Disposition |
| --- | --- | --- | --- |
| Glass River | Flow: generous widths and long ribbons | Four stages; three physical transfers; checkpoint volumes in stages 2–4 | PROMOTE candidate |
| Cathedral | Expedition: long lines through large vertical chambers | Five linked chambers; checkpoint volumes after the opening stage | PROMOTE candidate |
| Switchyard | Routes: broad outer lines versus narrow boosted express paths | Two branch/rejoin decisions; checkpoint volumes in stages 2, 4 and 7 | PROMOTE candidate |
| Momentum Garden | Flow + routes: retained speed through terraces | Upper/lower branch; physical transfer into the final stage; checkpoints after the opening | PROMOTE candidate |
| Helix | Technical: sustained tangent control through banked arcs | Four linked descending turns; checkpoints in stages 2–4 | CANDIDATE technical |
| Needle | Expert precision: narrow faces and controlled arrivals | Five stages; portal-arrival recovery plus a checkpoint volume in stage 3 | CANDIDATE technical |
| Foundry II | Machinery: readable cycles across a stable main line | Four stages; moving gates, rotor, lift and booster; checkpoints after the opening | CANDIDATE machinery |
| Tidal Bowl | LAB: U-shaped cross sections and low gravity | Three stages; grounded trough and surfable sides; checkpoints in stages 2–3 | LAB |
| Pendulum | LAB machinery: optional moving surf faces | Three static main stages; moving side routes; checkpoints in stages 2–3 | LAB |

Teleport arrivals also save recovery state by default. Merely crossing a checkpoint does not mark a run assisted; actually recovering from a fall does. Recovery generosity describes the authored intent and available space, not a measured completion probability.

These are authored difficulty intentions, not measured human skill ratings. Speed, precision, transfer complexity, route complexity and recovery generosity are stored as five-point authoring dimensions. A cloud input controller can establish a completion witness; it cannot establish human feel, readability at owner-device latency or subjective difficulty. All content remains Draft/HOLD pending physical browser assessment.

### Connected line portfolio

The second construction wave adds four original spaces using physical joins and transfers throughout, followed by one mechanism-focused LAB course. Their documents live in `connected-courses.mjs` and `experimental-courses.mjs`, at catalog indices 18–22. All six authored routes have input-only completion witnesses at both tick rates through the real browser application; the original 18 indices remain fixed.

| Course | Intended movement | Physical route / recovery |
| --- | --- | --- |
| Loom | Broad flowing turns with changing width, slope and bank | Five sections, four matched seams; two low outer ledges and checkpoint recovery |
| Spiral Atrium | Sustained technical turning in shared vertical space | A continuous 440-degree coil and release, four matched seams; inner/outer gallery ledges |
| Braid Junction | A visible risk/reward fork and convergence | Broad outer ribbon versus narrow boosted express thread; shared receiver, outer terrace and low recovery deck |
| Counterweight | Readable machinery across a connected surf line | Sliding weight, recovery lift, moving transfer face, flywheel and moving booster; one open gap and three matched seams |
| Springwell · LAB | A deep descent becomes a raised return through one consequential bounce | Four stages, one broad bounce receiver, two matched release seams and low settling rims; LAB runs remain assisted |

These course descriptions state design intent. They do not substitute for owner assessment. A static main line in Counterweight is deliberate: the transfer face offers a timed option while the open flight remains visible. Braid's broad route uses a restrained bend and a lower common receiver; the express route trades width for a booster and longer open flight.

Springwell has a separate mechanism control: replaying the exact witness inputs with identical geometry/settings and changing only the receiver from bounce to grip leaves the player in the well. The normal witness crosses the raised entry more than 40 units above its actual surface and physically contacts all four stages. This establishes the mechanism for those bounded input sequences; it does not prove that every imaginable input without the bounce is impossible. The course stays LAB, so simulation completion does not create a clean PB.

### Meridian Observatory: a longer shared space

**Meridian Observatory** extends the physical-line portfolio to ten changing stages: two broad orbits, a 300-unit open bridge transfer, then a widening horizon release. Its one route uses no teleport links. Tapered widths, changing slopes and banked endpoints make the narrow lower nave a precision decision inside a larger vertical space. Three physical recovery galleries sit beside the main route; checkpoint recovery remains assisted. Its authored difficulty is speed 4/5, precision 3/5, transfers 4/5, routes 1/5 and recovery 4/5. The document lives in `expedition-courses.mjs`, separately from the original 23 courses. Its physical-stage witnesses and actual-browser runs are included in the connected-course qualification.

### Spillway: ridge to channel

**Spillway** is the 25th catalog course, a standard-physics channel line appended after Meridian without changing earlier indices. A descending ridge releases into a lower, wider U-shaped receiver across an explicit 240-unit gap. The cross sections intentionally differ, so this first transfer is airborne. Three later seams match the channel edges and tangents exactly while width, slope, bank and bend evolve. There are five stages, one physical route and no portals, gravity changes, boosters or moving obstacles. Its authored difficulty is speed 4/5, precision 3/5, transfers 3/5, routes 1/5 and recovery 4/5.

The intended fast line uses the steeper outer wall. The shallow trough and two grip ledges just below the outer lips offer physical recovery at a time cost; using checkpoint recovery still marks the attempt assisted. The final channel deliberately catches and slows the player before the finish. The normal route is not a prolonged grounded traversal: in the recorded ordinary-input witnesses, no tick-end samples are grounded before the last split. The final split-to-finish segment lasts about 0.76 seconds at 66 Hz and 0.63 seconds at 100 Hz, and ends at roughly 315/452 units per second after peaks near 2,200.

Both supported rates have physical-contact and split witnesses for all five stages, with no falls, portal use or recovery-object contacts. The same input policy completes in the actual browser at 473/697 ticks and reproduces exactly in the input replay. The receiver-entry foot clearance is about 31/87 units in those witnesses. These are bounded engineering observations, not human difficulty ratings or subjective surf acceptance. [The channel witness report](evidence/spillway-witness.json) retains the input policy, document hash, contact breakdown and terminal-catch measurements; `tests/spillway-browser.mjs` produces actual-game and Workshop captures.

## Editing loop

1. Choose a course template. Template changes remain undoable.
2. Click a ramp to select its stage. Shift-click ramps to form a stage group, or Shift-click authored objects to form an object group. The inspector edits the active item; viewport transforms act on the selected group.
3. Use **W / E / R** for move, rotate or scale. **Q** returns to selection/orbit. The viewport provides colored axis handles and optional X/Y/Z constraints. Profile tools put a handle on the actual entry/exit edge, midpoint bend or helix endpoint. Drag along its visible arrow; Front, Side and Orbit views reveal vertical changes.
4. Keep precise values in the inspector. Grid and angle snaps are independently adjustable, including zero for unsnapped changes.
5. **F** frames the selection. Orbit, top, front and side views share the same editable scene. Drag to orbit, right-drag to pan, and scroll to zoom.
6. Open **Physical connection** to preview the actual exit and entry sections. **Apply join** aligns the destination, optionally matching width, slope, bank and downhill grade. **Extend line** appends an aligned successor and preserves any downstream topology. The viewport's physical-join tool can choose the destination spatially. The original link tool remains available for route topology and teleport links.
7. Use **Ctrl+C / Ctrl+V** for a Workshop selection clipboard or **Ctrl+D** to duplicate. Stage groups retain their internal links; links to uncopied stages are left open for explicit reconnection. Authored teleport destinations remain world coordinates when objects move.
8. Playtest and return. Committed edits autosave locally, including an unfinished route. Gameplay, collection saving and share links require valid course topology. The editor restores its active selection, camera, open panels and recent undo history when the document signature matches the saved draft.

For a later section, select its stage and open **Practice stage…**. Choose the entry face and a speed from 0–2,000 units per second, then launch the section. The Workshop validates the actual tapered/profile entry through the same helper as gameplay and saves the full editable course before navigating. The game opens an idle assisted practice variant; choose **Ride** to begin. Practice cannot set a clean PB. **Return to full course** restores the ordinary start, and **Course Workshop** restores the selected stage, camera, practice settings and undo history. The practice variant never replaces the saved draft. An invalid entry setting or failed draft save keeps the editor open instead of playing stale geometry. The full route must still pass normal validation.

Opening the practice panel also shows the exact selected entry in the viewport. The cyan marker is the simulation start position; its arrow shows horizontal facing. The small white point is the surf footpoint, 16 units below that position. **Frame entry** centers the selected start in the current camera view. Orbit and Side views make the vertical clearance easier to inspect. These markers describe the initial state; the actual flight depends on player input and subsequent contacts. Face changes, stage movement and profile edits update the marker; temporary drags follow the preview, and cancelling or undoing returns it to the restored geometry. Marker visibility, face choice and camera framing create no geometry edits or undo items.

A transform preview is validated before it becomes visible. Pointer release commits one whole-document history item. Escape, pointer cancellation or capture loss, lost viewport/window focus, a hidden page, and navigation restore the committed geometry. Save, Play and export discard an unfinished drag before preparing the document; keyboard editing commands also end it before acting on the selection. A late pointer release cannot revive that discarded preview. The practice entry marker follows the restored geometry. A connection preview changes no authored data until applied. Group rotation and scaling preserve the selected stages' relative positions and scale their geometric profiles together. Stage deletion repairs all affected link indices. Duplicated objects receive independent IDs and independent nested motion data. History is bounded to 80 transactions while editing; at most 12 recent snapshots within a 400 KB budget are retained for a reload or playtest return. A failed import leaves the current document and history untouched. Storage failures are reported without deleting the previous saved draft.

**Keep joined profiles** propagates width, slope and endpoint-bank handle changes across an existing matching physical seam. It uses the original stage links and measured edge coincidence, so a nearby disconnected surface does not join itself. Disable it to create an intentional unmatched transfer. Entry width/slope handles retain the opposite end explicitly; numeric entry fields retain their normal schema meaning. The mirrored bank handles move in opposite vertical directions because positive bank raises one face and lowers the other. A handle pointing directly into the camera asks for another view instead of guessing a parameter change. Helices use **Arc angle**; sine-bent ramps use **Bend**.

**Save to collection** stores a validated copy through the local collection service. **Browse collection** opens the gallery. **Share link** produces a bounded compressed course URL and exposes a selectable address if clipboard access is unavailable. JSON export remains the file exchange path. These actions preserve the editor's active draft.

When file reads overlap, the most recently selected import owns the result. An older success or read error cannot replace the newer course or its status. A failed latest import keeps the current document and undo history unchanged. Loading a template, generating a course or otherwise replacing the document invalidates any earlier pending file read.

### Machinery attached to a stage

Open an object's **Attach to a stage surface** panel to place its base pose against the actual tapered, banked or curved surface. Choose the parent stage, left/right face, position along the line, position across the face, world-height offset and yaw offset. Along and across run from 0 to 1; across starts at the crest and ends at the outer edge. The offset height is bounded to ±2,000 units, and the resolved base position must stay within the normal ±12,000 coordinate limit.

The attachment follows authoring changes to its stage. It resolves to an ordinary collider at compile time; it does not create an animated parent hierarchy. Object dimensions remain independent, and any motion descriptor keeps its world-space axis. The attachment relationship does not synchronize animations; each moving object keeps its own explicit motion.

Attached X/Y/Z/yaw fields show the resolved pose and are read-only. Use the attachment fields to adjust placement, or **Detach at current pose** before a world move, rotate or scale transform. Detach preserves the complete collider pose and existing motion, including its phase. Stage transforms carry attached base poses automatically. Ramp profile handles and numeric object dimensions remain editable.

Copying or duplicating a stage includes its attached objects and remaps their references to the copied stages. Copying an attached object without its stage makes only the copy independent; the original stays attached. Deleting a parent stage detaches its objects at their current base poses before repairing remaining stage indices. The Workshop reports each of these outcomes, and each operation is atomic and undoable. Invalid references, unknown anchor fields and out-of-bounds resolved poses are rejected before changing the draft.

The optional object field uses the ordinary version 2 course schema:

```json
{"anchor": {"stage": 1, "t": 0.6, "side": -1, "across": 0.8, "height": 250, "yawOffset": 15}}
```

`stage` is zero-based. The object's existing world pose fields remain a stored fallback, while the attachment owns the compiled position and yaw. Exported JSON and collection/share copies keep the descriptor. Existing unanchored courses take the original compilation path; a fixture locks the complete compiled output of the first 23 catalog courses.

### Picking an attachment in the viewport

Select an object, set its height and yaw offsets, then choose **Pick from viewport**. Point at a stage face to preview the placement. The gold marker shows the attachment's base pose; the cyan wireframe shows the actual object with its existing motion settings at the fixed preview phase. The line between them makes an oscillating object's offset visible. Click to place it in one undo step. Existing height, yaw offset, dimensions and motion remain intact. Escape, camera or tool navigation, clicking another control, leaving the page or losing window focus cancels the gesture without editing the document.

Picking uses the actual visible triangle and its original profile cell. Shared spaces retain the identity of the face under the pointer; the picker does not guess the nearest stage. A visible wall or authored object blocks the stage behind it. Transparent split/checkpoint overlays do not block placement, and the **Hide walls / ceilings** view option removes those hidden surfaces from the picking ray.

The inverse is bounded to eight refinements within the hit cell. A pick is rejected if the resolved base pose exceeds the object coordinate limit, or if a coarse triangle differs from the authored profile by more than 32 units. Numerical attachment fields remain available for deliberate coarse geometry. The catalog test samples actual compiled triangles and Float32 rendering coordinates; it retains exact triangle vertices and measures the remaining profile/mesh deviation. This is an authoring approximation check, not a physics or human-completion claim.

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

### Longitudinal transition profiles

Every ramp primitive can add the following optional parameters in the normal version 2 schema. Blank inspector values preserve the original geometry path. The original 18 courses' triangle arrays, spawn positions and launch headings are locked by fixtures captured from qualified base `556373886ec3a997d1675673a1c9f9d39b61ba17`.

| Parameter | Meaning | Bounds / default |
| --- | --- | --- |
| `endWidth` | Width at the exit | Stage 80–1500; object 16–5000; defaults to entry width |
| `endSlope` | Cross-face slope at the exit | 0.2–4; defaults to entry slope |
| `bankStart`, `bankEnd` | Signed cross-section height offset at each end, in world units | −500–500; zero when omitted |
| `entryGrade`, `exitGrade` | Centreline vertical drop per horizontal unit at each end | −2–2; defaults to the grade implied by total drop and length |
| `transitionEase` | Width, slope and endpoint-bank interpolation | `smooth` or `linear`; smooth by default |

Smooth interpolation uses `3t² − 2t³`, giving zero taper derivative at either end. The existing `bank` parameter remains a sinusoidal height bulge along the stage; it is not an angle. Endpoint bank offsets add to that bulge. Optional endpoint grades use a cubic Hermite height profile with the same authored total `drop`; when neither grade is present, the original linear drop arithmetic remains unchanged. Width, slope and exit-bank handles expose the end profile in the viewport as well as in numeric fields.

Split, checkpoint, finish and portal volumes use the tapered section's actual width and banked vertical envelope. Spawn and practice poses sample the same surface geometry. The helix radius check includes both endpoint widths, and triangle counts include the extra longitudinal segmentation.

`stageFrame(stage, theme, properties, t)` provides the actual centre, left/right outer edges, normalized forward tangent, heading, cross-section yaw, grade and profile dimensions. `alignStageToExit(...)` proposes a target transform without mutating either input. `stageConnection(document, from, to)` reports centre/edge gaps and tangent differences. `stageEntryPose(...)` returns a normal authored start with yaw in degrees for explicitly assisted stage practice. None of these authoring helpers alters runtime movement semantics.

A coincident centre does not guarantee a matching seam. The join preview shows outer-edge mismatch and heading/pitch changes; sine-bent or wave profiles can require further shaping even after their edges meet. Bowl-to-ridge profile matching is rejected because their cross sections face opposite ways; use an intentional transfer or a compatible intermediate section.

Ramp contact uses a point **16 units below the camera position**; solid boxes are padded by 16 units. A bowl is a faceted U-shaped surface, not an analytic smooth collider or a full player capsule. Its shallower center can be classified as ground, where ground friction and jumping apply. Surfing its sides and travelling along its trough therefore need different inputs. Inspect the contact normal and class in the Laboratory rather than assuming every part of a bowl is a surf face.

## Version 2 document

Version 1 documents continue to load. Normalization produces version 2 and adds defaults without silently changing the six existing stage-array layouts.

The stage array remains:

```text
[x, y, z, yawDegrees, length, width, slope, outgoingStageIndices]
```

A document contains `version`, `name`, `theme`, `mode`, `launch`, `stages`, `stageProperties` and `objects`. Optional `spawn`, `yaw` and `killY` provide explicit evaluation/reference starts. Course ID and descriptive metadata travel with the map.

`stageProperties[i]` can specify `shape`, `bend`, `bank`, `curve`, `drop`, `waveHeight`, `frequency`, `segments`, the optional transition parameters above, `surface`, `scenery`, `boosters`, `ceiling`, `split`, `checkpoint`, `linkMode`, `velocityPolicy` and `finishDepth`. Unknown stage-property keys are rejected so an imported profile cannot override its stage's authoritative coordinates or dimensions. Links and `linkMode` remain the sole route topology; there is no second connection graph.

The optional top-level `runPolicy` is absent, `standard` or `practice`. Practice documents remain ordinary portable course data, but imported or shared practice stays outside clean personal-best eligibility.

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

Bounds are amplitude 0–1500, period 0.5–120 seconds and rotation ±360 degrees. Diagnostics additionally flag linear speeds above 2000 units/second and angular speeds above the 66 Hz motion-slice budget. The validity limits guarantee finite, bounded authored data; they do not promise every permitted extreme is a sensible obstacle. The collision solver follows the analytic motion through at most eight slices per tick, targeting no more than two degrees of rotation and 0.25 units of translational chord error per slice. Exceeding a motion or contact budget invalidates the run. This bounded approximation does not prove arbitrary rotating geometry free of every swept-volume edge case; use restrained motion, inspect budget counters and playtest the actual contact.

Teleport velocity policy is explicit: align to destination, preserve world velocity, rotate by the portal orientation difference, or reset to launch speed. Existing maps default to align.

## Validation and limits

The retained limits are 64 stages and 128 authored objects. A new 12,000 collision-triangle budget prevents an apparently small parametric document from expanding into an excessive mesh. JSON imports are limited to 750 KB. These are bounded engineering limits, not claims that every limit-sized map will meet an owner's frame budget.

Errors include malformed stage dimensions, invalid links, unreachable stages, multiple or missing finish stages, stages with no finish route, nonfinite coordinates, invalid surface/motion values, duplicate object IDs, LAB-only features in standard courses, degenerate triangles and excessive complexity.

Warnings include spawn overlap, a finish center inside a solid, teleport arrival inside a solid, large physical gaps, an uphill physical destination, mismatched outer edges, sharp heading/pitch changes at a join, severe taper, endpoint bank that flattens a face, narrow precision lines, dense geometry and excessive moving-collider demand. Overlap diagnostics use oriented solid boxes. They are design hints, not full navigability or human-completion proofs.

Physical-link diagnostics expose an explicitly limited ballistic entry estimate: an unsteered point flight from the exit centreline tangent under reference gravity 800, with no acceleration, jump, booster or intervening contact. The projected line must intersect the actual entry cross-section within its width. Opposing entries and lateral misses report the estimate unavailable. For a valid intersection, the estimate gives horizontal speed needed to meet that surface height. A player may instead steer, jump or land farther along a ramp. LAB courses report the estimate unavailable because their gravity and machinery can change the assumption. The estimate never labels a course human-completable or impossible.

## Seeded generation and mutation

`generateCourse(seed, {count, technical, branch})` version 3 creates three to eight physically connected descent/turn sections with smoothly evolving profiles. The main line matches endpoint width, slope, bank and downhill grade. Short technical variants can include explicit open transfers. `branch` defaults to `false`; the Workshop's **LAB crest-skip research** box is unchecked. With at least five stages, enabling it adds an alternate link from the approach to the common receiver and labels the whole course LAB. It leaves the normal descent's geometry unchanged. A request with only three or four stages adds no alternate and stays standard. Both routes use ordinary stage links; there are no generated portals. Generation records its full seed, algorithm version, grammar and any available entry-flight estimate. Distinct Unicode seeds participate in both deterministic geometry and course identity. Course schema version remains 2; imported older generated JSON retains its authored geometry.

The named standard seeds `river-1`, `glass-flow` and technical `relay-42` have ordinary-input witnesses at 66 and 100 Hz, including all six physical stages and splits. Their completion ticks are respectively 589/867, 595/874 and 588/878. Their compiled main geometry is locked against the earlier qualified generation output. The [generated-course report](evidence/generated-course-witnesses.json) records the input policies and document hashes; editable examples are in [docs/examples](examples/).

The LAB alternate is not qualified across supported rates. A bounded search tried 48 steering profiles at both rates for each of those three seeds. It found one `river-1` skip at 100 Hz (906 ticks) with route 0→1→3→4→5 and no contact or split on stage 2. The same profile did not qualify at 66 Hz; no paired-rate alternate was found. The report distinguishes actual stage-2 contact from merely crossing its split volume. This evidence supports keeping the option in LAB. It does not prove that other human or synthetic inputs cannot find a line.

`mutateCourse(document, seed, strength)` version 2 distinguishes physical routes from portal-linked layouts. Physical route mutation keeps every centreline transform, length and height path fixed, preserving the placement of independent world objects and gaps. Attached objects intentionally follow the changed cross section. It changes endpoint width, slope and bank, treating joined endpoint profiles as shared values through branches and convergence. Portal-linked layouts can additionally vary length, sine bend and midpoint bank. The mutator constrains helix inner radius and records parent identity, seed, strength, strategy and preserved seam count. A zero-strength mutation keeps exact collision geometry and reference spawn. Positive-strength mutation clears explicit reference spawns so entry placement follows changed faces. Every generated or mutated result still needs playtesting.

`makePhysicalLine(specifications, options)` is a small construction helper that emits normal stage arrays and properties; `surfacePlacement(...)` and `recoveryShelf(...)` place authored machinery/ledges against the actual profile. They add no runtime object hierarchy. Generation and mutation remain undoable in the Workshop. `generateStressCourse(seed)` supplies a separate editable LAB specimen with 64 stages, 128 authored objects, 4,096 ramp triangles and 16 moving boxes. It exercises population limits and is not a polished human course.

## Design lineage

The offline [Design lineage page](../classic.html) relates original WebSurf design hypotheses to the new courses: clear angles, room for momentum, deliberate transfers, branching and recovery. Its source attribution points to [Andrew Healey’s movement explanation](https://healeycodes.com/the-math-behind-counter-strike-surfing). Historical visualizations remain an optional outbound link; no external frame, historical level asset, measured historical-map parameter or Source-engine equivalence is included in this candidate.

## Reproducible checks

- `node scene.test.mjs` preserves original compiler expectations.
- `node foundry.test.mjs` checks the catalog, deterministic compilation/serialization, unique IDs, geometric and schema bounds, 100 generation/mutation seeds, invalid-import foundations, atomic history, duplication and link-index repair.
- `node transition.test.mjs` locks the original 18 geometry fixtures and checks endpoint interpolation/grades, nondegenerate triangles, matched seams, trigger envelopes, practice poses and diagnostic limits.
- `node workshop-operations.test.mjs` checks coherent group transforms, physical extension and previews, internal-link clipboard handling, atomic rejection, persisted history and incomplete-draft restoration.
- `node course-construction.test.mjs` checks the four connected candidate documents, 288 deterministic generation combinations, seam-preserving mutation, exact zero-strength geometry/spawn, shared-space turns and tight-radius bounds.
- `node anchors.test.mjs` locks the first 23 complete unanchored compiler outputs and checks surface placement, world-axis motion, phase-exact detach, atomic world-transform rejection, parent deletion, copy/paste remapping and invalid references. The Workshop browser gate exercises the same attachment controls through real inspector, pointer, save/reload and edit/play-return interactions.
- `node workshop-surface-pick.test.mjs` checks actual compiled triangle correspondence, Float32 hit rounding, bounded profile inversion, exact vertices, stale/invalid hits and coordinate/coarse-mesh rejection. The Workshop browser gate checks the moving-object preview, one-step undo/redo, cancellation, visible-solid occlusion, hidden walls and overlapping stage regions using real pointer actions.
- `node workshop-practice-preview.test.mjs` compares 24 preview poses with actual simulation starts across both faces of ridge, curved, machinery, channel and expedition sections. The browser helper checks exact Top/Orbit framing, stage movement and width-handle dragging, cancel/undo, hidden-preview state and reuse of bounded marker geometry.
- `node tests/workshop-lifecycle-browser.mjs` interrupts real stage, profile and object drags, checks native pointer-capture loss and inspector focus, and verifies controlled window-blur, hidden-page and pagehide events. Save/reload, a late pointer release and Delete during a drag must preserve the intended committed data and selection. These controlled lifecycle events do not establish native operating-system focus or BFCache acceptance. The same helper runs in the full Workshop browser gate.
- The same gate deliberately delays a real file import until a new stage drag has begun. Replacing the document must cancel the old preview, reset its selection and marker, and survive late pointer events and save/reload. One undo restores the pre-import course without applying the discarded movement.
- Delayed real file selections also check newer success before older success/error, failed latest import with a still-pending older read, and explicit template/generated replacement. The harness controls `File.text()` completion while using the actual import controls and document state.
- `node workshop-handles.test.mjs` checks actual face positions/derivatives, projected parameter movement, shared-seam propagation, opposite-end preservation, no-op drags and atomic undo.
- `node lab-relay.test.mjs` checks Springwell's above-surface entry, single bounce, complete physical route, deterministic input replay and identical-geometry grip control at 66/100 Hz. `node tools/lab-relay-witness.mjs` writes its explicit-scope evidence report.
- `node spillway-course.test.mjs` checks the standard ridge/channel flight, exactly matched channel seams, substantial surf-class wall area, physical ledge placement and ordinary document roundtrips. `node tools/channel-witness.mjs` records both-rate physical contact, foot clearance, speed, terminal catch and exact input replay.
- `node tests/workshop-browser.mjs` runs actual Chromium interactions for every catalog template while protecting the first 18 indices. It covers transition editing, physical joins, actual face-handle dragging, mirrored bank direction, seam propagation/cancel, pointer-selected stage groups, clipboard, persisted drafts/history, local collection and sharing, objects and motion, malformed import, viewport drag/cancel, responsive layout and playtest return. Selected-stage practice additionally checks invalid speed, failed durable save, idle assisted launch, unchanged PB storage, full-course return and the original undo history. Screenshots are written under `artifacts/`.
- `node tests/connected-courses-browser.mjs` drives the connected-line portfolio, Springwell and Meridian through the actual application at both rates, checks run eligibility, and captures game/Workshop views with no off-host requests. `node tests/spillway-browser.mjs` supplies the corresponding channel-course gate. Both reports detect source files changed during their gates. Cloud frame figures visible in screenshots are not owner-device performance measurements.

Cloud rendering and automated input witnesses are engineering evidence. Firefox on the owner's GPU, physical mouse response and subjective surf feel remain separate owner acceptance gates.
