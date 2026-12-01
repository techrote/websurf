# Browser performance specimen

Disposition: **observational cloud measurement; Draft/HOLD**. One 1280×720 Chromium/SwiftShader trial completed all four workloads without a page crash or WebGL context loss. No repeat GPU trial was performed.

## Method

- Browser: Chromium 141.0.7390.37.
- Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`.
- Actual application, 66 Hz simulation, DPR 1, antialiasing enabled, 20 simulation ticks of warmup and a requested 1.5-second measurement window per workload.
- A real pointer-lock session advanced the application through its normal requestAnimationFrame loop. The retained observations are **automatic-launch trajectories with steering unverified**; see the input audit below.
- One state/resource sample per animation frame; per-tick simulation time is the application timer around `sim.step`. Sampling itself contributes overhead. No screenshots, framebuffer readback or GPU timer queries were used.
- Application source hashes remained unchanged during the trial. The JSON retains those hashes, the executed harness hash, raw samples, browser metadata, camera positions and resource counts.

## Frame and simulation timing

Values are milliseconds. Small sample counts and shared-host scheduling make these useful observations, not statistically stable benchmarks or device-performance promises.

| Workload | Frames | Frame p50 | Frame p95 | Frame max | Sim ticks | Sim p50 | Sim p95 | Sim max |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| training-ridge | 23 | 33.30 | 200.00 | 300.10 | 112 | 0.00 | 0.20 | 4.90 |
| glass-river | 43 | 16.80 | 133.30 | 183.30 | 104 | 0.10 | 0.90 | 4.40 |
| foundry-ii | 45 | 16.70 | 100.00 | 183.30 | 109 | 0.20 | 0.90 | 8.60 |
| stress-64 | 31 | 16.80 | 200.00 | 283.30 | 106 | 0.40 | 2.20 | 4.60 |

A rounded 0.00 ms simulation median reflects the browser timer resolution; it does not mean zero work. requestAnimationFrame intervals measure scheduling/presentation cadence, not isolated GPU duration. Training exceeded the application frame-backlog threshold and became assisted. The generated stress specimen is LAB mode and is assisted by design.

## Geometry and resources

| Workload | Stages | Authored objects | Compiled objects | Collision triangles | Render geometry triangles | Moving objects | Final draw calls | Candidate p95 / max | Geometries / textures |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| training-ridge | 1 | 0 | 3 | 4 | 16 | 0 | 3 | 4 / 4 | 6 / 2 |
| glass-river | 4 | 1 | 17 | 512 | 620 | 0 | 6 | 8 / 10 | 12 / 10 |
| foundry-ii | 4 | 5 | 48 | 512 | 992 | 5 | 15 | 16 / 16 | 24 / 10 |
| stress-64 | 64 | 128 | 384 | 4096 | 7168 | 16 | 12 | 54 / 54 | 44 / 9 |

Collision and render-triangle counts differ because trigger boxes, solid boxes and visual helpers also render. Candidate statistics sample the last completed simulation tick of each animation frame; they are not an all-tick maximum. The JSON also retains visible-triangle and draw-call distributions. Resource counts describe different courses, so their increase alone is not evidence of a leak.

The browser reported approximately 10 MB of used JavaScript heap throughout, but `performance.memory` is rounded and cannot establish precise allocation or leak behaviour. Host available memory was about 1.42 GB before and 1.25 GB after this trial; these are shared-host observations, not per-application memory accounting.

## Input and harness audit

Playwright requested a held D key after pointer-lock activation. A post-run deterministic Node comparison found every measured final position matches the no-input/automatic-launch reference, while the held-D reference differs substantially. The retained trial therefore does not qualify keyboard steering. The exact cause was not established in another GPU run; pointer-lock event ordering is a plausible harness cause.

| Workload | Distance from no-input reference | Distance from held-D reference |
|---|---:|---:|
| training-ridge | 0 | 1407.390 |
| glass-river | 7.213e-13 | 1201.563 |
| foundry-ii | 0 | 1198.558 |
| stress-64 | 0 | 1391.172 |

The future harness now waits for the `riding` class set by the pointerlockchange handler and requires recorded strafe frames before measuring. That correction was syntax-checked but not rerun with WebGL in this interval. Functional keyboard qualification must confirm actual recorded strafe input or lateral movement, rather than only forward movement from the automatic launch.

The initial test bootstrap also attempted localStorage on an opaque document and produced one SecurityError before the application loaded. Application pageerror and console-error capture remained empty. The future bootstrap skips non-HTTP documents. The executed harness hash and these corrections are documented in the retained JSON.

## Limits

This successful conservative trial does not supersede earlier reported GPU-process failures during larger screenshot workloads. It establishes one completed software-WebGL measurement at the stated workload. It does not establish owner GPU throughput, physical mouse response, Firefox GPU behaviour, subjective movement feel, or a 60 fps acceptance gate.

Cross-engine replay findings remain separate: local recordings verify exactly in each tested runtime, while strict imports across Node/Chromium/Firefox reject tiny floating-point residues. Those observations are in `../cross-engine-replay.json`.
