# WebSurf cumulative PR review and reconciliation

## Reviewed source

This report covers the 15 original open pull requests, **#8 through #22**, and the Windows launcher already admitted through [#23](https://github.com/techrote/websurf/pull/23). The review prepared one cumulative implementation while retaining each original PR head and the preceding cumulative candidate as ancestors.

**Owner direction, 6 December 2026:** review, fix, reconcile and merge all open PRs. This supersedes the earlier Draft/HOLD and no-merge directions for this mergedown. Historical programme reports remain evidence of their recorded checkpoints; physical desktop assessment remains separate from source admission.

The qualified cumulative implementation tree is `958c472e2a92dbaae2009c38a3cf6b5f548723f4`, published as [commit `7adbabf47a8a`](https://github.com/techrote/websurf/commit/7adbabf47a8a06e83c9141c9c3ceeabf1dcbef50) on PR #22. Local execution used equivalent commit `7355180e858603e72d660c40749df6e9a31731ee`. The reconciled #9 checkpoint was independently tested locally as `c6a28ffc6aaf3f6fe4955f8c7c952c13afbbc550` and published as [commit `c8efc10e6b30`](https://github.com/techrote/websurf/commit/c8efc10e6b301f5ca69670fd37e6822cd6e8b4b4) with tree `48a79782f1f4ed10cf908606e32cd9930f4520ec`. The admitted launcher/settings mainline ancestor is [commit `75073f908ba0`](https://github.com/techrote/websurf/commit/75073f908ba0fa4a79a872d77c07b5a0fe2f52ca).

These are source identities, not a claim that every remote merge or current-head CI job has completed. Check the [pull request list](https://github.com/techrote/websurf/pulls) and [Actions results](https://github.com/techrote/websurf/actions) for the live completion state. A subsequent report or CI-only commit may change the final source identity without changing the qualified runtime.

The final delivery revision includes this report, current-disposition documentation, package inclusion checks and a mandatory native-backend CI guard. Its runtime files remain unchanged from the qualified checkpoint. The extracted package's `build-manifest.json` identifies its precise delivery commit, source tree and checksums.

## Donor inventory

| PR | Retained contribution | Reconciliation treatment |
| --- | --- | --- |
| [#8](https://github.com/techrote/websurf/pull/8) | Render scale, optional depth of field, telemetry and persistent graphics controls | Manually integrated with the sibling renderer architecture in #9. |
| [#9](https://github.com/techrote/websurf/pull/9) | Xenoscape environments, WebGL/native WebGPU selection, profiles, authoring and initial expeditions | Renderer ownership reconciled; later replay-attempt persistence fix backported before admission. |
| [#10](https://github.com/techrote/websurf/pull/10) | Renderer performance and ten-expedition convergence | Retained cumulative source; comparative CI split by backend and allowed sufficient software-adapter sample time. |
| [#11](https://github.com/techrote/websurf/pull/11) | Conservative cloud-kernel acceleration | Source retained; specialist qualification remains active after retargeting to main. |
| [#12](https://github.com/techrote/websurf/pull/12) | Geological material optics and stable-frame cache improvements | Source retained; material comparison jobs isolated and allowed complete samples. |
| [#13](https://github.com/techrote/websurf/pull/13) | Depth reconstruction and Grand Descent research | Product qualification remains automatic; the known-adverse route study remains an explicit, strict research run. |
| [#14](https://github.com/techrote/websurf/pull/14) | Four-lane Grand Descent study | Negative research retained outside the shipped and demonstration catalogues; bounded two/four-lane and catalogue-isolation regressions added. |
| [#15](https://github.com/techrote/websurf/pull/15) | Qualified Open Valley route research and ordinary-input predictive guide | Reconciled with sibling #14 without registering the failed research route. |
| [#16](https://github.com/techrote/websurf/pull/16) | Open Valley catalogue admission, scenery and replay delivery | Exact route retained; long replay qualification retained. |
| [#17](https://github.com/techrote/websurf/pull/17) | Amber, Prismatic and Celestial expedition research | Exact route generators and primary guides retained. |
| [#18](https://github.com/techrote/websurf/pull/18) | Three Grand routes, regional sidecars and clear-air compositions | All 48 courses, 30 presets and 14 sidecars retained; extracted package gate now includes Open Valley and Grand Portfolio replay controls/export. |
| [#19](https://github.com/techrote/websurf/pull/19) | Style-selective material evaluation and terminal-mip reuse | Exact material implementation retained. |
| [#20](https://github.com/techrote/websurf/pull/20) | Geological massifs and basins | Geometry retained with the corrective shading in #21. |
| [#21](https://github.com/techrote/websurf/pull/21) | Cheap opaque geological shading and depth-efficient terrain order | Exact corrected terrain implementation retained. |
| [#22](https://github.com/techrote/websurf/pull/22) | Opaque native foreground specialization and coherent draw submission | Exact native shader/driver implementation retained. |

## Concrete fixes and preserved behavior

**Graphics settings now survive renderer transitions.** The independent render scale applies during initial creation, resize, WebGPU candidate initialization and backend replacement. Depth-of-field resources are disposed with their WebGL owner and recreated when returning to WebGL. The application retains both telemetry additions and Xenoscape controls, including the actual rendering resolution and CPU submission measurements.

**Depth of field has explicit availability.** Its existing implementation works with WebGL and the Classic environment. XenoFX composition suspends it, and native WebGPU reports that WebGL/Classic is required. Restoring Classic and WebGL reactivates the saved preference. The integration does not bypass Xenoscape rendering to apply the older postprocess. Actual antialias diagnostics account for the non-MSAA depth-of-field target.

**Replay attempts survive transient storage failure.** The later `fb6a931` correction was backported into the reconciled #9 candidate. Independent extracted-package testing then retained an actual completed 1,718-tick run through navigation and exercised the storage fallback.

**The Windows launcher remains in the package.** `000PLAY.bat` is byte-for-byte identical to the launcher admitted on main and is included in the checksummed build. Its SHA-256 is `7f693f97393d0d639fabd5f158a40549899b8935760357f2d1cb564fed466694`.

**Retargeting preserves specialist CI.** Workflow triggers include main and the relevant PR edit/ready events. Comparative renderer/material jobs retain their assertions and complete sample requirements while separating backend workloads and extending the per-sample software-renderer budget. The generic package job now checks both families of long replays on the extracted distribution. Its existing 15-minute limit was retained: historical package, Grand Portfolio and Open Valley command durations imply approximately 8 minutes 51 seconds combined, leaving more than six minutes of headroom.

**Native transition coverage cannot pass through fallback alone.** The final rendering job sets `WEBSURF_REQUIRE_WEBGPU=1` for both renderer lifecycle tests. Independent local testing already passed with actual native switches; the new CI guard preserves that requirement on hosted runners.

## Validation completed

| Validation | Result and scope |
| --- | --- |
| Final cumulative Node regression | **225/225 passed** in 87.9 seconds on the final runtime source. The subsequent merge changed only workflows, research documentation and a new research test. |
| Research-isolation regression | **2/2 passed** on final `7355180`: the adverse Grand Descent is absent from both shipped and demonstration catalogues; two/four-lane specimens remain bounded and distinct. |
| Graphics settings integration | **Passed** on the reconciled #9 runtime, unchanged in the final candidate: actual WebGPU/WebGL transitions, 50%/75% scale, Classic DOF, XenoFX suspension/restoration, one live canvas, stable resources and unchanged simulation. |
| Existing renderer and product tests | **Passed** on the reconciled #9 candidate. |
| Extracted #9 application package | **Passed** across all 39 then-available courses, all Workshop templates, durable completed-run retention, practice and blocked-session fallback. |
| Final cumulative browser/package qualification | **Passed** on `7355180`: actual native graphics/DOF transitions, product settings UI, the extracted 48-course application, six Grand Portfolio replay theatre cases, and Chromium/Firefox numerical self-replay. |
| Final package construction | **232 checksummed files passed**; local module imports and both Node/Python portable servers passed. Final build was created from a clean worktree. |
| Original-source preservation | Core simulation, replay, course catalogue, route construction, sidecars, formation geometry, material shaders and native WebGPU driver are unchanged from original #22 where applicable. |
| Catalogue and material inheritance | **Passed** against exact #21 source `59f290e24d42ae90663b488ca78cf3ffb1afcf54`: 48 course documents, 30 presets, 14 sidecars, every formation mesh and both material shader functions. |
| Final movement and exact replay | **8/8 input-only movement witnesses and 8/8 exact replay verifications passed** on final `7355180`, covering Open Valley and all three Grand routes at 66/100 Hz. All primary guides passed; complete ordered stage contacts/splits, no falls, portals, invalid/assisted state or omitted observations. |
| Ancestry | All 13 staged #10–22 candidates retain their original PR head, the preceding cumulative candidate and admitted settings/launcher main ancestry. |

Final catalogue digests from the executed inheritance check:

- Courses: `ff3869fe8690695e0e4a97ce50d4d26c3645420291f7a0cdadb970e8b3decae0`
- Presets: `3a32c4a92957898a1f0ba97b4a5f10b20950e9e950a3621262236708dfc0a6e0`
- Sidecars: `5635e27ccb25182ce602b5c8b7c408304321bd2bfdc9168c80bff34441a2af53`

The independent final movement and exact-replay campaign reproduced the recorded route durations and tick counts:

| Route | Stages | 66 Hz | 100 Hz |
| --- | ---: | ---: | ---: |
| Open Valley Descent | 58 | 11,835 ticks / 179.318 s | 17,219 ticks / 172.190 s |
| Amber Switchbacks | 52 | 10,273 ticks / 155.652 s | 14,947 ticks / 149.470 s |
| Prismatic Longwater | 64 | 12,649 ticks / 191.652 s | 18,299 ticks / 182.990 s |
| Celestial Escarpment | 46 | 9,094 ticks / 137.788 s | 13,331 ticks / 133.310 s |

The catalogue witnesses and independently recorded primary-guide runs agree on every route's exact document hash and tick count. The separately validated frozen theatre examples use their existing recorded input streams and can therefore have different durations. Commands, run from an isolated checkout of the stated final source:

```sh
node tools/xenoscape-012-inheritance.mjs ../inheritance-baseline
WITNESS_COURSES=open-valley-descent,amber-switchbacks,prismatic-longwater,celestial-escarpment node tools/movement-witness.mjs
node tools/xenoscape-006-open-valley-study.mjs
node tools/grand-portfolio-study.mjs
```

The inheritance baseline is exact `59f290e24d42ae90663b488ca78cf3ffb1afcf54`. Final cumulative extracted-package/UI qualification subsequently passed on the same runtime, as recorded above. Remote GitHub checks and the final merge outcomes remain separately recorded in GitHub.

## Known limits and negative research

Hosted software rendering establishes implementation behavior, shader validity, resource ownership and package operation. It does not measure the owner's TITAN RTX, Windows Firefox presentation rate or subjective riding/visual acceptance. No physical-device FPS claim follows from these tests.

The earlier four-lane Grand Descent campaign failed all 36 configuration/guide pairs at the required two-rate admission gate. That result remains negative. The study code and evidence are preserved for reproducibility, its workflow remains manually runnable with strict assertions, and the failed course is not added to the product. The qualified Open Valley and three later Grand routes are separate documents with independent witnesses and replay checks.

Historical PR #20 added substantial render cost. The cumulative candidate retains #21's corrected terrain material rather than admitting #20's expensive presentation as the final state. Earlier performance observations remain tied to their recorded source and software adapter; no new speedup is inferred from the mergedown alone.
