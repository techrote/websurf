# WebSurf release qualification

## Candidate
A candidate is release-ready only when the `Qualification` workflow passes in full on its PR head and the manual acceptance checklist has no blocker.

## Automated release gates
- Node 22 physics primitive regressions.
- Swept collision boundary/high-speed regressions.
- Scene compiler, schema, topology and deterministic compilation regressions.
- Chromium/WebGL runtime smoke under Playwright on pinned Ubuntu 24.04.
- All nine courses initialise, expose finite position/velocity, and contain collision triangles.
- Physics Laboratory loads and executes a deterministic single tick.
- All six Workshop templates load and validate.
- Workshop local-save round trip.
- Browser module graph imports successfully for all application modules.
- No page or console errors during the Chromium runtime smoke.

## Browser support qualification
Chromium receives the full automated WebGL runtime gate. Firefox remains a supported target but GitHub-hosted Linux Firefox cannot create a WebGL context in the current runner environment (FEATURE_FAILURE_WEBGL_EXHAUSTED_DRIVERS); therefore Firefox rendering requires the physical acceptance pass rather than being falsely reported as an application failure. Module/API compatibility remains covered independently.

## Manual release acceptance
On desktop Firefox and Chromium, play Training Ridge, Tenfold Junction, Machine Drop, Fruit Chambers and Vegetable Foundry at 66 Hz. Verify:
- pointer lock, WASD/mouse steering, jump and restart;
- smooth sustained ramp contact and no obvious seam snagging;
- teleport activation/orientation and booster direction;
- checkpoint recovery and unranked assisted-run indication;
- finish detection and personal-best persistence;
- Course Workshop edit -> save -> playtest round trip;
- no persistent console errors or visible frame-time regression.

## Evidence
Qualification run #43 is the first fully green automated release gate: both `node-regressions` and `browser-smoke` passed. Record the final merged SHA after this qualification-only PR is merged.

## Release grading
**Automated engineering gate: PASS.**
**Release candidate: QUALIFIED pending physical acceptance of surf feel and Firefox WebGL on real hardware.**

No automated suite can establish subjective movement feel. A professional release claim must preserve that distinction rather than treating CI as physical acceptance.
