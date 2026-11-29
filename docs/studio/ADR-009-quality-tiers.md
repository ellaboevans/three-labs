# ADR-009 — Quality tiers, Auto quality and on-demand rendering

Status: **Proposed** (built in Phase 1, 2026-11-28; awaiting the owner's acceptance). **One addition on 2026-11-29, also Proposed:** Medium and Low draw part of depth of field smaller; see "Performance pass".

## Context

Phase 0 measured the studio at about 30 fps in Studio view and 20 fps in Camera view on an Apple M3 at 2560 × 1600, with the GPU's per-pixel work as the limit, and found the three largest costs: transmission glass (in every scene, Studio view included), reflection rebuilds while dragging, and depth of field. PRD-002 asks for Low / Medium / High / Cinema tiers (R3), adaptive quality that steps resolution first, then effects, then tier, with hysteresis (R4), mode-aware effects (R5) and cheap idle (R6).

Phase 1 also found, by counting WebGL allocations, that GPU memory was 768 MB in Studio view and 1,175 MB in Camera view, and that it grew by about 515 MB on every Studio↔Camera switch (PRD-002 "Phase 1 results").

## Decision

1. **Four tiers** (`src/studio/quality.ts`). High is the old "High" look; heavy effects run in Camera view only at every tier (RULES 21).

   | | Low | Medium | High | Cinema |
   | --- | --- | --- | --- | --- |
   | Frame target | 30 fps | 60 fps | 60 fps | none |
   | Pixel ratio (max → adaptive floor) | 1 → 0.75 | 1.5 → 1 | 2 → 1.25 | screen's, fixed |
   | MSAA (post buffers) | 0 | 0 | 4 | 4 |
   | Glass transmission (Camera view) | off (cheap glass) | on, half-resolution buffer | on | on |
   | Mirror turntable (Camera view) | off | off | 512 | 1024 |
   | Bloom (Camera view) | off | off | on | on |
   | Depth of field (Camera view) | on | on | on | on |
   | Key shadow map | 512 | 1024 | 1024 | 2048 |
   | Reflection map | 128 | 256 | 256 | 256 |

   Studio view at any tier: no transmission (a cheap additive glass that adds the same reflections and highlights but does not refract), no mirror, no depth of field, no bloom.

2. **Auto is the default.** It walks one ladder of rungs, best first: High 2 → 1.25, then Medium 1.5 → 1, then Low 1 → 0.75 (on a 2× screen). Resolution steps first; a tier change is the effects step. It starts on Medium's top rung.
3. **Cost from the GPU, when the browser can say.** Each frame is timed with `EXT_disjoint_timer_query_webgl2` (available in Chrome on the M3). Knowing GPU time, Auto predicts which rung fits (cost scales with pixel count) and jumps straight to it, up or down. Without the timer it uses frame intervals, which on a 60 Hz display cannot show headroom, so it only ever steps down.
4. **Hysteresis.** Ignore the first second (shader compiles) and 0.6 s after every change; decide on 0.5 s windows of consecutive frames; step down above 110 % of target; step up only to a rung predicted under 80 % of target while calibrating (first 3 s) and under 60 % afterwards; a rung that fails within 4 s of being tried is never tried again in that context (Studio or Camera view). Calibration gives up after 6 s.
5. **The user can pin a tier.** A pinned tier still adapts its resolution within its own range, except Cinema. The current tier and resolution are shown under the Quality buttons.
6. **Render on demand.** The canvas uses `frameloop="demand"`. Anything that animates asks for the next frame (`invalidate`): camera glides and the auto tour, the spinning turntable, orbit damping (drei does this), Auto while calibrating, and the dev perf harness during runs. Idle is 0 frames per second.
7. **Reflection map while dragging** (ADR-002 §3): 64 px cube while a light is dragged or changes arrive in a burst (a slider); one full-size rebuild on release or after 250 ms of quiet.
8. **Memory.** The canvas has no antialiasing of its own (post-processing renders off-screen with its own MSAA, so canvas MSAA buffers were unused). Both cameras stay mounted: three.js keeps one transmission buffer per camera object and never frees it, so re-creating the camera on each mode switch leaked about 515 MB per round trip at 2×.
9. **Static props are merged by material** (`src/studio/batch.tsx`): the room shell, ceiling and set dressing go from 272 meshes to 73 draw calls. Instancing is not used: nothing static repeats with a changing transform, and merging gives the same saving.

## Correction (Phase 2, 2026-11-28): a tier change could leave the canvas black

Found while testing imports: picking High from Medium or Low, going back down, or Auto stepping between tiers on its own, could leave the canvas black until something else moved. Cause: the canvas renders on demand, and applying a new pixel ratio resizes the drawing buffer, which clears it, after the last frame had been drawn; nothing asked for another. Phase 1's checks went through the perf harness, which keeps frames coming, so it did not show. Confirmed on the Phase 1 code before any Phase 2 change.

Fix: `QualityDirector` asks for three frames whenever the applied pixel ratio or the MSAA sample count changes (three, so the rebuilt effects chain is in place). Checked with the canvas idle: Low → High → Medium → Cinema → Auto, then a product change, each showing the picture. Idle still renders 0 frames per second. RULES 23 now says so.

## Correction (Phase 6, 2026-11-29): changes that never reached the picture

Found while testing the Phase 6 tutorial and reproduced on the previous commit with real clicks, so it predates Phase 6. In the idle canvas, some changes (switching a light off, its power) did not redraw; the picture stayed as it was until something else moved.

**Cause.** react-three-fiber redraws a changed object only when no frame is pending (`internal.frames === 0`). `QualityDirector`'s `invalidate()` from inside its effect, while calibrating, was counted as a pending frame, but with the loop stopped no frame ran, so the count stayed at 1. After that, every later prop change asked for nothing.

**Fix.** That call now runs in a microtask, after React's commit (`qualityRuntime.tsx`). Captures for the review and the Journal also ask for a fresh frame before reading pixels (ADR-010 §7).

**Checked with the canvas idle:**
- Switching the key light off and on changes the picture: mean difference 7.81, was 0.02.
- All lights off, then full power: mean brightness 4.25 → 121.57.
- The tier-switch sequence above shows the picture each time.
- Idle draws 0 frames.

Proposed with ADR-010.

## Performance pass (2026-11-29): depth of field's background blur on Medium and Low

Proposed until the owner accepts it. Asked for by the owner: find what stops Camera view holding 60 fps at Medium and fix the biggest cost first. Numbers and method are in PRD-002 "Performance and framing pass".

**What was found.** Camera view at Medium is limited by the graphics chip (the main thread uses under 1 ms a frame). With nothing else using the machine it already held 60 fps for all three products; what stopped it in Phases 1, 2 and 4 was other work on the same GPU, because the margin is thin: a frame costs about 11 ms for the watch, 12 ms for the ring and 14 ms for the bottle, against 16.7 ms. The largest single cost is **depth of field, about 3 ms**. Inside it, the largest part is one pass: the effect library blurs what is in front of the focus at half the picture's resolution, but draws the last blur pass of what is behind it at full resolution.

**Decision.** Add one row to the tier table in decision 1:

| | Low | Medium | High | Cinema |
| --- | --- | --- | --- | --- |
| Depth of field: background blur's last pass | half size | half size | full size (the library's) | full size |

Built in `src/studio/dof.ts` (the tier field is `camera.dofBackground`). It changes the size of one of the library's own buffers and adds no shader code. Depth of field stays **on** at every tier, as decided in decision 1.

**What it changes in the picture.** The focus map and the mask that keeps sharp things out of the background blur stay at full size, so in-focus edges are as before (compared at 2× zoom on the bottle, watch and ring). Small bright highlights in the blurred background are slightly softer. High and Cinema are untouched.

**What it saves** (old and new alternated in the same sessions): about 1.0 ms a frame for the watch, 0.4 ms for the bottle and 0.5 ms for the ring, and 13 MB of memory in Camera view. Small against the 3 ms depth of field costs, because the rest of it cannot be made smaller without touching in-focus edges.

**Tried and not done.**
- *The masking pass and the focus map at half size as well:* saves about 1.3 ms more, but leaves a soft fringe on in-focus edges (seen on the watch's lug and the ring). Rejected.
- *The whole blur at quarter size:* saves about 0.5 ms and puts dotted artefacts on blurred curves. Rejected.
- *A smaller refraction buffer for the bottle's glass* (decision 1's "half-resolution buffer"): from half to a third saves about 0.5 ms, to a quarter 0.7 ms; the pass's cost is re-drawing the whole scene, not its pixels. Not changed.

**Not decided here, for the owner.** The bottle at Medium's top resolution (1.5×) holds 60 fps only when the machine is cool and idle. The one lever that would give it real room is the resolution itself, for example Medium at 1.25× in Camera view, which is a change to decision 1 and was not made. As the app actually runs a pinned Medium (decision 5: it adapts within its range), the bottle steps down to 1× within 1.5 s and then holds 60 fps; Auto's GPU timer reads high on this chip, so it steps further than it needs to (1× where 1.25× would probably do). Not changed.

**For whoever measures next.** Three things spoilt runs on this machine: another browser measuring at the same time (in earlier phases this was not checked for; the harness wrapper used here refuses to start until the machine is quiet); system housekeeping (a cache purge pushed the load to 27 during one run); and the frame-rate-cap-off pass itself, which after about 20 s of rendering puts the machine into a slower state that lasts minutes, so its later rows cannot be compared with its earlier ones. Cap-off comparisons here were made in short browser sessions with rests between.

## Consequences

- Medium meets the placeholder Medium budget for draw calls, triangles and GPU memory in all three Phase 0 scenes (PRD-002). Its frame-rate target is not yet verified on a quiet machine.
- **Studio view looks slightly different from before at every tier**: the glass no longer refracts or tints, and there is no bloom glow on the LED battens, the bright highlights or the US flag's white stripes. Camera view at High is unchanged (pixel-compared).
- Auto's choice depends on the machine and its load, so the same saved setup can render at a different tier in another session.
- On a shared GPU, timer queries include time spent waiting for other work, so Auto errs toward lower tiers when the machine is busy.
- High still exceeds its placeholder memory budget in Camera view (821 MB against 500 MB): four-sample half-float post buffers and the four-sample transmission buffer at 2560 × 1600 are most of it.
- The softboxes and their stands (about 26 meshes each) are not batched, because they move. They are most of the remaining draw calls in Studio view.

## Alternatives considered

| Option | Why not |
| --- | --- |
| drei `PerformanceMonitor` / `AdaptiveDpr` | Interval-based only (no headroom on a 60 Hz display) and no tier ladder; the controller here is about 250 lines and unit-tested |
| Probe upward on a timer without GPU timing | Flip-flops: every probe that fails is a visible stutter |
| Lower MSAA at High to meet its memory budget | Changes the High look; Medium exists for that |
| Instancing the static props | Same draw-call saving as merging for objects that never move, more code |

## Open questions

- Whether this MacBook counts as a Medium or High machine for the tier table (PRD-002).
- Remember Auto's settled rung per device, so a reload starts there and renders the same as last time?
- Batch the softboxes (re-merge on release only)? Only if a lower tier needs the draw calls.
