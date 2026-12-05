# XENOSCAPE-004 — geological surfaces and cache endpoint fast paths

Draft/HOLD. Parent PR #11 exact head 6721c7cfbcf7b836c8efdca8cb099cbfffb3ab10. No merge, deployment, owner acceptance or physical GPU claim. No course document, simulation, replay or XenoField donor changes.

## Material transplantation
Read-only donor: techrote/XenoField e6bdf5e741a69976be81066329cecda4cd6e20f6, src/render/shaders.js, blendResult (modes 5, 10, 14, 19), MESH_SURFACE mapping mode 11 and reliefAt/meshFragment (approximately lines 57–75, 101–110, 200–212). New shader paths preserve legacy material and blend enum indices and add Hard Light, Difference, Colour Dodge and Colour Burn. Signed weighted Noixtur RGB relief plus forward finite differences is adapted to a fixed oblique world-space projection and tangential reflection-normal perturbation, bounded to a quarter of normal magnitude and reduced on rideable faces. No displacement, collision normal, depth or silhouette changes. New styles use existing Detail, reflection, scale, tint and emission controls; no profile-schema version change.

Three append-only compositions: Aster Strata (layered sediment), Living Fault (emissive fractured minerals), Prismatic Obsidian (spectral mineral facets). The 25 inherited presets are retained; new compositions use independent skies, clouds/volumes and materials. These are WebSurf-authored surface models, not a claim of physical geological optics or full donor spectral simulation. Existing rideable source-colour mix guard remains 65%.

## Sampling refinement
Cloud, volume, composited sky and material reflection sample only the active cache generation when a uniform interpolation weight is exactly 0 or 1. Interior blends still read both. Cloud zero edge fade returns zero before a fetch. The volume path deliberately does not discard non-density channels at the edge. Conditional sample-count reduction, not measured GPU acceleration until a source-matched campaign completes.

## Qualification boundaries
CPU tests cover append-only codes, portable profile round-trip, exact endpoint history selection and the relief-only shading contract. Native shader compilation, image readback, WebGL/WGSL visual comparison, measured costs, complete 44-course regression and owner acceptance remain separate gates. The inherited expeditions are unchanged; several-minute traversal duration is still unmet.
