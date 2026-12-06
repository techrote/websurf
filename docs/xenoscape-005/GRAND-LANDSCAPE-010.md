# Grand landscape 010

Draft/HOLD, exact parent PR #19 f7fc0dfd80d52cf03594c5a06cc86ae1bd74426c. Review evidence: PR #18 WebGPU gallery artifact 15958282096, all 21 actual rendered captures. It reveals clearly separated physical routes but an overly artificial floating-ribbon aesthetic with void between reaches. This pass adds actual 3D visual-only landscape geometry, not a background illustration or a new physical course.

## Implemented
- Two new bounded, deterministic, indexed geological meshes: eroded stratified massif and fractured basin with uneven banks, relief and closed skirts/undersides. Normalized bounds, no collision authority.
- Four existing Grand routes gain 14 massive distant escarpments around their actual projected collision extent and one dark fractured basin. Existing formations stay in their original order and keep their IDs. Other ten sidecars unchanged.
- Perimeter massifs satisfy a conservative 256-unit horizontal exclusion from every projected surf triangle. Basin maximum elevation is at least 950 units below the actual compiled fall/recovery plane; it is explicitly scenic, not an alternate route or recovery floor.
- At most 15 added formations and 15,000 added visual triangles per route; all existing 160-landmark limits remain. Large formation distance culling considers conservative extent rather than centre only. Competitive tier hides the extra terrain; other tiers retain normal frustum/distance culling. No reduction of existing geometry or shader quality.
- No changes to 48 course documents, 30 presets, physics, inputs, replay/run identity or parent material shader implementation.

## Gates
Exact parent identity checks, mesh topology/finite normals/bounds and actual terrain placement, same-camera before/after graphical pairs for the four Grand routes (first person, elevated, clear-air overview) on both backends, competitive terrain disable and bounded resource/scene cost measurements. Gallery generation does not establish artistic acceptance. New scenery adds rendering work; measure adverse costs rather than claim acceleration. Owner Windows Firefox/TITAN RTX and human playability remain NOT RUN. No mainline merge, deployment or owner acceptance.
