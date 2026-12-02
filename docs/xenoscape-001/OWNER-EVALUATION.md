# Xenoscape Renaissance — owner evaluation

**Candidate disposition: Draft/HOLD.** The intended acceptance platform is Windows 11, AMD Ryzen 5 5600X, NVIDIA TITAN RTX, Firefox and a 1920 × 1080 display. The owner’s visual judgement, input response and physical GPU measurements remain authoritative. Completing a checklist does not merge or approve this branch.

## Launch and identify the candidate

Extract the complete owner package into an ordinary local folder. Keep its files together. Run `start-websurf.cmd`, which selects an installed Node.js 22+ or Python 3 runtime, and leave that terminal open. Open `http://127.0.0.1:4173/evaluator.html` in Firefox. The supplied Node and Python servers bind to loopback by default. Runtime assets, Three.js, shaders, profiles and courses are local; playing requires no CDN, account or network service.

The evaluator shows the package commit and content digest from `build-info.mjs`. `build-manifest.json` lists SHA-256 hashes for the payload, the accepted WebSurf intake and exact XenoField donor. Record the package identity before comparing results. A source checkout does not automatically know its uncommitted content; its evaluator asks for a manual label instead.

Use the same origin and port to retain local profiles, PBs and evaluation notes. Export separate evaluation JSON from Firefox and Chromium. Record the browser version, GPU driver, display refresh rate, render density and any unusual browser configuration. The package never changes browser-wide flags or driver settings.

## The first ten checks

The evaluator’s first ten cards provide direct local links and space for observations. The next ten preserve the earlier movement, Workshop, replay and browser assessment.

| Check | Suggested sequence | Evidence to retain |
| --- | --- | --- |
| Classic reference | Training Ridge, WebGL, Classic; same display, camera and rendering cap for comparisons | Callback and submission rates, CPU work, subjective mouse response and familiar face readability |
| WebGPU initialization | Select WebGPU experimental, inspect the **active** backend, then compare WebGL and Auto | Actual adapter/backend, fallback explanation, resize/fullscreen/capture behaviour and antialiasing method |
| SkySynth | Competitive quality; Void Descent, Gas Giant and Solar Corona on the same course | Stable horizon, celestial scale, seams and foreground contrast |
| Procedural Clouds | Cellular Heavens or Porcelain Storm; disable Volume to isolate Clouds | Membrane structure, world placement, foreground clipping, cache changes and visibility of the next face |
| XenoVolume | Disable Clouds; compare Nebular River, Ion Veil and Voxel Cosmos | Source shape, emission, absorption, quantization, density/light cadence and spatial continuity |
| Materials and optics | Competitive materials first; then Balanced bloom and atmosphere | Noixtur patterns/operators, multiscale detail, sky reflection, spectral response, dark bloom and edge legibility |
| Catalogue and authoring | Same view across presets; duplicate, rename, save, export/import and bind a profile | Reproducible appearance, useful controls, exact-course binding and unchanged run identity |
| Extreme settings | Save a preferred profile, increase one costly control at a time, then restore Classic | Actual caps, allocation limits, history reset, shader fallback and recovery without reloading |
| Expeditions | Follow course environment on all five new physical routes | Landmarks, seam flow, regional transitions, transfer visibility and stage/location of any obstruction |
| Sustained performance | Matched 60-second route at Classic, Competitive, Performance, Balanced and Immersive | p50/p95/p99/worst callback and work times, active passes, actual resolution, long-frame events and input feel |

Start at 66 Hz and repeat a useful subset at 100 Hz. Simulation rate is independent of the presentation cap. A visual change does not change the movement profile or course identity. Pauses, focus loss, recovery and simulation catch-up exhaustion retain their established assisted-run rules.

## Read renderer and quality status correctly

**Auto** attempts the available advanced backend and reports the result. **WebGPU experimental** is an explicit request; an unavailable adapter or failed device/pipeline may return to WebGL with a reason. The active backend label is the result to record. A successful WebGPU initialization on one browser is not evidence that a second browser used WebGPU.

WebGL uses the pinned Three.js renderer. The native WebGPU path retains public Three scene geometry and camera abstractions but owns its device, resources and submission. Foreground is rendered once into HDR colour and sampleable depth. Its material model is an experimental adaptation, so compare appearance as well as speed. Antialiasing status distinguishes default-framebuffer MSAA, post-process FXAA and disabled antialiasing; FXAA does not add multisampled foreground depth.

| Tier | Environmental target | Intended use |
| --- | ---: | --- |
| Classic | 0 ms of optional synthesis | Accepted baseline presentation; optional formations and atmospheric passes disabled |
| Competitive | About 1 ms | Sky and restrained material work; volumetric raymarching disabled |
| Performance | About 2 ms | Smaller caches and coarse reduced-resolution volumes |
| Balanced | About 4 ms | Default exploration quality with bounded caches and ray counts |
| Immersive | About 8 ms | More field detail and ray work |
| Extreme | About 16 ms | Deliberately expensive experiments under allocation limits |

These values are engineering targets, not measured guarantees for the TITAN RTX. Advanced requested settings are capped by the tier, device limits and optional texture budget. Diagnostics expose the effective cache edges, ray resolution, update rates, estimated allocation and requested/actual quality. The allocation estimate includes defined textures and retirement headroom; it does not measure physical VRAM or driver overhead.

Adaptive quality is optional and changes environmental workload only. It uses distinct completed GPU observations when GPU query support is available and an explicitly labelled CPU submission fallback otherwise. Hysteresis and dwell time restrain oscillation. It never changes simulation tick rate, movement parameters, mouse sensitivity or course geometry.

## Export useful performance observations

Open **XenoFX → Rendering diagnostics → Export diagnostics** after a warmed observation period. The JSON contains the package identity, current profile, course hash, requested/active backend, cache/pass information, available GPU results, callback/CPU distributions and comparison settings. Export the owner evaluation separately for subjective notes.

The measurements have different meanings:

- **Callback interval** is time between browser callbacks. It includes scheduling delay and can reveal long-frame gaps.
- **CPU callback work** is main-thread work during the game callback, including simulation, rendering preparation and HUD updates. **CPU submission work** is the renderer-side portion. **Simulation tick work** is separately sampled.
- **WebGPU timestamps** describe submitted GPU work. **WebGL elapsed queries** report measured pass sums when the extension is available; they exclude gaps between those queries. Disjoint or invalid query results are rejected.
- **Submissions** are frames accepted for GPU work. WebGPU’s bounded queue may skip a requested submission when earlier work remains pending. GPU completion is a different event from submission.
- **Physical display presentation and mouse-to-photon latency are not measured.** Neither animation callbacks, experimental timer submissions nor high submission counts prove VSync is disabled.

For comparisons, fix the course, route, camera, resolution, pixel ratio, antialiasing and frame cap. Record first-use compilation separately from warmed operation. Test the same settings with diagnostics closed to check observer overhead. Retain poor results and note whether reduced quality, lower render density or a different backend resolves them.

## Build a regional atmosphere

Choose or edit a profile in XenoFX first. **Saved profiles & course atmosphere** supports saving, duplication, renaming, resetting, import/export and a single-profile override tied to exact course content. A matching visual sidecar is portable. A sidecar from changed geometry is rejected rather than silently attached to another course.

Open **Regional atmosphere & landmarks** for a composition. **New arrangement** copies the authored route atmosphere and formations when available; otherwise it starts with the current profile. Add ordered regions, choose their profiles, capture current advanced settings into a region and choose a transition width. **Preview** applies the draft; **Save to course** persists it. **Preview this atmosphere** inspects a region without moving the player. Ordinary movement resumes spatial region sampling. Export/import preserves the full profile at each region.

Landmarks are visual-only. Select a stage anchor and add a formation beside it, then edit position, size, colour, yaw and emission. Inspect clearance from both approaches before saving. Shapes include ordinary primitives and sculpted membranes, towers, spires, basalt, arches, terraces and crystals. These meshes never become collision objects. Use the Course Workshop to edit actual collision geometry.

Authoring limits are explicit: at most 32 regions and 160 decorative landmarks per composition, bounded coordinates and sizes, and a bounded browser-local collection. Malformed imports reject atomically. If storage is unavailable, the current session still works and reports that persistence failed; export JSON to keep the result.

Profile numeric colour arrays are **linear-sRGB**. Conventional hex strings and HTML colour controls decode/encode the sRGB transfer function. The final HDR display transform still affects appearance. Numeric arrays from an existing profile retain their meaning. Built-in course arrangements use a stable course seed across regional transitions; changing a procedural family or an explicitly authored seed can change field topology.

## Visibility, history and recovery

World fields remain anchored to course coordinates. Cloud/volume position and size are independent of the camera. Boundary fade softens finite volume boxes; repeating volume fields ignore that outer fade. Sky changes, fields, illumination and foreground rendering have independent cadences. Stalls do not trigger a burst of missed cache generations.

Artistic feedback is an opt-in effect with bounded persistence, decay and warp. It is kept separate from conservative reconstruction. Current and previous foreground masks reject inappropriate artistic history, and discontinuities invalidate histories. Check respawn, teleport, camera cuts, resizing, backend changes, course changes and rapid profile edits explicitly. Use the diagnostic depth and isolated-volume views when a boundary or halo is difficult to explain.

If a configuration becomes hard to navigate, select Classic or a lower tier. A failed optional atmospheric shader should restore a usable foreground renderer. Record the displayed reason and export diagnostics. Do not count fallback operation as successful qualification of the requested effect or backend.

## Acceptance and evidence boundary

Hosted Chromium captures and shader execution are actual rendered evidence, often using SwiftShader software graphics. Numerical Firefox replay checks establish only their stated numerical behaviour. This environment cannot establish the owner’s physical TITAN RTX performance, Windows Firefox driver behaviour, monitor presentation or subjective surfing response.

Keep the exported package digest, diagnostics, evaluation JSON and any useful replay/course/profile files together. Report the course, stage or approximate position, speed, backend and settings for a defect. Explicit owner review of this identified candidate is required before any promotion or merge. The donor repository remains unchanged.
