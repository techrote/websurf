# Stable build qualification

A commit is **qualified** only when the GitHub Actions `Qualification` workflow passes both jobs.

## Automated gates
- Physics primitive regressions.
- Swept collision regressions.
- Scene compiler and schema regressions.
- Chromium and Firefox module loading.
- All nine courses initialise, expose finite state, and contain collision triangles.
- Physics Laboratory single-step smoke test.
- All six Workshop templates load.
- Workshop validation and local-save round trip.
- No browser page or console errors during smoke coverage.

## Manual acceptance
Automated qualification cannot establish surf feel. Before release, physically play Training Ridge, Tenfold Junction, Machine Drop, Fruit Chambers and Vegetable Foundry at 66 Hz. Verify smooth ramp contact, expected teleport direction, boosters, checkpoint recovery, finish detection, and no visible frame-time regression.

Do not call a commit stable if either automated job is red. Record the qualified commit SHA when both jobs are green.
