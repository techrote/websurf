# Xenoscape rendered artistic review

These are direct Chromium/SwiftShader captures of the shipped renderer, with exact source file hashes and requested/actual backend recorded in each `qualification.json`. They are implementation and composition evidence, not owner GPU performance or acceptance. No conceptual or generated imagery appears in these galleries.

## Retained adverse campaigns

### Frozen-cache replacement

[Original five-view comparison](adverse-paused-cache/index.html) used source `64c407e` at 960×540 with animation frozen for matched cameras. The first Cellular Heavens view was its own sky/cache, while subsequent preset changes exposed a defect: the cadence kept blend zero after replacing a frozen cache, so the previous preset's sky remained visible. Gas Giant's bands persisted into Digital Abyss; Digital Abyss's cyan sky persisted into Nebular River. These affected pictures must not be interpreted as representative output of their labelled current preset.

The defect was corrected in synthesis commit `4ca8783`: a changed, paused generation publishes immediately and remains published until ordinary timed generation resumes. The full original screenshots and source hashes are retained rather than replaced with corrected pictures.

### Cellular lighting and placement

[Six-variant Cellular review](adverse-cellular/index.html) used corrected-cache source `83e9a81`. The unmodified VIDEO · CELL MEMBRANES donor control values stayed fixed while the experiment varied world-space cloud placement, sun tint, exposure and master intensity. Each actual normalized profile is recorded in the report; `cases.json` reproduces the campaign.

The original composition overexposed the distant route and reduced depth separation. Lowering sun tint removed the white wash but left a nearly uniform grey veil when the camera was still inside the cloud box. Raising the cloud center from 7,500 to 14,500 or 17,500 units did not place its lower boundary above the elevated expedition camera, so those variants also failed the desired route-readability standard. Lowering master intensity from 0.8 to 0.5 was insufficient in that placement.

These results motivate testing a true overhead canopy and bounded sidewall placements, then inspecting ordinary-input traversal from below, beside and inside the field. The donor control values are preserved independently of those placement and lighting choices.

The simple torus scaffold visible in this campaign is also superseded by authored porous membrane sheets and terraced formations. Those meshes are visual-only; the course documents and their successful witnesses remain unchanged.

## Reproduction

From a source checkout with the integrated renderer and pinned Playwright installation:

```sh
WEBSURF_XENO_SOURCE=/path/to/exact/source \
WEBSURF_XENO_EVIDENCE=/path/to/output \
WEBSURF_XENO_CASE_FILE=docs/evidence/xenoscape-visuals/adverse-cellular/cases.json \
node tools/xenoscape-visual-campaign.mjs
```

The optional case file accepts a bounded list of named cases with course/preset IDs, quality, ordinary-input route fraction, camera position, and validated profile edits. The default campaign captures all 25 catalogue entries, early/middle/late traversal plus overview of all five expeditions, six quality tiers and four effect-isolation views. Every submitted review frame completes before the next camera/profile is captured. Software completion durations are retained as observations and are not physical GPU budget measurements.
