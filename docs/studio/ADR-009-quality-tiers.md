# ADR-009 — Quality tiers, Auto quality and on-demand rendering

Status: **Proposed** (built in Phase 1, 2026-11-28; awaiting the owner's acceptance).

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
