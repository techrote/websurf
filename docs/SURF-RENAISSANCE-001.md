# SURF-RENAISSANCE-001

## Intake

- Repository: `techrote/websurf`.
- Accepted intake: `d2adda10ff61881e938498680740ae0953113c1d`.
- Candidate branch: `renaissance/surf-renaissance-001`.
- Date: 1 December 2026 (Europe/London).
- Disposition: **Draft/HOLD**. No automatic mainline merge.
- Baseline Node physics, swept-volume and scene compiler regressions passed.
- Preserve the nine existing courses and the fixed-tick explicit movement model.

## Ownership

The principal integrates the application, presentation, distribution and
qualification. Exactly three concurrent subagents own movement/collision/lab,
course geometry/Workshop/content, and run/replay/audio/settings respectively.
They share one checkout and one mission branch with disjoint file ownership.

## Integration contracts

- The schema retains existing stage arrays and version-1 map import. Expanded
  documents use bounded version-2 metadata and object descriptors.
- Scene compilation is separate from simulation and rendering.
- Simulation takes compiled geometry and fixed-rate inputs, without Three.js.
- Authored moving geometry uses analytic motion sampled from simulation time;
  rendering and collision share that sampler.
- The camera position follows the simulation eye/clearance position directly.
  The accepted blank-render fix must not be regressed with an extra eye offset.
- Competitive identity includes normalized course content, physics version,
  tick rate and physics-affecting settings.
- Ghosts are non-colliding visualization; replay integrity is checked separately.
- Pausing an active run, recovery and LAB mechanics cannot silently become a
  clean competitive PB.

## Evidence boundary

Automated checks can establish functional behavior, deterministic traces and
rendering in the measured cloud environment. They do not establish movement
feel, physical mouse response, owner-device performance, Firefox GPU behavior
or owner acceptance. Subjective acceptance remains open until the owner plays
the candidate on a desktop browser.

The final qualification report and owner evaluator guide accompany the
completed candidate. This intake record is not a claim that planned features
have already passed qualification.
