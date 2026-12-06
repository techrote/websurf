# Foreground coherence 012

Draft/HOLD. Exact PR #21 parent 59f290e24d42ae90663b488ca78cf3ffb1afcf54. Terrain correction completed 10/10 jobs, foreground GPU reduction 49–61% with all geological formations preserved. New work is restricted to native WebGPU ordinary foreground submission. No WebGL path change, geometry reduction, movement/replay or atmosphere changes.

- Explicit opaque-untextured depth-writing mesh pipeline: no base-map texture read or fragment discard. Both ordinary shader entry points call the same complete material, lighting, emission, backface and fog computation. Textured, transparent, alpha-tested, non-depth-writing and line draws remain general. Terrain keeps its separate pipeline.
- Pass-local pipeline, base-texture group, vertex and index-buffer coherence. Every draw and dynamic object uniform offset is emitted in the original order. Explicit layouts shared by foreground pipelines; fresh state every render pass. Actual binding counters, not estimated CPU savings.
- Exact-source comparison of original and new native foreground color and depth output, mixed geometry and draw boundaries, inherited source identities, full renderer comparisons and actual graphics. No performance claim until measured; no guarantee of physical early-depth behaviour or owner FPS. Native GPU costs can differ by driver. Draft/HOLD; no merge or deployment.
