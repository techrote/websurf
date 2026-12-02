# Xenoscape renderer architecture

Status: implemented experimental pathway, Draft/HOLD for owner evaluation.

WebSurf foundation: `6aa5e558c07c9994f69af96a522671935afeaf0c`.
XenoField donor: `e6bdf5e741a69976be81066329cecda4cd6e20f6`, V4.4b.
Per-campaign manifests identify the tested runtime file hashes; a branch label alone is not the qualification identity.

## Decision and experiments

The selected architecture retains Three.js r170's public CPU scene, camera, geometry and texture descriptions. A dedicated WebGPU renderer owns the GPU device, foreground resources and the sole submission queue. The established Three.js WebGL renderer remains available. This combines a dedicated renderer with public scene reuse; it does not share a hidden Three.js GPU device.

| Approach | Implemented experiment | Outcome |
|---|---|---|
| Three.js `WebGPURenderer`, pinned r170 | Locally extracted official npm build; standard lit mesh, existing custom `ShaderMaterial`, `onBeforeCompile`, explicit course-data reconstruction, direct cross-build scene use | Standard materials are viable. Legacy GLSL and material hooks are not automatically translated. Direct cross-build sharing produced adverse integration/disposal results. This does not establish that a full TSL migration is impossible. |
| Dedicated WebGPU renderer | WGSL foreground, sampleable depth, HDR target, mesh/line/sprite presentation, neutral display, FXAA, same-device XenoFX | Implemented and exercised on actual compiled courses. Its constrained material model supports the gameplay scene and allows donor WGSL integration directly. |
| Public Three scene reuse with explicit native resources | The same scene/camera is presented by either backend; transitions rebuild only backend resources | Selected. Avoids duplicate scene authoring, private backend access and cross-canvas depth transfer. |

`tools/renderer-architecture-probe.mjs` records results, exceptions, diagnostics and the alternative build's SHA-256 in `docs/evidence/xenoscape/renderer-architecture.json`. A shader render returning without an exception is not counted as supported when the renderer reports an incompatible material. The explicit public-data reconstruction is recorded separately from the direct cross-build test.

The current official Three.js [WebGPU migration guide](https://threejs.org/manual/pages/webgpurenderer) documents replacement of GLSL materials, `onBeforeCompile` and conventional `EffectComposer` usage with node/TSL equivalents. Our experiment uses r170, matching WebSurf's packaged core, and does not benchmark every newer release.

The isolated r170 public-data migration successfully rendered six course objects after replacing constructors/materials and omitting the one classic custom sky shader. Its `compileAsync()` path failed on transparent geometry. Source inspection found that this pinned build calls `_renderTransparents` with four arguments in `compileAsync`, while the function accepts five; ordinary `render()` is tested separately and succeeds. This specific old-build issue is retained as evidence, not used to imply that current Three.js cannot render the course. The substantive migration cost remains translating donor WGSL/GLSL and the existing material hooks into a coherent TSL graph.

## Presentation boundary

`createWorldRenderer()` remains synchronous for Workshop, replay and existing tests, defaulting to WebGL. The main app can request Auto or WebGPU experimental and observe `ready`/`setBackend(mode)`.

Inputs comprise compiled course geometry/material identities, independent visual-only objects, copied/interpolated player pose, camera orientation/projection, existing pure motion sampling, a validated visual profile, quality plan, separate environmental clock, viewport and history generation. Rendering never writes the authoritative state.

`setEnvironment(profile, options)` applies visual parameters. `continuous:true` preserves histories during bounded regional blends. `resetHistory(reason)` handles explicit discontinuities; course, resize, backend and clock changes also invalidate histories. `onCanvasChange` lets the app rebind listeners, because an initialized canvas cannot change graphics-context type.

Movement, collision, replay verification, competitive identity and simulation random state remain outside this boundary. Renderer-free simulation modules import none of the new renderer code.

## Ownership and frame graph

Native ownership includes one `GPUDevice`, one canvas context, persistent foreground buffers, source textures, object uniforms, `rgba16float` scene colour and `depth32float`. Every optional pass uses that device. XenoFX records into the supplied encoder and never submits its own queue.

The native frame prepares material resources, draws foreground once, updates due sky/density/lighting caches, marches world-space fields against scene depth, composes, applies optional artistic feedback/bloom, maps display colour and optionally applies FXAA. One command buffer is submitted.

The vertex shader remaps Three.js OpenGL clip depth to WebGPU's zero-to-one convention. World-ray clipping uses the actual depth target and public camera matrices. There is no CPU depth transfer or duplicate scene draw.

Material group 3 contains shared Xeno uniforms, a donor detail atlas and two SkySynth images. Explicit resource generations trigger rebinds. The FX implementation guards first-frame radiance; later foreground draws may consume the prior sky generation. Camera movement does not rebuild cached fields.

WebGL retains one Three context. XenoFX renders foreground once into sampleable HDR/depth, uses public `WebGL3DRenderTarget` slice selection for 3D caches and composes to the active target. With AA enabled, final display colour receives the pinned r170 FXAA algorithm. Classic WebGL retains default-framebuffer MSAA. Diagnostics report the active AA method rather than assuming context MSAA applies to offscreen effects.

## Lifecycle and graceful degradation

Native initialization uses a detached canvas. Adapter acquisition, shader diagnostics and pipeline creation complete before a trial render is awaited and the visible canvas changes. Incrementing request generations reject stale initialization results. Successful transitions replace the visible canvas atomically and notify the app to rebind canvas listeners.

Unsupported adapters, rejected acquisition, deliberate shader failure, device loss and WebGL context loss have exercised fallback paths. Backend resources are disposed while the public scene and authoritative state remain. Optional atmospheric compilation failure restores baseline surfing. A native render exception attempts the baseline frame immediately; if fallback is unavailable, it reports a failed submission.

Geometry and texture caches observe public attribute identity/version information and disposal events. Native resources retire after earlier submitted work completes. Rendering dimensions, draw count, geometry bytes and surface texture bytes have explicit limits. Environmental planners separately bound texture allocations. Reported estimates describe owned resources, not driver-level total VRAM.

Native resize requests coalesce until an admitted frame, keeping rapid resize events from allocating hundreds of retired HDR/depth targets behind outstanding GPU work. An actual 120-request synchronous storm produced one target generation and drained retired bytes back to zero. During backpressure, CSS presents the previous completed image until the next admitted resize/render.

## Pacing and timing semantics

Native presentation admits at most two in-flight submissions. At that bound, rendering returns `{submitted:false, reason:'gpu-backlog'}` before uploads or encoding. Simulation and input continue independently. Expensive atmospheres or timer-driven rendering cannot accumulate an unbounded queue of stale camera frames.

| Observation | Meaning |
|---|---|
| Animation callbacks | Browser scheduling opportunities, including skipped rendering opportunities |
| Accepted submissions | Command buffers actually submitted to the native queue |
| Completed submission frontier | Queue completion observed by nonblocking promises |
| Simulation ticks | Authoritative fixed-step movement work |
| Physical display presentation | Not measured by this application |

WebGPU provides no native swapchain/VSync mode selection here. An uncapped timer loop cannot establish unsynchronized physical presentation. Browser composition and operating-system presentation remain outside queue counters.

Native timing samples `timestamp-query` every 15 accepted submissions using a bounded three-slot asynchronous pool. It records scene time, named passes, the interval from foreground completion to final pass, and submitted GPU span. Environmental remainder includes display/FXAA and command gaps. Latest completed samples are separately available for adaptation; historical percentiles are not represented as new observations.

WebGL uses `EXT_disjoint_timer_query_webgl2` only when exposed. Non-overlapping elapsed queries measure named operations. Scene/environment values are pass sums, not continuous submitted spans; the span field stays `null`. Pending frames/query objects are bounded, disjoint results are discarded, and gameplay uses neither `finish()` nor image readback. Missing support is explicit. Neither backend fabricates GPU timings from CPU duration.

Diagnostic histories retain p50/p95/p99/worst. Sorting is cached for 250ms; newly completed GPU samples remain visible immediately. `renderer-observer-cost.json` records the observer microbenchmark and adverse uncached costs. Qualification-only image readbacks and waits are outside gameplay.

## Compatibility and the owner gate

The native material model supports current textured standard/basic meshes, material groups, normals, vertex colour, emission, sprites, lines, opacity, depth-write/depth-test choices, readable ramp reverses and donor procedural surfaces. It does not claim general Three compatibility: arbitrary `ShaderMaterial`, full PBR reflection/normal-map parity, skinning, instanced-draw semantics, all blend modes and complete shadows remain future work. Classic native sky is a lightweight replacement; the richer established classic WebGL atmosphere remains available.

Hosted Chromium evidence uses Linux SwiftShader. Shader execution, lifecycle correctness and screenshots are real. Timings do not qualify TITAN RTX budgets or subjective input latency. Cold pipeline compilation observations are retained as cold data.

Mozilla's [Firefox 141 developer notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/141) and [graphics team's shipping announcement](https://mozillagfx.wordpress.com/2025/07/15/shipping-webgpu-on-windows-in-firefox-141/) document Windows WebGPU. Hosted Linux Firefox capability is not a conclusion about Windows 11. The owner should use an updated Firefox, the packaged localhost launcher, requested/actual backend diagnostics and fallback reasons. No blocklist override is prescribed.

Acceptance remains Draft/HOLD until Windows 11 / Ryzen 5 5600X / TITAN RTX / Firefox at 1920×1080 is evaluated for visibility, high-speed camera response, pacing and physical hardware cost.

## Offline operation and provenance

The packaged Three.js core remains pinned. The alternative research build is supplied by local path and adds no runtime CDN dependency. Native/FXAA/donor shaders and imports are packaged locally. FXAA attribution and MIT terms remain in `vendor/README.md` and `vendor/THREE-LICENSE.txt`; donor provenance and unsupported features are tracked in `TRANSPLANTATION.md`.
