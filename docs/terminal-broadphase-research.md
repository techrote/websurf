# Static terminal broadphase: v4 equivalence

The released optimization reduces the number of static teleport, finish, and void volumes offered to the existing exact sweep. It does not change the sweep, collision response, event ordering, public world records, metrics, or physics identity. `websurf-surf-renaissance-4` remains the authoritative identity.

## Candidate rule

At construction, bounded static terminal boxes receive their existing yaw-aware world AABBs and their original trigger-array index. Eight or more eligible static terminals enable a small AABB tree. Each segment queries its world bounds with a **1e-6-unit candidate-only pad**. Surviving records are combined with all unconditional records and sorted by original array index before the existing terminal sweep runs. Fewer than eight static boxes use the original array directly.

Moving terminals are always offered. The current moving-volume primitive sweeps the chord between two local-frame endpoints; a simple world-motion envelope is not an equivalent candidate test. This optimization deliberately leaves that approximation unchanged.

The fast path requires finite positions, dimensions, pivots and computed bounds within ±1,000,000 units; nonnegative dimensions; and a finite yaw within ±360 degrees. Out-of-range records and segments fall back to the original candidate set. The authoring schema is much narrower than that coordinate guard. The pad covers the sweep's near-parallel threshold and floating-point transform roundoff in the exercised bounded domain; it does not enlarge a trigger or alter an accepted hit. The differential evidence below is empirical qualification, not a proof over every floating-point input.

Original order matters even for coincident or duplicate IDs. The tree is a candidate filter only: the existing time/ID selection and stable equal-key ordering remain authoritative. No research counters or hooks are shipped in `simulation.mjs`.

## Frozen reference and reproducible checks

`tests/fixtures/movement-v4-terminal-source.json` contains the exact three unoptimized v4 source modules. Its simulation SHA256 is `a6959bc3e8ba10938b6fdb69197d7df31f5b705efda4333dcb4ee1327a822daf`. The optimized simulation SHA256 is `ba8773229c70718e74237d4f89e9f57e7c03ac8e9671e6ea58527dc842814e5b`. Every proof tool verifies the frozen source hashes before importing an isolated temporary copy.

Run the checks from the repository root:

```sh
node --test terminal-broadphase.test.mjs
node tools/terminal-broadphase-differential.mjs
node terminal-broadphase-browser.test.mjs
```

The browser command requires the project's pinned Playwright browsers. `TERMINAL_BROWSER=chromium` or `TERMINAL_BROWSER=firefox` selects one engine. Its temporary sibling modules are served locally and removed afterward; the normal production module is used for every per-tick comparison. A separate inspection copy exposes read-only candidate/sweep queries. No test hook is added to the application.

## Fresh post-recovery evidence

The executor reset during this mission. Source was recovered and these reports were regenerated against the restored checkout; pre-reset raw timing and matrix reports were not reconstructed from remembered numbers.

| Check | Workload | Result |
| --- | --- | --- |
| Node full differential | 164,825 ticks; all 66 catalog route/rate runs, 62 frozen input streams, two 4,000-tick stress passages, 166 boundaries, 512 initialized kinematic cases | Every authoritative state, event, metric and contact trace exactly matched frozen v4 |
| Node direct queries | 12,001 seeded segment queries, 3,118 accepted original hits | No accepted hit was culled |
| Chromium 141.0.7390.37 | 51,077 ticks; 436 boundaries, 512 kinematic cases, eight Switchyard runs, two stress runs | Exact within-engine equality; no page errors or crashes |
| Firefox 142.0.1 | Same 51,077-tick workload | Exact within-engine equality; no page errors or crashes |
| Chromium direct queries | 12,002 queries, 3,300 original hits | No omitted hit |
| Firefox direct queries | 12,002 queries, 3,285 original hits | No omitted hit |

The browser hit counts differ because near-grazing floating-point results can differ between engines. Each engine compares the optimized and original implementations **inside that same engine**, with `Object.is` for every scalar, including signed zero. No tolerance is used. This is not a claim of cross-engine replay portability or physical Firefox GPU acceptance: these are GPU-disabled mathematical/module checks.

The browser harness divides the workload into bounded phases, yields between groups, records partial progress, and captures unexpected page or browser termination. Its 512 initialized research scenes include intentional invalid states and budget exhaustion; matching their outcomes is an equivalence check, not a claim that every initialized motion is supported or playable.

Raw reports are `docs/evidence/terminal-broadphase-differential.json` and `docs/evidence/terminal-broadphase-browser.json`. Both include source hashes and individual outcomes. The browser report also identifies the actual browser version and user agent.

## Work reduction and remaining scope

In the two fresh 64-terminal stress passages, the original terminal loop would offer 1,197,824 volumes. The isolated observed candidate implementation offered 202, with exact production/reference results. This is a count of avoided narrowphase work, not a frame-rate or elapsed-time guarantee. Small courses preserve the original array path, and moving terminals are not pruned.

Kinematic collision limits remain explicit. This candidate optimization neither cures nor conceals an existing collision-budget, motion-budget, penetration, or carrier-speed rejection. Those need separate phase/velocity research and, if semantics change, a separately reviewed physics revision.
