# Qualification and disposition — SURF-RENAISSANCE-001

**Draft/HOLD. Owner physical desktop-browser acceptance is pending. No automatic mainline merge.**

The qualification workflow checks the candidate commit itself, not an implicit merge commit. Every lane clears its generated evidence before testing and records the checkout commit/tree and workflow context. A failed job therefore cannot upload an old committed PASS as a new result. The owner package is built only after all three engineering lanes pass, then its extracted static files are browser-tested again. Its manifest contains the source commit and file checksums.

## Evidence map

| Area | Engineering evidence | Boundary |
| --- | --- | --- |
| Movement primitives | Original physics, swept volume and scene compiler regression suites | Explicit WebSurf semantics, no Source equivalence |
| Integrated collision | 41 adversarial simulation groups plus 13 causal-boundary groups: high-speed solids, triangles, seams, corners, finite contact constraints, portals, boosts, dynamic contacts, edge release and explicit work limits | Support-point ramp model and bounded kinematic approximations |
| Courses and authoring | 25-course compile/serialization checks, exact original geometry fixtures, 288 connected construction cases, 100 generation/mutation samples, attached objects, direct profile/picking controls and atomic history | Validation cannot prove human completion or good design |
| Reachable authored routes | 66 ordinary-input witnesses cover all 25 courses and 33 finite routes at 66/100 Hz, with no falls or invalid states | Synthetic controllers; connected routes additionally require every physical stage; LAB policy still excludes PBs |
| Runs and ghosts | 15 product regression groups; actual-game short-course finish, replay, PB, assisted exclusion, storage, imports, options, audio and pointer lock | Local integrity, not cryptographic anti-cheat or network competition |
| Chromium application | Full course catalog, visible WebGL, recorded keyboard input, accelerated Glass River finish, responsive layout, Laboratory and Workshop playtest | Cloud software renderer; no physical latency/feel acceptance |
| Workshop | All templates, numeric/direct edits, object operations, history, invalid import, save/load, selected-stage practice, rejected practice URLs and full-draft game roundtrip | Latest workflow result and its current-job evidence are authoritative |
| Replay theatre and racing | Exact input reconstruction, contact inspection, route-aware analysis, recent attempts, 16 example route/rate pairs and actual theatre-to-game target handoff with cancellation and storage fallbacks | A verified recording is not evidence of human play or clean eligibility; target context remains separate from the player's run |
| Renderer | Full catalog, dynamic transforms, nonempty pixels, repeated resource disposal, lighter gate cues, bounded labels and near-camera ghost fade | Visible screenshots are specimens, not a subjective quality verdict |
| Firefox and Chromium numerical behavior | Three full-course replay specimens, eighteen Laboratory modes, a bounded fifty-cell study and curated example reconstruction in each engine | Firefox GPU/WebGL acceptance remains physical and separate |
| Evaluator | Source and packaged forms, content-scoped persistence, exact build/protocol capture, attestation classification, JSON download and compact-layout checks with WebGL disabled | Reports preserve HOLD and cannot grant acceptance or merge |
| Static package | Local import graph, checksums, Node/Python HTTP servers, no external executable resources, browser test with nonlocal requests blocked | Requires local HTTP and an installed runtime; Windows wrapper not physically tested |

The workflow is the reproducible gate. Checked-in JSON and images preserve prior cloud specimens; consult their scope and the new run's provenance before using a number as current evidence. Tests that fail retain partial results rather than a synthetic success.

## Representative cloud observations

At the original 18-course checkpoint, the retained standalone renderer specimen used Chromium/SwiftShader at 1440×900 with render density 1. All overviews performed visible rendering, with 7–36 draw calls. Foundry II used 36 draws and five moving objects. Tidal Bowl was the largest overview at 3,312 rendered triangles. Returning to Training Ridge after three full catalog cycles stabilized at six geometry resources and three textures. These counts describe that historical snapshot. The current workflow regenerates the expanded catalog evidence; its source hashes and job context identify the measured version.

The Node stress specimen has 64 stages, 128 authored objects, 4,096 collision triangles, 4,224 collision records and 16 moving objects. Over 4,000 ticks per rate, mean candidate counts were approximately 32.8 at 66 Hz and 30.8 at 100 Hz, with a peak of 88 and no exhausted contact budget. Timing varies with JIT warm-up and host scheduling; these counts are more portable than its wall-clock values. See `docs/evidence/movement-stress.json`.

A separate, short actual-application browser performance trial used Chromium 141.0.7390.37, ANGLE/Vulkan/SwiftShader, 1280×720, density 1 and 66 Hz. Its 1.5-second measured windows showed the following:

| Automatic-launch workload | Frame p50 | Frame p95 | Frame max | Simulation-step p95 |
| --- | ---: | ---: | ---: | ---: |
| Training Ridge | 33.3 ms | 200.0 ms | 300.1 ms | 0.2 ms |
| Glass River | 16.8 ms | 133.3 ms | 183.3 ms | 0.9 ms |
| Foundry II | 16.7 ms | 100.0 ms | 183.3 ms | 0.9 ms |
| Generated stress | 16.8 ms | 200.0 ms | 283.3 ms | 2.2 ms |

These short windows had only 23–45 frame samples each. Cloud scheduling and software rendering dominate their variability. Training exceeded the backlog threshold and correctly became assisted. The initial harness requested D, but the recorded trajectory matched the no-strafe reference; the retained evidence explicitly labels the workload automatic-launch. The updated harness verifies recorded strafe before claiming a steering workload. See `docs/evidence/browser-performance/README.md` and the generated current-job report. No 60 FPS or owner-device performance claim follows from these numbers.

## Replay portability

Under movement v4, Node, Chromium and Firefox each exactly verified their own recordings for Helix at 66 Hz, Foundry II at 66 Hz and Tidal Bowl at 100 Hz. The tested browser specimens reached the same finish ticks as Node with no falls or invalid state. Exact Node replay imports were rejected by both browsers: final position residues were approximately 1.4e-14 to 4.9e-12 world units. The verifier intentionally does not hide these differences with a tolerance.

The supported promise is exact verified local replay in the tested runtime. Runtime identity is conservatively partitioned by a hashed browser identifier, alongside course, physics, rate and effective movement settings. This can split equivalent runtimes and cannot detect every possible engine change. Strict verification remains authoritative. Cross-browser exchange may be refused. See `docs/evidence/cross-engine-replay.json` and the run-system guide.

## Hosted limitations and unqualified acceptance

The cloud executor temporarily disconnected during the mission; the checkout later returned intact and was published before further expansion. Some subsequent local Chromium application/Workshop attempts terminated their graphics process or target before completing. Those local attempts are incomplete, not PASS, and no reproducible application exception was inferred from the graphics-process termination. Other focused renderer, product, Laboratory and performance specimens completed. The expanded CI gate runs in a separate, identified host and must be evaluated independently.

No physical owner desktop, mouse, monitor, audio device or Firefox GPU was available. The owner must still evaluate first-ramp feel, seam/edge behavior, mouse precision, speed perception, route readability, Workshop manipulation and repeated frame pacing. The evaluator starts unevaluated and cannot grant acceptance.

## Experiment disposition

| Disposition | Included work | Rationale |
| --- | --- | --- |
| PROMOTE into this candidate | Explicit contact constraints and causal boundaries, spatial profile/picking tools, local collection/attempts, exact replay racing, Lab inspection, offline assets; Glass River, Cathedral, Switchyard, Momentum Garden, Loom, Spiral Atrium, Braid Junction, Counterweight, Meridian, Spillway | Coherent implementation and repeatable engineering evidence; owner approval still required |
| CANDIDATE | Helix, Needle, Foundry II; rotating/oscillating machinery; constrained generation/mutation beyond the witnessed seeds | Useful playable geometry, with approximation and human-readability questions remaining |
| LAB | Tidal Bowl gravity, Pendulum moving surf lines, Springwell bounce relay, optional generated crest-skip branches | Explicitly experimental; one observed branch/rate completion is not a general human-completion guarantee |
| REJECT / defer | Opaque general physics engine, arbitrary mesh import, backend leaderboards/accounts, automatic main merge, tolerance-based replay acceptance, PWA cache layer | Outside the mission's movement-first scope or unsupported by current evidence |

The owner test route and requested observations are in `docs/OWNER-EVALUATOR.md`. A later acceptance decision should identify the package manifest's commit and record the tested browser/device configuration.
