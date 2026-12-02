# XenoField transplantation inventory

## Exact source identity

The read-only donor is `techrote/XenoField` at `e6bdf5e741a69976be81066329cecda4cd6e20f6`, the V4.4b implementation present on its default branch at intake. The donor repository was not modified. WebSurf's accepted intake was `6aa5e558c07c9994f69af96a522671935afeaf0c`.

The donor had no root LICENSE file. This owner-authorized transplantation between the owner's repositories does not invent a new donor licence. Existing MIT notices for `jeantimex/procedural-clouds` and `joshbrew/webgpu_realtime_clouds` are preserved in `vendor/XENOFIELD-THIRD-PARTY-NOTICES.md` and included by the offline packaging rules.

## Inventory

| Family | Donor implementation | WebSurf adaptation | Fidelity boundary |
| --- | --- | --- | --- |
| Dedicated clouds | `src/render/kinetic/procedural-cloud-shaders.js`, `procedural-cloud.js` | WGSL compute and explicit GLSL ES3 slice port; two persistent RGBA16F 3D generations, interpolation, world AABB, metric depth clipping | PCG hash, 4D value noise, 4D Voronoi FBM and altitude → macro → detail → cutoff → falloff graph retained. Donor itself reexpresses its reference graph rather than matching Blender voxels. |
| VIDEO · CELL MEMBRANES | `docs/V4.4b-PROCEDURAL-CLOUDS.md`, `src/core/kinetic-presets.js` | Artistic controls preserve density 4 / coverage 1 / scale 5.85 / altitude .58 / detail 0 / wind .15 / ray 16 / light 1 / shadow 20 / sun 20 / height 5 / cache 128 / update 1 / smoothing .95 | Effective cache/lighting/ray work is quality-capped; requesting 128³ does not imply 128³ allocation. |
| General XenoVolume | `src/render/kinetic/volume-shaders.js`, `xenovolume.js` | Six source families, two sources mixed, warp/threshold/softness/power/invert/quantization, three persistent RGBA16F caches | Donor gradient Perlin, billow, ridge, Voronoi and cellular separation algorithms; retained density/light/structure/emission channels. No spectral FFT, projection atlas or arbitrary mesh shell. |
| Cached illumination | `lightShader` in `volume-shaders.js` | Independent light clock, density-gradient lighting plus bounded four-sample shadow integration into scratch cache | Dedicated source-style live light march confined to procedural clouds. No nested light march in generalized pixel sampling. No density mip chain in this version. |
| World-volume raymarch | `PROCEDURAL_CLOUD_RAY`, `VOLUME_RAY` | Combined low-resolution ray traversal with bounded world spans, stochastic entry, transmittance termination, premultiplied radiance and opacity-weighted ray distance | Adds cloud and volume optical density in one traversal. Cloud local scale and HG phase response retained. Repeating fields have a finite far budget. |
| Spatial reconstruction | `VOLUME_COMPOSITE` in `effects-shaders.js` | Four-neighbour upsample weighted by metric foreground depth and volume visibility | Spatial reconstruction only. Conservative temporal scene/volume accumulation remains disabled. |
| SkySynth | `SKYSYNTH_GPU` in `src/render/shaders.js` | Sphere-mapped four-wave field, panorama generations with independent clock/interpolation; six sky families plus planets/rings/stars | Original planar/spherical plasma equations retained. Profile colours replace donor LUT texture. Celestial objects are WebSurf additions. No HDRI import or reconstruction filter bank. |
| Noixtur / spectral materials | `detailAtlas` in `src/render/renderer.js`; `mipChain` in `src/environment/pattern.js`; `noixtureSample`, `applyNoixture`, `fastFresnelMesh` in `shaders.js` | Exact donor 128² RGBA16F atlas and all eight mip levels; perlin/billow/ridge/weave channel selection, contrast/tint, four blend operators, source pseudo-Fresnel and cached SkySynth radiance mips | World triplanar projection, coarse decorrelation warp, distance-dependent LOD and the surf-face colour guard are WebSurf additions. Arbitrary projector mappings and spectral FFT are omitted. Rideable faces retain at least 65% original linear colour. |
| Signed bloom | `bloomMaskShader`, `bloomBlurShader`, `bloomCompositeShader` in `effects-shaders.js` | Reduced-resolution positive/absorption masks, normalized separable blur, additive positive and multiplicative negative composition | Dark bloom is `base * exp(-blurredAbsorption * strength * 2)`, not a vignette. General mask-routing/LUT bank omitted. |
| Temporal feedback | `src/render/kinetic/temporal.js` | Opt-in two-target artistic history, bounded screen-like radiance mixing, decay and warp; sky-only mask | Separate from conservative reconstruction. Current foreground always rejects history; prior foreground alpha also rejects it. Teleports, camera cuts, profiles, resize and backend lifecycle reset validity. |

## Ownership and frame graph

WebGPU FX receives the existing renderer's device. It acquires no adapter and submits no command buffers. The host owns foreground HDR/depth, canvas presentation, device loss and queue submission. Foreground is rendered once; FX consumes that colour/depth on the same device. Resources are persistent and retired after submitted work completes.

WebGL uses the existing Three r170 WebGLRenderer and public WebGL3DRenderTarget layer selection. Its cloud graph runs on GPU into slices of 3D targets, not CPU-generated textures. Foreground is drawn once into linear HDR with sampleable depth. Slice dispatch has additional CPU/draw overhead; performance equivalence with native compute is not claimed.

The source Noixtur atlas is prepared once, memoized on CPU and uploaded only for active nonclassic materials. Its complete mip allocation is 174,760 bytes. Classic/disabled profiles release it. Native foreground reflections deliberately sample the previous available sky radiance because sky generation follows foreground on the shared encoder; an explicit first-frame guard uses profile colours until a cache exists. WebGL updates the sky before foreground.

Active stages are due sky/cloud/density/light generations; foreground HDR/depth; optional low-resolution world-volume raymarch; depth-aware composition; optional artistic sky feedback; optional signed bloom; final HDR display. Disabled/Classic profiles release field/screen resources and dispatch no environmental work. Neutral one-texel bindings remain until owner disposal.

The sizing planner reduces intermediate screen resolution before allocation to remain below 68% of the optional texture budget, leaving 32% transition headroom. Requested/actual sizes are reported. WebGL estimates include its additional foreground target; WebGPU foreground allocations belong to the host. Estimates exclude driver overhead and do not measure physical VRAM.

## Scale, time and continuity

Camera coordinates/AABBs use course units. `worldScale` defines donor-detail scale and converts depth softness. Density graph coordinates remain local when placements move, so placement alone does not invalidate the field. Configurable sampling-edge tapers soften finite cloud/volume boundaries outside the retained density cache; repeating volumes bypass that taper.

The host supplies an independent environmental clock already scaled by animation speed. FX does not rescale it and never reads simulation RNG. General density/light clocks are separate Hz rates. Donor cloud cache cadence was measured in render frames; WebSurf treats its saved value as a nominal 60 Hz interval and applies quality rate caps. Each clock dispatches at most one due generation after a stall.

Explicit profile changes and lifecycle discontinuities invalidate history. Continuous regional blends update uniforms without unconditional history resets; field updates remain cadence-bound. Quality/resolution changes reset temporal validity.

## Evidence boundary

`tools/xenofx-gpu-smoke.mjs` compiles and executes the same-device graph using Chromium 141 with SwiftShader WebGPU. It tests first generation, reuse, a ten-second clock jump, nonuniform pixel readback, artistic feedback history, camera-cut invalidation, disablement, re-enablement and release. The initial auto-layout failure caused by an unused bloom uniform is retained in `synthesis-gpu-initial-binding-failure.json`; sparse binding entries corrected it. Corrected execution has zero validation/console errors.

`tools/xenofx-gl-smoke.mjs` executes persistent 3D slice caches on an existing WebSurf course through ANGLE SwiftShader WebGL2. It exercises cloud/volume/cached light/material/bloom, checks nonuniform pixels, artistic feedback/camera cuts, balanced profiler callbacks and re-enablement, and restores baseline after disable/dispose. Its capture is a technical smoke specimen, not a tuned catalogue showcase.

`tools/xenofx-donor-parity.mjs` compiles a frozen original V4.4b cloud density shader alongside the adapted WGSL. Three 16³ specimens (VIDEO membranes, evolved membranes and fractional-detail clouds) compare all 49,152 half-float channels exactly: zero mismatches on the tested adapter. The donor-source manifest records SHA-256 identities and source paths. Seed zero is used for parity; WebSurf seeds add a local X/Z translation outside the retained density graph.

`tools/xenofx-failure-qualification.mjs` deliberately inserts invalid GLSL into SkySynth. The shader-error callback records the failure, restores original material hooks, releases optional targets and renders the baseline during that same frame. Both that framebuffer and the next frame match the pre-FX baseline byte-for-byte. The prior shader-error handler is called and restored on disposal.

`xenofx-noixtur.test.mjs` compares every packed channel of all eight mips against the frozen donor function, checks periodic boundaries and bounds, and verifies Classic/disabled allocation elimination. The observed 128² atlas SHA-256 is `d7a79e679b5a2fc23dd53630ad390043b10b0946fb08b6bf66920c4a53504122`.

`tools/xenofx-material-qualification.mjs` executes the native material shader with all four atlas patterns at maximum effect intensity. All four pixel fingerprints differ, all channels preserve the 65% linear source-colour floor on rideable faces, and disabled profiles release the atlas. The runtime smokes execute all ten SkySynth radiance mip levels. The WebGL smoke additionally replaces and disposes 24 visible decorative materials: hook count returns to the two baseline course materials after every disposal and to zero when effects are disabled.

`xenofx-cache.test.mjs` checks all-tier allocations at extreme dimensions, cadence/stall behavior, metric depth/AABB clipping, history invalidation, seed packing and host-clock identity.

These are software-renderer execution checks. They do not establish TITAN RTX timing, Firefox presentation, physical-display VSync behavior or owner visual acceptance. GPU timing remains unavailable unless the host supplies timestamp evidence.
