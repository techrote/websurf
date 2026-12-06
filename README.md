# WebSurf — Xenoscape Renaissance

**Follow the face. Carry your momentum. Chase your own line.**

WebSurf is a desktop browser surf game, a spatial course Workshop and an inspectable movement laboratory. Its movement remains explicit JavaScript: fixed ticks, projected air acceleration, swept contact and bounded kinematic geometry. Presentation uses the pinned Three.js WebGL renderer or an experimental native WebGPU renderer retaining public Three scene and geometry abstractions. Neither renderer simulates the player.

**Current status — 6 December 2026:** owner-authorized mainline mergedown and qualification of PRs #8–#22, retaining 48 courses, 30 environmental presets, 14 regional sidecars and `000PLAY.bat`. See the [mergedown review and validation record](docs/PR-MERGEDOWN-2026-12-06.md). Earlier Draft/HOLD and no-merge directions are superseded for this mergedown; historical reports retain their original evidence and limits. The GitHub PR and Actions state records actual completion. Physical mouse response, subjective surf feel, owner-device latency, GPU performance and Windows Firefox rendering still require owner evaluation.

## Xenoscape environments

Open **XenoFX** in ride setup to choose among 30 environmental presets, including Classic, change quality, edit atmosphere and materials, and select Auto / WebGL / WebGPU experimental. The active backend is reported separately from the requested one. WebGPU acquires one device and renders foreground colour/depth once; optional synthesis uses the same device. WebGL remains available when an adapter, device, pipeline or optional effect cannot initialize.

XenoField V4.4b supplies the procedural cloud density graph, generalized volume/noise and cached-light architecture, SkySynth equations, Noixtur detail atlas and signed bloom adaptations. Independent visual clocks, persistent caches, bounded raymarching and depth-aware composition keep environmental work outside the fixed-tick simulation. Material controls support unusual surfaces while preserving source surf-face cues. Artistic feedback is explicitly separate from conservative temporal reconstruction.

Profiles save locally and export as versioned JSON. Bind a profile to an exact course, or use **Regional atmosphere & landmarks** to arrange full profiles along its path, preview transitions and place non-colliding formations. The Workshop uses the same controls. Visual documents and seeds do not enter course hashes, movement profiles or competitive identities.

Start with [the Xenoscape owner sequence](docs/xenoscape-001/OWNER-EVALUATION.md). Inspect [the transplantation inventory](docs/xenoscape-001/TRANSPLANTATION.md), [the environmental and expedition catalogue](docs/xenoscape-001/WORLDS-AND-EXPEDITIONS.md) and [the retained artistic review](docs/evidence/xenoscape-visuals/ARTISTIC-REVIEW.md). GPU timing is reported only when actual timestamp/elapsed queries are available; callback and submission rates do not measure physical display presentation.

## Play locally

The extracted owner package contains all runtime assets, including pinned Three.js 0.170.0 and its license. It requires no account, backend, CDN, npm install or network connection while playing. Use a local HTTP server; opening `index.html` directly with `file://` does not provide a reliable module environment.

With Node.js 22 or newer:

```sh
node tools/serve.mjs
```

With Python 3:

```sh
python3 tools/serve.py
```

Open **http://127.0.0.1:4173/** to play or **http://127.0.0.1:4173/evaluator.html** for the guided owner assessment. Keep the server running. Both supplied servers bind to the local machine by default and disable HTTP caching.

Windows users can double-click `000PLAY.bat` in the WebSurf folder, then open **http://127.0.0.1:4173/** in their browser. Keep the launcher window open while playing. It uses `start-websurf.cmd` to select an installed Node or Python runtime; that command remains available directly. On macOS/Linux, use `sh start-websurf.sh`. The server implementations are exercised in Linux qualification. The Windows launcher itself still needs physical Windows evaluation.

From a source checkout, `npm ci` installs the pinned browser-test dependency, `npm start` starts the same local server, and `npm run build` assembles `dist/`. `build-manifest.json` records the source commit, physics and package versions, whether the working tree contained changes, and SHA-256 hashes of the packaged files. Its content digest also distinguishes different working-tree packages of the same commit. The evaluator reads that packaged identity automatically and keeps assessments separate by package, physics and prompt protocol. The CI owner artifact is built from an exact checked-out candidate commit after its qualification jobs pass.

## Your first line

Select **Training ridge** for the original reference, **Loom** for connected flowing ramps, or **Glass River** for a broad descent with open transfers. Click **Ride the line** to capture the mouse. Move the mouse to steer and use **A/D** to strafe into the ramp face. The controller supports **W/S** movement and **Space** for grounded jumping. Press **R** for a fresh attempt and **Esc** to release the mouse.

The timer advances on simulation ticks. An active run paused with Escape, focus loss or a large render backlog becomes assisted. Falls and checkpoint recovery also make it assisted. Restart for a clean attempt. This deliberately prevents an interrupted or recovered run from replacing a clean personal best.

Open **Practice a section** to choose a stage, surf face and launch speed. Restarts repeat that entry; **Return to full course** restores the normal start. Practice is always assisted and has a separate content identity. From a paused attempt, **Inspect this attempt** opens its recorded inputs in the Replay Theatre even if you have not reached the finish.

FOV, sensitivity, eye-height offset, effect intensity, HUD scale, render density, fog, antialiasing, frame submission scheduling and caps, reduced motion, procedural audio and key bindings live under **Settings**. Tick rate (66/100 Hz) and configurable movement profiles are persisted. Apply gravity, air acceleration, projected air speed cap, ground acceleration, ground friction multiplier and jump impulse at a fresh run boundary. Restore Classic to recover the original physics and replay key. Custom replay identities include the exact effective profile and the theatre and race handoff reconstruct it. The application cap does not change the fixed-tick simulation; the browser compositor may still synchronize actual display presentation. The experimental timer mode yields for at least 4 ms between scheduled callbacks and is only used while riding in the foreground. Antialiasing changes require a reload. The HUD distinguishes callbacks, submissions and simulation ticks per second. Presentation settings do not change movement physics. Audio is muted by default and unlocks after a user gesture. Fullscreen has a separate control.

## Course portfolio

The catalog now has **39 courses**, including five Xenoscape Expeditions, six physical redesign candidates and three earlier downhill canyon expeditions. The accepted 34 course documents and their indices remain semantically unchanged. The menu and collection emphasize portal-free lines; portal-dependent originals are available in the Portal archive with their historical PB/replay identities. Training Ridge, Canyon and Velocity retain physical gaps. Additional worlds explore wide flow, precision, branches, connected profile transitions, shared vertical spaces and deterministic machinery. Three LAB courses keep gravity, moving-face and bounce research separate from standard competition.

| Course | Intended line |
| --- | --- |
| Glass River | Wide ribbons, physical transfers and recovery checkpoints |
| Cathedral | Long descents through five linked vertical chambers |
| Switchyard | Wide outer routes, boosted express branches and reconvergence |
| Momentum Garden | Terraces and route choice based on retained speed |
| Helix | Banked descending arcs with tangent control |
| Needle | Narrow precision faces and controlled arrivals |
| Foundry II | Sliding/rotating machinery, a lift and moving booster |
| Tidal Bowl · LAB | U-shaped surf faces and bounded low gravity |
| Pendulum · LAB | Wave surfaces and optional moving surf lines |
| Loom | Five continuously joined faces with changing width, slope and banking |
| Spiral Atrium | A 440-degree physical descent and underpass around one open atrium |
| Braid Junction | A broad outer braid and narrow boosted express thread, with a shared receiver |
| Counterweight | Connected surf ramps, a moving transfer face, sliding gate and flywheel |
| Springwell · LAB | A bounce receiver that returns momentum to a raised surf entry |
| Meridian Observatory | Ten sections, two full orbits, an open bridge transfer and recovery galleries |
| Spillway | Five sections, a large ridge-to-channel transfer, joined high walls and a slower terminal catch |
| River Terraces · Flow | Connected valley, banked turns and a real terrace flight |
| Cathedral · Flow | One continuous nave with a transept gap and physical architecture |
| Needle · Flow | Narrow, changing connected faces with sustained precision steering |
| Switchyard · Flow | Two successive physical forks, four route combinations, a side-changing exchange |
| Tenfold Junction · Flow | Ten architectural sections, two joined viaducts and a shared turning release |
| Foundry II · Flow | Continuous intake, press, airborne transfer, rotor and outflow |
| Redstone Gorge | 55,478 ramp units of continuous sandstone canyon, two sweeping horseshoes |
| Verdant Watershed | 54,578 ramp units, three airborne transfers and broad river terraces |
| The Long Rift | 70,017 ramp units, eighteen sections and three vast switchbacks |
| Cellular Descent | A continuous descent beneath porous canopies and hollow cellular towers |
| Planetfall | Near-space, ionosphere, cloud deck and alien geology along one physical line |
| Nebular Gorge | A winding rift with luminous fields and mineral formations |
| Infinite Cathedral | Repeating monumental architecture through changing regional light |
| Spectral Watershed | Broad valleys, crystalline terraces and atmospheric watersheds |

Difficulty dimensions describe authored intent, not a measured human skill score. The preceding 25-course baseline had **66 input-only completion witnesses covering 33 finite authored routes at both 66 and 100 Hz**. The added six physical redesigns require fresh exact-head witnesses; historical evidence is not evidence for their changed geometry. Connected-route checks require actual contact with every intended stage, each authored split and zero teleports. A synthetic controller reaching the finish is not proof that a human will enjoy or easily read the line.

Sixteen recent courses offer **Watch an example line**, including all six physical redesign candidates, the four Switchyard and two Tenfold routes and the three long canyon expeditions. The theatre generates and exactly verifies an ordinary-input reference in the current browser. These recordings are labelled controller demonstrations and never submitted as PBs. Select **Race this line** to load its exact course and start your own attempt against the optional ghost. An imported or unfinished verified recording can also be a target; its source status and recorded duration remain visible.

## Clean runs, splits and ghosts

A clean finish must replay its recorded inputs through the authoritative simulation and match its integrity checks before becoming a PB. Run identity includes the exact accepted course content, physics version, tick rate, effective movement settings and a conservative browser-identifier partition. A verified portable target keeps its original optional fields; inserting defaults would create a different identity. Browser updates can begin a new PB class. The browser identifier is hashed as part of settings; it is not proof that two numerical runtimes agree.

PBs, settings and the Workshop draft stay in this browser's local storage, with visible warnings and a session-only fallback when storage is unavailable. They are not synchronized across devices. Export valuable courses and replays before clearing browser data.

Splits show cumulative and segment timing, route, speed and compatible PB deltas. Results show maximum speed, falls, a speed trace and major losses. Ghosts are visual, non-colliding and optional: choose a compatible PB, the previous attempt or an imported verified replay. Imports never promote themselves into PB records.

The replay format records run-length-encoded inputs and view direction, discrete events, integrity checkpoints and sparse ghost samples. It is bounded to fifteen minutes. Exact self-replay is tested in Node, Chromium and Firefox. Some cross-engine imports are rejected because their floating-point states differ slightly. The verifier does not conceal that distinction with a tolerance. [Run-system details](docs/surf-renaissance-001/RUNS-REPLAY-AND-FEEDBACK.md) describe identity, persistence and verification limits.

Choose **Replay & analyse** after a finish, or open `replay-theatre.html` to inspect a local PB, recent attempt or imported recording. The theatre verifies original inputs, then provides scrubbing, tick stepping, five spectator cameras, speed/contact charts, authored splits, compatible reference comparison and CSV. Its contact inspector reconstructs a bounded window of actual contact normals, velocities and swept paths around a selected tick. Shared route prefixes, completed branches and discontinuities remain distinct in analysis. A portable run bundle includes the exact course. Playback never writes PBs or infers clean eligibility from input verification alone.

`collection.html` keeps multiple authored/custom courses with geometry previews, favorites and compatible PBs. Save a Workshop map, load it without overwriting the active draft, exchange bounded compressed links, or import/export entire course packs. The [collection guide](docs/COURSE-COLLECTION.md) explains IndexedDB persistence, atomic imports, portability and limits.

## Course Workshop

Choose **Edit this course** or open `workshop.html`. The Workshop edits the same schema compiled by the game. It provides viewport selection, colored transform handles, exact numeric values, stage/object groups, grid/angle snapping, orthographic views, framing, linked-section copy/paste, route links and bounded atomic undo/redo. Entry/exit handles edit width, slope and banking; joined profile edits can preserve adjacent seams.

Author ramps, ribbons, banked arcs, waves and bowls; add solids, boosters, teleports, splits, recovery checkpoints, void and LAB-only gravity volumes. Moving objects use a bounded analytic translation/yaw descriptor. Surface classes remain small: surf, ice, grip and bounce.

Attach machinery or a gate directly to a visible stage face. The viewport picker previews the object and its height offset; precise along/across fields remain available. Parent profile changes move the base placement, while authored motion retains its world axes and phase. Detaching preserves the resolved pose. This is bounded course authoring without a runtime object hierarchy.

The selected-stage practice controls launch the exact stage, face and speed as an assisted entry. **Edit full course** returns to the original saved draft and its edit history.

**Save draft → Playtest → Escape → Workshop** is the intended loop. JSON upload/download and drag/drop provide portable course sharing. Seeded generation and mutation produce normal editable documents, including their seeds. Validation reports topology, geometry, spawn/arrival overlap and complexity problems; it does not prove human completion. Limits remain 64 stages, 128 authored objects and 12,000 collision triangles. See the [Course Foundry guide](docs/COURSE-FOUNDRY.md) for controls, schema and exact behavior.

## Physics Laboratory

`lab.html` exposes eighteen experiments: the original air-acceleration primitive plus actual-game ramp entry, seam, curve, bank, booster, teleport, jump, moving platforms, rotor and LAB gravity specimens, with matched transitions and adversarial interactions. Record and scrub a trajectory, inspect exact collision responses, pan/zoom four spatial views, compare 66/100 Hz at shared elapsed times, and export scenario JSON or trajectory/contact CSV. A cancellable heading/speed study runs up to fifty cells across both rates; select a cell to reproduce its full trajectory. It distinguishes ramp contact from an airborne exit-plane crossing. The [laboratory inspection guide](docs/laboratory-inspection.md) explains the measurements and their limits.

`physics.mjs`, `collision.mjs`, `simulation.mjs`, `scene-objects.mjs` and `scene-compiler.mjs` remain separable, renderer-free modules. A static AABB tree reduces collision candidates; moving geometry uses bounded relative sweeps. Ramp contact uses a swept support point and solid boxes use player padding. This is a coherent surf controller, not a general rigid-body engine or exact Source-engine reproduction. See the [movement contract](docs/evidence/movement-contract.md) for tolerances, budgets and approximation boundaries.

## Development and qualification

```sh
npm ci
npm test
npm run test:modules
npm run test:witnesses
npx playwright install chromium firefox
npm run test:browser
npm run test:product
npm run test:workshop
node renderer-browser.test.mjs
npm run test:lab
npm run test:firefox
npm run test:performance
npm run build
npm run check:bundle
```

On Linux CI, Playwright installs its system dependencies with `--with-deps`. Browser specimens start their own local server and close it afterward. Do not launch several software-WebGL specimens concurrently on a constrained host.

The `Qualification` workflow gates Node regression suites, all new-course witnesses, real Chromium game/Workshop interaction, renderer resource checks, Firefox/Chromium Laboratory UI and numerical replay checks. It then builds, verifies and browser-tests the offline owner package. Download the `websurf-owner-evaluator-*` artifact from the successful candidate workflow. Separate evidence artifacts preserve measurements and screenshots.

Firefox JavaScript/module/API and Canvas2D Laboratory coverage is distinct from physical Firefox GPU acceptance. Hosted graphics-process failures are recorded as incomplete evidence, not silently classified as an application regression or success. See [qualification and disposition](docs/QUALIFICATION-RENAISSANCE-001.md) and the [owner test guide](docs/OWNER-EVALUATOR.md).

## Scope

This candidate adds no multiplayer, accounts, remote leaderboard, general physics engine or arbitrary mesh importer. It uses no service worker: replacing the folder and restarting its no-cache server avoids an opaque cached-version path. The static package can also be hosted by an ordinary HTTP server.

Original course geometry and readable movement come first. Experimental gravity and moving surf lines remain explicitly LAB. Physical browser assessment remains part of evaluation; source admission follows the owner-authorized mergedown described above.

## Settings graphics integration

The previously qualified SURF-SETTINGS-001 settings build was admitted via PR #6. This separately reviewable successor adds a 50–150% scale after the device pixel ratio cap (effective ratio limited to 2), an optional performance overlay with recent callback p50/p95, CPU submission duration, drawing-buffer size and active physics profile, and optional opaque-depth-aware DOF. Existing preferences migrate with the historical resolution, telemetry visible and DOF disabled. DOF uses a lazily allocated linear HDR color/depth framebuffer, bounded 4/8-tap depth-aware filter and final tone mapping/color conversion. Transparent cues inherit underlying opaque depth; the offscreen path has no MSAA. Reduced motion and overview suspend it; unavailable HDR/depth targets fall back to direct rendering. No new movement semantics. Callback intervals under 500 ms are sampled; CPU submission duration is not GPU completion or monitor scanout. Neither scheduler disables compositor VSync. Exact successor hosted graphics qualification and physical owner review remain required.
