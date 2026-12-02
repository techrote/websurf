# Xenoscape worlds and expeditions

Disposition: Draft/HOLD for owner visual, performance and interaction evaluation.

## Environmental catalogue

The catalogue contains 24 authored environments plus Classic. They use six sky families, six primary volume families and seven material styles. Composition differences include field source, anisotropic world-space placement, cloud shaping, sampling quantisation, material structure and optical response. Every profile is validated against the versioned shared XenoFX schema.

Quality tiers can reduce cache resolution, ray steps and enabled passes. The requested profile is an artistic composition, not a performance guarantee. Artistic temporal feedback is disabled in every supplied preset.

Profile and landmark RGB arrays represent **linear-sRGB light values**. Conventional hexadecimal authoring colors are decoded with the IEC sRGB transfer function before entering the HDR pipeline; display output is encoded only after exposure and tone mapping. Existing numeric profile arrays retain their values. This distinction is visible in dark worlds: treating `#0d3949` as linear channel bytes had incorrectly turned Digital Abyss's dark teal horizon into a bright cyan field.

| Preset | Sky | Clouds | Volume source | Material | Composition |
| --- | --- | --- | --- | --- | --- |
| Classic WebSurf | gradient | off | disabled | classic | The accepted WebSurf presentation. Environmental synthesis, procedural materials and artistic feedback are disabled. |
| Xenocanyon | gradient | enabled | ridge | mineral | Layered alien minerals under an amber planetary horizon, high cellular clouds and restrained violet ridge fields. |
| Void Descent | stars | off | billow | obsidian | A nearly black stellar void with enormous distant nebular folds, luminous dust and a crisp low-emission surf line. |
| Cellular Heavens | gradient | enabled | disabled | porcelain | The donor VIDEO · CELL MEMBRANES shaping regime: perforated membranes, hollow cells, scalloped walls and pale towers. Quality tiers cap the requested cache cost. |
| Gas Giant | bands | enabled | perlin | mineral | Slow planetary bands, ochre rolling storms and a huge planetary disc above metallic surf faces. |
| Fractal Wilderness | aurora | enabled | ridge | mineral | Warped ridged fields, nested green mineral detail and sparse high clouds. The field is fractal noise, not a geometric fractal surface. |
| Spectral Ocean | bands | enabled | perlin | spectral | Low chromatic mist, a broad blue horizon and iridescent surf surfaces evoke an immense alien sea without adding water collision. |
| Digital Abyss | stars | off | hash | voxel | A hard-sampled cellular field, cyan seams and dark voxel materials establish discontinuous digital architecture in a deep stellar sky. |
| Impossible Atmosphere | aurora | enabled | cellular | spectral | Inverted cellular density and restrained multiplicative dark bloom produce a magenta-green atmosphere, with route-edge contrast retained. |
| Solar Corona | corona | off | ridge | obsidian | A directional stellar corona, ridged emissive plasma and black-gold minerals create an intense luminous atmosphere with bounded exposure. |
| Chromatic Rift | nebula | off | ridge | spectral | Anisotropic energy curtains intersect an iridescent canyon beneath a ringed planet. The volumes stay anchored in world space. |
| Crystal Expanse | gradient | enabled | voronoi | mineral | Sharp Voronoi cavities, cold stellar illumination, delicate high clouds and mineral iridescence define a clear crystalline landscape. |
| Obsidian Labyrinth | gradient | off | cellular | obsidian | Dark cellular masses with red internal emission and fine mineral seams. The sky stays quiet and the rideable line remains outlined. |
| Nebular River | nebula | off | billow | spectral | Luminous billow fields flow through a long narrow world-space band under a deep nebula with sparse celestial bodies. |
| Infinite Cathedral | gradient | enabled | perlin | porcelain | Warm porcelain architecture recedes into tall pale mist under a restrained celestial dawn. The expedition supplies monumental columns and vaults. |
| Alien Monsoon | bands | enabled | billow | mineral | Heavy low clouds, drifting blue-green density and scattered illumination form a dark storm volume without screen-space rain over the next face. |
| Frozen Star | stars | enabled | voronoi | spectral | A cold quiet stellar sky, thin cellular ice haze and blue-white minerals surround a distant frozen planetary body. |
| Bioluminescent Ravine | aurora | enabled | ridge | veins | Organic green veins, sparse emissive networks and deep violet overhead light form a living ravine with a calm readable route. |
| Porcelain Storm | gradient | enabled | disabled | porcelain | Skip-light porcelain cloud shaping creates immense pale cellular sheets against a dusty rose horizon, with restrained surface detail and no local fog volume. |
| Ion Veil | aurora | off | ridge | spectral | Vertically stretched ridge curtains, an auroral sky and a distant ringed planet form luminous atmospheric boundaries. |
| Voxel Cosmos | stars | off | voronoi | voxel | Coarse quantised Voronoi volumes float in a star field above sampled surfaces. Slow density animation preserves spatial readability. |
| Planetfall | stars | off | perlin | spectral | A near-space opening: a huge planetary disc, a luminous atmospheric limb and sparse ion fields. The expedition gradually enters denser clouds and canyon profiles. |
| Golden Abyss | corona | enabled | cellular | obsidian | Warm spectral illumination filters through sparse dark clouds and golden cellular dust above black minerals. |
| Phase Cathedral | nebula | off | ridge | spectral | Layered spectral surfaces and slowly moving ridge fields reveal a violet sanctuary. Artistic feedback is available in the editor and deliberately disabled here. |
| Celestial Gardens | aurora | enabled | billow | veins | Soft floating billow formations, organic minerals and a ringed sky create a calm high-altitude garden with enormous open views. |

## Procedural material recipes

Every enabled environment has an authored donor Noixtur channel/operator recipe and a filtered SkySynth reflection response. Detail amount, tint, drift, reflection and roughness stay editable. Rideable faces retain the renderer's bounded material contribution so decorative treatment cannot fully replace their original shaded color. Roughness here controls the filtered environmental reflection; it does not alter the physics surface.

| Environment | Atlas family | Blend operator | Detail amount | Reflection | Reflection roughness |
| --- | --- | --- | ---: | ---: | ---: |
| Xenocanyon | ridge | multiply | 0.58 | 0.18 | 0.78 |
| Void Descent | weave | overlay | 0.42 | 1.05 | 0.24 |
| Cellular Heavens | perlin | multiply | 0.22 | 0.2 | 0.68 |
| Gas Giant | billow | multiply | 0.5 | 0.2 | 0.72 |
| Fractal Wilderness | ridge | overlay | 0.72 | 0.3 | 0.64 |
| Spectral Ocean | weave | soft-light | 0.58 | 1.4 | 0.18 |
| Digital Abyss | weave | overlay | 0.85 | 0.45 | 0.4 |
| Impossible Atmosphere | billow | screen | 0.48 | 0.8 | 0.36 |
| Solar Corona | ridge | screen | 0.64 | 0.7 | 0.4 |
| Chromatic Rift | weave | soft-light | 0.62 | 1.25 | 0.2 |
| Crystal Expanse | ridge | overlay | 0.54 | 1.35 | 0.12 |
| Obsidian Labyrinth | ridge | multiply | 0.78 | 0.85 | 0.2 |
| Nebular River | billow | overlay | 0.56 | 0.9 | 0.34 |
| Infinite Cathedral | perlin | multiply | 0.3 | 0.22 | 0.72 |
| Alien Monsoon | billow | multiply | 0.56 | 0.8 | 0.15 |
| Frozen Star | ridge | soft-light | 0.64 | 1.1 | 0.2 |
| Bioluminescent Ravine | ridge | screen | 0.8 | 0.28 | 0.8 |
| Porcelain Storm | weave | multiply | 0.2 | 0.35 | 0.55 |
| Ion Veil | weave | overlay | 0.5 | 1.3 | 0.15 |
| Voxel Cosmos | weave | multiply | 0.8 | 0.28 | 0.55 |
| Planetfall | perlin | overlay | 0.32 | 0.65 | 0.35 |
| Golden Abyss | ridge | screen | 0.65 | 0.85 | 0.3 |
| Phase Cathedral | weave | soft-light | 0.6 | 1.15 | 0.25 |
| Celestial Gardens | billow | multiply | 0.46 | 0.45 | 0.6 |

## Playable expeditions

All five expeditions append after the original 34 course documents. Collision geometry uses the existing version-2 schema, ordinary ramp profiles and physical links. There are no portals, physics changes or hidden transfers. Each course has a single authored route; checkpoint recovery remains assisted.

| Expedition | Sections | Ramp length (world units) | Joined seams | Open transfers | Visual landmarks | Regional progression |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Cellular Descent | 18 | 71,217 | 17 | 0 | 54 | cellular-heavens → porcelain-storm → celestial-gardens → cellular-heavens |
| Planetfall | 18 | 71,517 | 17 | 0 | 62 | planetfall → ion-veil → gas-giant → alien-monsoon → xenocanyon |
| Nebular Gorge | 13 | 54,892 | 9 | 3 | 57 | void-descent → nebular-river → chromatic-rift → crystal-expanse |
| Infinite Cathedral | 18 | 70,017 | 17 | 0 | 99 | infinite-cathedral → golden-abyss → obsidian-labyrinth → phase-cathedral |
| Spectral Watershed | 13 | 53,364 | 9 | 3 | 56 | frozen-star → bioluminescent-ravine → crystal-expanse → spectral-ocean |

Ten successful Node input-only witnesses cover every authored stage and split at 66 and 100 Hz: no falls, invalid simulation states, assisted recovery or teleports, and complete contact observations. See docs/evidence/xenoscape-course-witnesses.json. These are synthetic reachability witnesses, not human enjoyment, physical GPU performance or owner acceptance. Existing course demonstrations now include all five new routes and retain their assisted/non-PB status. The combined demonstration regression performs exact replay verification on 52 runs across all 21 demonstrated courses and routes.

## Cosmetic identity and regions

Sidecars contain fixed world-space path samples, a profile timeline and noncolliding decorative primitives. They never enter a course document or compileScene. Each sidecar records the canonical course hash; callers can require that hash. An imported course reusing an expedition ID with different content must not silently acquire its original authored sidecar.

Region sampling projects presentation position onto a three-dimensional course path. Optional current-stage hints distinguish stacked or neighbouring sections; previews can provide normalized route progress. Smooth transition weights blend numeric parameters. Field-family changes follow the shared profile layer's explicit midpoint switch; two different noise topologies are not claimed to morph continuously. Sampling is stateless, so respawn, course replacement and replay scrubbing cannot retain stale progress.

The five compositions contain 54–99 decorative descriptors with fixed position, size, color and yaw. Seven bounded authored mesh families supplement the primitive shapes: porous membrane sheets, hollow cellular towers, bent mineral spires, bundled basalt columns, buttressed arches, terraced masses and crystal fans. Each mesh is reused by type and normalized to a unit box; the largest families have 720 vertices and 1,440 triangles. These are newly authored visual geometry, with their atmospheric and material treatment supplied by the XenoField-derived systems.

A renderer must never register these formations as collision objects. The caller hides them when choosing Classic or disabling scenery. Major structures sit outside or above the authored surf faces; actual visual readability still requires browser and owner inspection. `buildXenoscapePath(document)` exposes the same read-only path construction to custom course atmosphere authoring.

## Transplantation boundaries

Cellular Heavens preserves XenoField V4.4b VIDEO · CELL MEMBRANES artistic values: Density 4; Coverage 1; Scale 5.85; Altitude 0.58; Detail 0; Wind Speed 0.15; Ray Steps 16; Light Steps 1; Shadow Dark 20; Sun Intensity 20; Cloud Height 5; Cache Res 128; Cache Update 1; Cache Smooth 0.95. The source revision is e6bdf5e741a69976be81066329cecda4cd6e20f6, documented in docs/V4.4b-PROCEDURAL-CLOUDS.md. Effective quality can cap the requested cache and ray allocation.

Rendered review places the default Cellular Heavens cache above the elevated expedition line: center Y 21,500, height 16,000, lower boundary 13,500 world units. The sky sun tint and exposure are adapted for that world scale while the donor artistic cloud values remain intact. Other supplied cloud profiles likewise favor an overhead canopy and bounded local fields. Their placement is editable; being inside a dense reference cloud is an explicit composition choice rather than the initial route state.

Other presets are newly authored WebSurf compositions using transplanted/adapted systems. Fractal Wilderness uses fractal noise rather than geometric fractal collision; Spectral Ocean adds no water simulation; Celestial Gardens adds no biological simulation. Planetfall uses regional atmosphere profiles along a large physical descent rather than orbital physics.

## Retained adverse design results

The opening Cellular Descent (radius 2,850, grade 0.085) fell at tick 2,194 at 66 Hz after contacts through stage 14. Opening Infinite Cathedral (radius 2,950, grade 0.1) fell at tick 2,071 at 66 Hz after contacts through stage 13. Initial Planetfall (grade 0.15, radius 2,700) had no complete all-stage witness in the explored 60-guide grid. A subsequent steep terminal Planetfall descent (grades 0.55/0.6/0.65) failed at both rates because the ordinary-input controller lost contact before the final receivers.

The delivered geometry expands the affected turn radius to 3,100, moderates long grades and reduces abrupt ribbon bends. The final five courses have no static diagnostic warnings. Only newly authored courses changed: the original 34 retain exact aggregate SHA-256 8ad1284f28ac1a2c8e1e4c63cbf3eceff6820df50948588d78275155b216e5ea. The early grid was exploratory and only representative adverse observations were retained; the final ten-witness campaign is preserved in full.

## Owner assessment

Start with Classic on a familiar course, then apply Cellular Heavens, Nebular River, Crystal Expanse and Digital Abyss to that same geometry and compare route visibility. Ride each expedition at Balanced first; inspect stationary views, then sustain fast traversal. Check all three physical transfers in Nebular Gorge and Spectral Watershed, and all three large horseshoes in the eighteen-section routes. Use the built-in verified example line to inspect the route, retaining its explicit controller-demonstration status.

Browser screenshots, timing distributions and renderer-specific limitations belong to the integrated mission evidence. Conceptual images are not implementation evidence.
