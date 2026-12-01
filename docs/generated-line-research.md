# Three reproducible generated descents

Generator revision 3 produces ordinary editable course documents. The default is one physically connected descent. Its opt-in crest-skip route is explicitly LAB research: a topology link and an entry-flight estimate do not establish a playable alternative across supported rates.

These three six-stage examples have input-only completion witnesses at both 66 and 100 Hz under `websurf-surf-renaissance-4`. The witness uses the same bounded geometric pursuit as recorded course demonstrations. It supplies ordinary view and strafe inputs; it does not assign player positions or velocities, inject finishes, or add portals.

| Editable document | Generator setup | Pursuit settings | 66 Hz | 100 Hz |
| --- | --- | --- | --- | --- |
| [River 1](examples/generated-river-1.json) | `river-1`, flow, six stages, branch off | Left face, fraction 0.1, lookahead 150 | 589 ticks / 8.9242 s | 867 ticks / 8.67 s |
| [Glass Flow](examples/generated-glass-flow.json) | `glass-flow`, flow, six stages, branch off | Left face, fraction 0.1, lookahead 150 | 595 ticks / 9.0152 s | 874 ticks / 8.74 s |
| [Relay 42](examples/generated-relay-42.json) | `relay-42`, technical, six stages, branch off | Right face, fraction 0.1, lookahead 150 | 588 ticks / 8.9091 s | 878 ticks / 8.78 s |

All six runs physically contact stages **0 → 1 → 2 → 3 → 4 → 5**, cross those splits in the same order, and finish with zero falls, assistance, invalid state or teleports. Left/right correspond to pursuit `side: 1/-1`; sampling uses 64 points per stage and no speed-dependent lookahead term. Each run records its exact input-stream hash, final-state hash and course hash in [generated-course-witnesses.json](evidence/generated-course-witnesses.json).

To reproduce the evidence, run `node tools/generator-witness.mjs`. To edit a specimen, import its JSON into the Workshop or generate the same named seed with the listed settings. The documents contain normal stages, profiles and objects; they do not require a special runtime generator. A controller witness establishes one finite reachable input path. It does not establish human difficulty, good movement feel or an optimal route.

## What the crest-skip probe actually found

The probe checked 48 pursuit profiles independently at each rate for each seed: two faces, fractions 0.1/0.25/0.4/0.6, and lookahead distances 150/300/500/800/1200/1500. Each attempt ran until finish, first fall/invalid state, or a 40-second window. A wrong split did not terminate observation; this allowed physical contact to be distinguished from merely crossing a tall split envelope.

| Seed | Attempts | Exact skip witnesses | Actual stage-2 contact | Stage-2 split without contact | Neither stage-2 contact nor split |
| --- | ---: | ---: | ---: | ---: | ---: |
| `river-1` | 96 | 1, at 100 Hz only | 92 | 0 | 4 |
| `glass-flow` | 96 | 0 | 90 | 6 | 0 |
| `relay-42` | 96 | 0 | 78 | 3 | 15 |

The successful `river-1` specimen uses the right face, fraction 0.25 and lookahead 1500 at 100 Hz. It finishes in **906 ticks / 9.06 seconds**, physically contacts exactly **0 → 1 → 3 → 4 → 5**, crosses exactly those splits, and has neither contact nor split crossing on stage 2. Its paired 66 Hz setup finishes in 608 ticks and crosses the requested skip splits, but physically contacts stage 2 starting at tick 286; it therefore does not qualify for that route. No profile in this sample established an exact alternate route at both rates.

The glass and relay split-only cases explain why a trigger record alone is insufficient: a player can skim above a descending face while still entering its tall checkpoint/split envelope. The report preserves both observations. Conversely, the few runs that avoided stage 2 entirely still needed a finish and all other intended physical stages before they could qualify.

**Disposition: PROMOTE the three main-line examples; keep crest-skip generation in LAB.** The bounded search found a real rate-specific skip and substantial evidence that topology alone overstates route coverage. It did not prove any unobserved route impossible for a human or for a different controller.
