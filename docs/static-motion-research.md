# Unused static motion samples: measured candidate

**Disposition: CANDIDATE research, outside production.** The experiment removes unused static triangle-entry pose evaluations, and all tested outputs remain exact. Its measured timing benefit is mixed across courses, so fewer source-level calls are not presented as a general speed improvement.

The current triangle impact path obtains poses at both segment endpoints, then uses them only when the ramp moves. The isolated change guards those two calls with `o.motion`. It does not cache poses, change dynamic calculations, alter contact or trigger arithmetic, or add production observation hooks.

## Exactness and work counts

`node tools/motion-sampling-profile.mjs` instruments a temporary source copy and compares it with ordinary production at every tick. The profile identifies unused static entry calls and repeated dynamic pose evaluations separately. It is a work-count study, not a timing measurement.

`node tools/static-motion-differential.mjs` compares the isolated one-line candidate with current v4 over all 66 catalog route/rate witnesses, 62 frozen input streams, two 4,000-tick stress passages and 512 initialized kinematic cases. It checks complete state, events, metrics and traces exactly. The result is **164,659 exact ticks and 1,475,906 actually eliminated calls**. Both versions retain the same observed invalid states and finite work limits.

For the 100 Hz full course specimens, the profile counted 8,110 unused static entry calls out of 30,292 total pose calls in Spillway, 23,142 out of 128,477 in Foundry II, and 19,998 out of 365,711 in Pendulum. An optimizing JavaScript engine may already inline or eliminate unused work, so fewer calls need not yield proportional elapsed-time savings.

## Paired timing observation

`node tools/static-motion-cost.mjs` uses uninstrumented copies with tracing disabled. It records a fixed ordinary-input workload, then times only `step`. Resets, controller work, assertions and hashing are outside the timed interval. Four passes per implementation alternate which runs first, with 3,000 ticks per pass and 300 warmup ticks excluded. Each aggregate contains 10,800 measured ticks per implementation.

The session reserved an exclusive interval among this mission's browser/Node workloads. Cloud scheduling and garbage collection remain possible sources of noise. The environment was Node v24.22.3 on Linux x64, AMD EPYC 9V74. Every pass and maximum is retained; there is no acceptance threshold or owner-device claim.

| Workload | Rate | Reference p50 → candidate p50, ms | Reference p95 → candidate p95, ms |
| --- | ---: | ---: | ---: |
| Spillway | 66 | 0.030746 → 0.030685 | 0.100608 → 0.075822 |
| Spillway | 100 | 0.023084 → 0.016684 | 0.155850 → 0.056263 |
| Pendulum | 66 | 0.198583 → 0.188999 | 0.353491 → 0.329276 |
| Pendulum | 100 | 0.196660 → 0.186505 | 0.338839 → 0.322706 |
| Foundry II | 66 | 0.054391 → 0.055772 | 0.121899 → 0.140136 |
| Foundry II | 100 | 0.052728 → 0.052658 | 0.119837 → 0.109301 |
| Stress | 66 | 0.176229 → 0.178323 | 0.341564 → 0.340181 |
| Stress | 100 | 0.173092 → 0.173535 | 0.317062 → 0.285220 |

Pendulum's median improvement repeats in all four passes at both rates. Foundry II's 66 Hz median is worse in every pass. Stress medians are approximately flat to slightly higher. Spillway's apparent 100 Hz aggregate improvement is dominated by an unusually slow reference pass, so it is not robust evidence of a large gain. Outliers remain visible: reference maxima include 21.414 ms in Spillway and 24.722 ms in stress; Pendulum 100 Hz reaches 8.483 ms in the reference and 8.384 ms in the candidate.

All timed final states match their recorded reference hashes. The regression is small in absolute terms, but the mixed results do not justify a general performance change near candidate freeze. No cache or further tuning was added to force a positive result.

## Reproduction files

The isolated helper is `tools/static-motion-prototype.mjs`. Reports are `docs/evidence/motion-sampling-profile.json`, `docs/evidence/static-motion-differential.json`, and `docs/evidence/static-motion-cost.json`. They include source/candidate hashes, workload identities and individual outcomes. Production `simulation.mjs` remains unchanged by this experiment.
