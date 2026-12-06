# Initial renderer isolation campaign

Status: **MEASURED**, all eight cases completed, no browser errors, identical runtime digest before/after. This is hosted Linux Chromium 141 / SwiftShader evidence at 640×360, not TITAN RTX qualification. Each case warmed for 15 accepted renders, then observed 45 accepted renders. The complete profiles, source hashes, cold observations, raw callback/submission distributions, named GPU observations and retained worst cases are in [qualification.json](qualification.json).

The specimen imports the application's actual renderer, compiled `redstone-gorge` course and simulation modules. It keeps a fixed presentation state and verifies that rendering did not mutate simulation. UI, input handling and the main game's fixed-step scheduling are outside this isolated workload. No images, pixel readbacks or synchronous GPU finishes run in the measured window.

| Case | CPU render call p50 / p95 ms | Sampled GPU foreground p50 ms | Sampled GPU environment + display p50 ms | Accepted / backlog-skipped |
|---|---:|---:|---:|---:|
| Original foundation WebGL, FX off | 0.50 / 0.70 | unavailable | unavailable | 45 / 0 |
| Current WebGL, FX off | 0.40 / 1.00 | 90.09 | 0 | 45 / 0 |
| Native WebGPU, FX off | 0.40 / 0.60 | 87.05 | 24.53 | 45 / 27 |
| WebGL combined, Performance | 1.30 / 2.60 | 279.02 | 394.90 | 45 / 0 |
| Native cloud isolation | 0.90 / 6.40 | 75.73 | 290.45 | 45 / 32 |
| Native volume isolation | 0.60 / 4.10 | 90.88 | 136.85 | 45 / 19 |
| Native material isolation | 0.90 / 17.80 | 338.98 | 133.19 | 45 / 29 |
| Native combined, Performance | 0.90 / 1.30 | 282.77 | 343.77 | 45 / 22 |

Native environmental timing includes the interval after foreground through final FXAA. WebGL timing sums separately timed passes and excludes gaps. These are different measurement boundaries, explicitly identified in the data. Original foundation WebGL has no GPU timer, so those values remain unavailable.

“Accepted” means an admitted `GPUQueue.submit()` for native WebGPU and a WebGL render-call batch for WebGL. It is not physical presentation. Native backlog skips demonstrate the two-submission bound under a GPU workload that is dramatically slower than the CPU. WebGL exposes no equivalent application-owned queue completion counter here.

## What the measurements support

Cloud density generation is the largest measured environmental operation in the combined profile: approximately 194ms native / 272ms WebGL in the sampled software execution. The low-resolution raymarch is substantially smaller, approximately 15ms / 3ms respectively. These observations direct investigation toward cache generation and material/foreground work instead of indiscriminately lowering ray steps.

The procedural material case increases native foreground GPU cost considerably in this software path. Quality-dependent detail must therefore reduce actual work as well as visual strength. This is an investigation result, not evidence that any specific hardware optimization will provide the same speedup on NVIDIA hardware.

Median CPU submission cost is near 1ms for synthesized native cases, with adverse spikes retained up to 20.3ms in the material case. Cached diagnostic reads are usually around 0.1ms here; the largest observed material-case observer stall was 20.7ms and is retained. A single short run cannot determine whether those outliers came from host scheduling, driver work or collection overhead.

## Interpretation limits

Only two or three completed latest GPU observations were collected per case. Their p95/p99 values usually equal a sampled maximum and are not estimates of a stable population tail. Raw callback/render-call windows contain 45 accepted renders plus native rejected opportunities; their sample counts accompany all percentiles.

The first baseline case and subsequent current-baseline case have materially different callback distributions despite similar CPU work. The ordering, shared software-driver caches and host scheduling therefore do not justify claiming a baseline speedup. Later campaigns should include repeated baseline controls and longer windows.

Software rendering is slower than the configured cache cadence. Some slow frames consequently update density every accepted render, without dispatching any catch-up burst. That is not representative of a 60–144Hz physical GPU's cache amortization. Paused-cache and reduced-cadence comparisons are needed separately.

Cold WebGL observations time the first CPU render call. Cold native observations additionally await queue completion. Both are retained with that distinction and excluded from the warm measurement table.

The owner’s physical GPU remains the performance acceptance gate. No row demonstrates a 1/2/4/8/16ms quality-budget achievement on that machine.
