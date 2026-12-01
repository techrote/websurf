# Owner evaluator — SURF-RENAISSANCE-001

**Disposition: Draft/HOLD. No automatic merge.** This assessment must happen on the owner's physical desktop browser. Automated cloud completion, rendering, timing and replay results do not substitute for it.

## Open the candidate

Download and extract the `websurf-owner-evaluator-*` artifact from the successful candidate GitHub Actions run. The package's `build-manifest.json` identifies the exact source commit and checksums. Keep the whole folder together.

Run `start-websurf.cmd` on Windows or `sh start-websurf.sh` on macOS/Linux. The scripts require an installed Node.js 22+ or Python 3 runtime. Alternatively run `node tools/serve.mjs` or `python3 tools/serve.py`. The Windows wrapper is supplied for convenience but has not been physically qualified in this cloud mission.

Open **http://127.0.0.1:4173/evaluator.html**. This page provides links, per-check observations and JSON export. It begins unevaluated. Saving a form does not approve or merge the candidate. Reports stay local until you choose to share the exported file.

Use the same server origin and port when comparing attempts; browser local storage belongs to that origin. Run the assessment once in current desktop Chromium and once in Firefox. Record the versions, OS, GPU, monitor refresh rate, render density and any extension/driver issue you encounter. Avoid private mode if you want the PBs and draft to survive closing the browser.

## A focused physical pass

The order deliberately starts with familiar movement, then adds geometry, machinery, competition and authoring. Spend longer on a failing section; completion of every difficult course is not required to report useful feel evidence.

| Check | Action | What to record |
| --- | --- | --- |
| Original reference | Ride Training Ridge at 66 Hz, restart and repeat at 100 Hz | Does control remain recognizable? Any adhesion, edge-release or speed-preservation regression? |
| Conventional line | Ride Glass River; inspect Cathedral's overview and first chambers | Are the face, next transfer and recovery path readable at speed? |
| Technical line | Try Helix, then Needle if comfortable | Does steering track the arc? Any seam snag, surprising contact or abrupt velocity change? |
| Machinery | Ride Foundry II; observe an obstacle cycle before entering | Does visible geometry match contact? Any sticking, crushing without clear cause or teleport surprise? |
| Chase yourself | Finish a clean course, restart with PB ghost; export/reimport its replay | Does the ghost track the run? Are splits and PB deltas useful? Does an assisted attempt stay out of PBs? |
| Editor loop | Edit Glass River, drag/duplicate an object, undo/redo, save, playtest, Escape and return | Is the draft restored? Do handles feel spatial? Can you adjust a failure quickly? |
| Curve and transfer | Compare a ribbon, Helix arc and Tidal Bowl in the Workshop/game | Any visible collision disagreement, sticky seam, unreadable normal or edge catch? |
| Experimental LAB | Try Tidal Bowl and Pendulum | Is the LAB/assisted state clear? Which movement is promising, frustrating or redundant? |
| Firefox | Repeat reference, machinery, replay and Workshop in physical Firefox WebGL | Rendering, mouse lock, fullscreen, audio, GPU/driver behavior and repeatability |
| Chromium | Repeat the same subset in physical Chromium | Differences in input latency, frame pacing, geometry, UI and CPU/GPU load |

For movement, report the course, tick rate, route/stage, approximate speed and whether the problem repeats. For stutters, note whether the first visit differs from warmed repeats and whether lower render density helps. For a contact failure, save the course JSON or replay if possible; a screenshot alone may not establish its geometry or timing.

## Controls and validity

Click **Ride the line** to capture the mouse. **A/D** strafe, mouse steers, **W/S** remain available, **Space** jumps from ground, **R** restarts and **Esc** releases pointer lock. All bindings can be changed in the setup panel. The camera has configurable FOV and sensitivity; reduced motion disables presentation effects without altering physics.

Pausing, focus loss, falls, recovery and excessive render backlog mark an active run assisted. Restart clears that attempt. Standard clean finishes verify their recorded input before replacing a PB. LAB runs cannot make clean PBs. Browser identity, tick rate, physics version and course changes partition records. A replay from another engine may be rejected even when its visible trajectory is nearly identical.

You can deliberately pause one attempt and finish it to check exclusion. Do not interpret a successful assisted finish as a competitive result. A slower cloud host marking runs assisted is a visible validity boundary, not permission to compare interrupted runs silently.

## Questions that determine the next decision

- Does the original movement still feel right, especially first ramp entry and controlled edge exit?
- Are curves and cross-ramp transfers skillful and predictable, or merely awkward?
- Do mouse capture, sensitivity and camera response remain precise?
- Can you read surface direction, route choice, portals and machinery in time?
- Does audio help perceive speed/contact, and does reduced motion remain comfortable?
- Are any stutters repeatable after warm-up? Which course, settings and browser produce them?
- Can you edit the part that failed and resume play without losing work?
- Which new courses should be promoted, revised, kept in LAB or rejected?

## Acceptance boundary

The evaluator records observations and an explicit physical-desktop assessment; it does not change GitHub state. Keep Draft/HOLD until the owner has reviewed the movement, visuals, performance and Firefox GPU behavior. A later promotion or merge must be an explicit owner decision based on this candidate's identified build.
