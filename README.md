# WebSurf — Surf Renaissance

**Follow the face. Carry your momentum. Chase your own line.**

WebSurf is a desktop browser surf game, a spatial course Workshop and an inspectable movement laboratory. Its movement remains explicit JavaScript: fixed ticks, projected air acceleration, swept contact and bounded kinematic geometry. Three.js draws the world; it does not simulate the player.

**SURF-RENAISSANCE-001 is a Draft/HOLD candidate.** Cloud qualification is engineering evidence. Physical mouse response, subjective surf feel, owner-device latency, GPU performance and physical Firefox WebGL behavior still require owner evaluation. This branch must not merge automatically.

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

Windows users can run `start-websurf.cmd`; it selects an installed Node or Python runtime. On macOS/Linux, use `sh start-websurf.sh`. The server implementations are exercised in Linux qualification. The Windows launcher itself still needs physical Windows evaluation.

From a source checkout, `npm ci` installs the pinned browser-test dependency, `npm start` starts the same local server, and `npm run build` assembles `dist/`. `build-manifest.json` records the source commit, whether the working tree contained changes, and SHA-256 hashes of the packaged files. The CI owner artifact is built from an exact checked-out candidate commit after its qualification jobs pass.

## Your first line

Select **Training ridge** for the original reference, or **Glass River** for a broad new descent. Click **Ride the line** to capture the mouse. Move the mouse to steer and use **A/D** to strafe into the ramp face. The controller supports **W/S** movement and **Space** for grounded jumping. Press **R** for a fresh attempt and **Esc** to release the mouse.

The timer advances on simulation ticks. An active run paused with Escape, focus loss or a large render backlog becomes assisted. Falls and checkpoint recovery also make it assisted. Restart for a clean attempt. This deliberately prevents an interrupted or recovered run from replacing a clean personal best.

Open **Practice a section** to choose a stage, surf face and launch speed. Restarts repeat that entry; **Return to full course** restores the normal start. Practice is always assisted and has a separate content identity. From a paused attempt, **Inspect this attempt** opens its recorded inputs in the Replay Theatre even if you have not reached the finish.

FOV, sensitivity, effect intensity, HUD scale, render density, reduced motion, procedural audio and key bindings live under **Comfort, audio & controls**. Presentation settings do not change movement physics. Audio is muted by default and unlocks after a user gesture. Fullscreen has a separate control.

## Eighteen courses

The nine original courses and their catalog indices remain. Training Ridge, Canyon and Velocity retain physical gaps. The new portfolio adds four flowing/route courses, two technical lines, a machinery course and two explicitly experimental LAB courses.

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

Difficulty dimensions describe authored intent, not a measured human skill score. All nine new courses have input-only completion witnesses at both 66 and 100 Hz. A synthetic controller reaching the finish is not proof that a human will enjoy or easily read the line.

## Clean runs, splits and ghosts

A clean finish must replay its recorded inputs through the authoritative simulation and match its integrity checks before becoming a PB. Run identity includes the normalized course content, physics version, tick rate, effective movement settings and a conservative browser-identifier partition. Browser updates can begin a new PB class. The browser identifier is hashed as part of settings; it is not proof that two numerical runtimes agree.

PBs, settings and the Workshop draft stay in this browser's local storage, with visible warnings and a session-only fallback when storage is unavailable. They are not synchronized across devices. Export valuable courses and replays before clearing browser data.

Splits show cumulative and segment timing, route, speed and compatible PB deltas. Results show maximum speed, falls, a speed trace and major losses. Ghosts are visual, non-colliding and optional: choose a compatible PB, the previous attempt or an imported verified replay. Imports never promote themselves into PB records.

The replay format records run-length-encoded inputs and view direction, discrete events, integrity checkpoints and sparse ghost samples. It is bounded to fifteen minutes. Exact self-replay is tested in Node, Chromium and Firefox. Some cross-engine imports are rejected because their floating-point states differ slightly. The verifier does not conceal that distinction with a tolerance. [Run-system details](docs/surf-renaissance-001/RUNS-REPLAY-AND-FEEDBACK.md) describe identity, persistence and verification limits.

Choose **Replay & analyse** after a finish, or open `replay-theatre.html` to inspect a local PB or imported recording. The theatre verifies original inputs, then provides scrubbing, tick stepping, five spectator cameras, speed/contact charts, authored splits, compatible reference comparison and CSV. A portable run bundle includes the exact course. Playback never writes PBs or infers clean eligibility from input verification alone.

`collection.html` keeps multiple authored/custom courses with geometry previews, favorites and compatible PBs. Save a Workshop map, load it without overwriting the active draft, exchange bounded compressed links, or import/export entire course packs. The [collection guide](docs/COURSE-COLLECTION.md) explains IndexedDB persistence, atomic imports, portability and limits.

## Course Workshop

Choose **Edit this course** or open `workshop.html`. The Workshop edits the same schema compiled by the game. It provides viewport selection, colored transform handles, exact numeric values, object multiselection, grid/angle snapping, orthographic views, framing, duplicate/delete, route links and bounded atomic undo/redo.

Author ramps, ribbons, banked arcs, waves and bowls; add solids, boosters, teleports, splits, recovery checkpoints, void and LAB-only gravity volumes. Moving objects use a bounded analytic translation/yaw descriptor. Surface classes remain small: surf, ice, grip and bounce.

**Save draft → Playtest → Escape → Workshop** is the intended loop. JSON upload/download and drag/drop provide portable course sharing. Seeded generation and mutation produce normal editable documents, including their seeds. Validation reports topology, geometry, spawn/arrival overlap and complexity problems; it does not prove human completion. Limits remain 64 stages, 128 authored objects and 12,000 collision triangles. See the [Course Foundry guide](docs/COURSE-FOUNDRY.md) for controls, schema and exact behavior.

## Physics Laboratory

`lab.html` exposes eighteen experiments: the original air-acceleration primitive plus actual-game ramp entry, seam, curve, bank, booster, teleport, jump, moving platforms, rotor and LAB gravity specimens, with matched transitions and adversarial interactions. Record and scrub a trajectory, inspect exact collision responses, pan/zoom four spatial views, compare 66/100 Hz at shared elapsed times, and export scenario JSON or trajectory/contact CSV. The [laboratory inspection guide](docs/laboratory-inspection.md) explains the measurements and their limits.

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

Original course geometry and readable movement come first. Experimental gravity and moving surf lines remain explicitly LAB, and every candidate remains on HOLD until the owner evaluates the physical browser experience.
