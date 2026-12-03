# PRD-002 — Performance

Status: Proposed · Depends on: ADR-001, ADR-002, ADR-003

**Scope decision: desktop only.** No phone or tablet support. Targets assume laptops and desktops with a mouse and keyboard. Touch is out of scope.

## Problem

We render a large scene in the browser, and every feature we have planned (more props, a character, more lights) adds cost. Until Phase 0 we had **zero real measurements**: the only renderer we had run was software GL at about 0.5–1 fps, which says nothing about real hardware. Performance has to become a feature with numbers, not a hope. The first real numbers are in "Baseline" below (one machine so far).

## Goals

1. Know where the frame time goes, on real devices, with a repeatable test.
2. Hold a frame-rate target per quality tier.
3. Degrade gracefully and automatically; never let the page freeze.
4. Keep first load acceptable on ordinary connections.

## Non-goals

- Matching native engines.
- Phones and tablets (out of scope).

## Proposed targets (to be set after Phase 0 baselines)

Starting points only, **still placeholders**. The sources we found disagree on exact numbers, so these are to be replaced with our own measurements. Phase 0 measured one machine (see "Baseline" below); that is not enough to set three tiers, so nothing in this table has been changed.

| Tier | Device class | Frame rate | Draw calls | Triangles | Texture memory |
| --- | --- | --- | --- | --- | --- |
| Low | integrated GPU laptop | 30 fps | ≤ 120 | ≤ 250k | ≤ 200 MB |
| Medium | mainstream laptop with a modest GPU | 60 fps | ≤ 200 | ≤ 400k | ≤ 300 MB |
| High | discrete GPU | 60 fps | ≤ 350 | ≤ 1M | ≤ 500 MB |
| Cinema | any, on demand | no target | n/a | n/a | n/a |

Load: first interactive under 5 s on a fast connection, under 15 s on slow 4G, with the room shown progressively.

## Baseline (Phase 0, measured 2026-11-28)

First real-hardware numbers. One machine only; the other two device classes in the measurement plan are **not measured**.

**Conditions.** MacBook, Apple M3 (8 cores, 8 GB, integrated GPU, 60 Hz display). GPU renderer string: `ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)`. Chrome 158, three.js r187, development build (`next dev`). Canvas 1280 × 800 CSS px at pixel ratio 2, so a 2560 × 1600 drawing buffer. App defaults: Rembrandt preset, props on, turntable still, 0 EV, Quality High. 8 s measured per run after a 2 s unrecorded pass over the same camera path. Raw files: [`perf/baseline-2026-11-28-apple-m3.json`](./perf/baseline-2026-11-28-apple-m3.json) and [`perf/ablations-2026-11-27-apple-m3.json`](./perf/ablations-2026-11-27-apple-m3.json).

About the two files. The 11-28 file holds the vsync baseline and stable Set and Shoot ablations; it flags itself `unstable` because its two Walk baselines disagree (117 vs 63.8 ms), so its Walk ablations are not used. The 11-27 file is the one run where all three scenes were stable, and is the source of the Walk ablations. It was written by an earlier version of the harness and carries a "CONTENDED" note from a system-load check that turned out to fire on the harness's own load; that check was replaced by the repeated-baseline test. The file is kept as written.

### Frame time and counters (vsync on, as a user sees it)

| Scene | p50 ms | p95 ms | p99 ms | Mean fps | Draw calls, median (min–max) | Triangles, median | Textures | Geometries | Main-thread p50 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Walk (Wide view) | 33.3 | 34.0 | 50.0 | 29.9 | 508 (490–520) | 80,295 | 45 | 253 | 3.5 |
| Set (close view) | 33.3 | 50.0 | 50.3 | 28.5 | 351 (330–366) | 71,975 | 46 | 265 | 3.0 |
| Shoot (Camera view, all effects) | 50.0 | 50.8 | 66.6 | 21.2 | 239 (235–247) | 72,729 | 64 | 256 | 2.6 |

How to read it:

- With vsync on, frame time snaps to multiples of 16.7 ms. 33.3 ms is "one frame every two refreshes" (30 fps); 50 ms is every three (20 fps).
- Draw calls and triangles are per frame and summed over every pass (shadow, transmission, mirror, post), so they are higher than the number of objects on screen. They are exact and repeat run to run.
- Main-thread time is about 3 ms of each frame. The rest is the GPU. On this machine the limit is per-pixel work, not the number of draw calls.
- Repeatability: four separate runs from a rested machine gave Walk 33.3–33.5, Set 33.3–33.4 and Shoot 50.0 ms p50.
- **The machine has a second, slower state.** After several minutes of continuous GPU load the same scenes measured 66.8 / 66.7 / 100 ms p50, about twice as slow, and recovered after four idle minutes. Heat on a fanless laptop is the likely cause; this was not confirmed. Other jobs running on the machine during the session also disturbed some runs.

### Against the placeholder budgets

| Budget | Measured on this machine | Placeholder (High / Medium / Low) | Result |
| --- | --- | --- | --- |
| Frame rate | 30 / 28 / 21 fps (Walk / Set / Shoot) | 60 / 60 / 30 fps | Below Medium and High in every scene; Shoot is below Low |
| Draw calls | 508 / 351 / 239 | ≤ 350 / ≤ 200 / ≤ 120 | Walk is over every tier; Set is just over High |
| Triangles | 80k / 72k / 73k | ≤ 1M / ≤ 400k / ≤ 250k | Well inside every tier |
| Texture memory | **not measured** in Phase 0 (three.js reports a count, 45–64, not bytes). *Measured in Phase 1 with the WebGL allocation ledger: 768 MB in Studio view and 1,175 MB in Camera view for this code; see "Phase 1 results".* | ≤ 500 / ≤ 300 / ≤ 200 MB | Over every tier |
| p99 no worse than 2× p50 | 1.5× / 1.5× / 1.3× | 2× | Holds, with the vsync snapping caveat above |

Which tier this MacBook should count as (Medium or High) is not decided. The tier table above is unchanged and is still a placeholder.

### Where the time goes (ablation runs)

Each scene was repeated with one cost switched off. These runs use Chrome with its frame-rate limit disabled, so frame time follows cost instead of snapping to the display, and they run in the machine's slower sustained state. Use them to compare costs, not as user-facing frame rates. Each scene's baseline was measured twice per run; a scene only counts as stable when the two agree within 10%.

Saving in p50 frame time when the cost is removed (ms, and share of that scene's frame). Ranges are across stable runs.

| Cost removed | Walk (1 stable run, reference 49 ms, noise ±3.9) | Set (2 stable runs, reference 47–63 ms) | Shoot (3 stable runs, reference 69–85 ms) | Draw calls it accounts for |
| --- | --- | --- | --- | --- |
| Transmission glass | 22 ms (45%) | 16–23 ms (35–37%) | 24–28 ms (33–36%) | 237 / 162 / 94 |
| Reflection rebuild, during a light drag | 28 ms (38% of a drag frame) | 15–21 ms (16–28%) | 17–22 ms (17–22%) | 0 |
| Depth of field | not active | not active | 16–19 ms (23–27%) | 11 |
| Five point lights | 9 ms (18%) | 2–8 ms (4–12%) | 7–10 ms (10–13%) | 0 |
| Bloom | 7 ms (15%) | −1 to 1 ms (noise) | 3–7 ms (4–9%) | 16–19 |
| Mirror turntable | not active | not active | 1–4 ms (1–6%) | 92 |
| Shadows (key spot, VSM) | 2 ms (within noise) | −4 to 1 ms (noise) | 2–4 ms (2–5%) | 11–14 |

The reflection rebuild is compared against a simulated light drag, not the idle baseline, because it only runs while a light changes. In that drag the map was rebuilt on nearly every frame (88 rebuilds in 97 frames). Dragging a light costs 26–34 ms per frame more than idle; 15–28 ms of that is the rebuild and the rest is the scene reacting to the moving light.

**Top three cost centres, from the data:**

1. **Transmission glass.** A third to almost half of the frame in every scene, and it re-draws most of the scene (237 of Walk's 508 draw calls). Walk and Set pay it in full today, which is what R5 says should not happen.
2. **Reflection-map rebuild while dragging a light.** It runs on almost every frame of a drag and is the largest single part of the drag's cost.
3. **Depth of field** in Shoot: about a quarter of the frame.

The five point lights come next (roughly 10–18% in Walk and Shoot). The mirror turntable, the shadow pass and bloom are small on this machine: each is under 10% and mostly near the noise. That differs from the expectation in "What costs what" above, where the mirror was assumed to be a major cost.

Confidence: the Shoot results repeated in three runs and the Set results in two. Walk's ablations come from a single stable run, so treat its smaller rows (bloom, point lights, shadows) as provisional.

### Not measured

- A Windows laptop with an integrated GPU, and a desktop with a discrete GPU (measurement plan step 3). Low and High tiers stay guesses until then.
- Texture memory in MB (measured in Phase 1, see below), load times and transfer size.
- A production build. The hook exists only in development; rendering is the same code, but React runs in development mode.
- Other pixel ratios through the harness. While taking screenshots at pixel ratio 1 (1280 × 800 buffer) the overlay read 60 fps in both Wide and Camera view. That is an observation, not a harness run, but it fits the per-pixel conclusion above.
- Browsers other than Chrome.

## Flag cost (Phase 0b, measured 2026-11-28)

Same machine, browser and settings as the baseline. The harness ran four times in a row, alternating **with** and **without** the flag (with, without, with, without), so drift during the session hits both sides equally. Without-flag runs commented out the one `<GhanaFlag />` line and nothing else. All four files are marked stable.

| Scene | Draw calls (median) | Triangles (median) | Textures | Geometries | Frame time |
| --- | --- | --- | --- | --- | --- |
| Walk | 508 → 510 (+2; max 520 → 526) | 80,295 → 84,135 (+3,840) | 45 → 47 | 253 → 256 | no difference detected |
| Set | 348–352 → 354–358 (+2 to +6) | 71,975 → 77,743 (+5,768) | 46 → 48 | 265 → 268 | no difference detected |
| Shoot | 239 → 239 | 72,729 → 72,729 | 64 → 66 | 256 → 260 | no difference detected |

- **Against the budget.** The flag is 4 meshes (cloth, wood, dark hardware, lit strip): 4 draw calls per pass, 1,920 cloth triangles, 3,202 in all. No per-frame code. It casts and receives no shadows, so it adds nothing to the shadow pass.
- **Why Walk and Set gain more than 4.** The glass bottle's transmission pass draws the opaque scene a second time, flag included. The cloth drawn twice accounts for Walk's +3,840 triangles exactly (2 × 1,920). This is the existing transmission cost (top cost centre above), not something the flag adds.
- **Frame time.** vsync p50 was identical with and without the flag in Walk and Set (66.6–67.1 ms; the machine was in its slower, heat-limited state throughout). Uncapped p50 differences (Walk 41.4 and 46.9 ms with the flag, 56.1 and 40.7 without) are smaller than run-to-run noise, so the flag's frame-time cost is below what this setup can resolve.
- **Texture memory** is not measured. By calculation (not measurement), the 2048 × 1365 RGBA texture with mipmaps is about 15 MB, and the 128 px weave about 0.1 MB.
- Raw files: [`perf/flag-ab-2026-11-28-apple-m3/`](./perf/flag-ab-2026-11-28-apple-m3/).

### US flag and the renamed sign (measured 2026-11-28)

Same machine and settings, vsync pass only, one run with and one without the `<UsFlag />` line. Draw calls, triangles, textures and geometries are exact counts, so one pair is enough for them.

| Scene | Draw calls (median, min–max) | Triangles (median) | Textures | Geometries |
| --- | --- | --- | --- | --- |
| Walk | 511 → 518 (492–526 → 500–534: +8) | 84,927 → 90,563 (+5,636) | 47 → 49 | 256 → 260 |
| Set | 358 → 356 (338–368 → 338–368: no change) | 77,767 → 77,819 (+52, along-path variation) | 48 → 50 | 268 → 272 |
| Shoot | 239 → 239 | 72,729 → 72,729 | 66 → 68 | 260 → 264 |

- Walk gains 8 calls: the flag's 4 meshes, drawn twice because the glass's transmission pass redraws the opaque scene. Set and Shoot do not see it.
- Textures and geometries rise in every scene because they are loaded even when the flag is out of view.
- **The renamed sign** costs no draw calls and 24 triangles in Walk (84,903 → 84,927 against the Phase 0b run): six more letters, two triangles each, in two passes.
- **Frame time is not resolved.** Shoot's p50 moved 66.7 → 133.2 ms between the two runs with identical counters, and the flag is not in that view: the machine changing heat state, as in the baseline caveats. No frame-time claim is made.
- Raw files: [`perf/us-flag-ab-2026-11-28-apple-m3/`](./perf/us-flag-ab-2026-11-28-apple-m3/).

## Phase 1 results (measured 2026-11-28)

What changed (ADR-009): static props merged by material; heavy effects in Camera view only; Low / Medium / High / Cinema tiers with Auto; reflection map at 64 px while dragging; render on demand; no canvas antialiasing (unused under post-processing); cameras kept mounted (fixes a leak).

**How it was measured.** Same Apple M3 MacBook and Chrome 158. "Before" is commit `75c2a1e` (Phase 0 plus both flags and the renamed sign), served unchanged from a separate git worktree, so before and after ran in the same session and could be alternated. Each tier is pinned at its top resolution. GPU memory comes from a new **WebGL allocation ledger** (`scripts/perf-glmem.js`, injected before the app loads): it counts every texture and renderbuffer the page asks WebGL for, sized from format and dimensions. Driver overhead is not included, and the canvas's own buffer is an estimate from its size. Raw files: [`perf/phase1-2026-11-28-apple-m3/`](./perf/phase1-2026-11-28-apple-m3/).

**The machine was not quiet.** Throughout the session another application shared the GPU. The old code's Walk scene took 108–115 ms per frame against 33 ms in Phase 0, about 3× slower, at a system load of only 4–10. Counters and memory are exact regardless. Frame times are only comparable with each other (before and after were alternated, twice), not with Phase 0.

### Draw calls, triangles and GPU memory (exact)

| Scene | Before (old High) | After: High | After: Medium | After: Low | Medium budget (placeholder) |
| --- | --- | --- | --- | --- | --- |
| Walk: draw calls | 518 | 182 | **182** | 182 | ≤ 200 |
| Walk: triangles | 90,563 | 55,797 | **55,797** | 55,797 | ≤ 400k |
| Walk: GPU memory | 768 MB | 362 MB | **140 MB** | 104 MB | ≤ 300 MB |
| Set: draw calls | 356 | 143 | **143** | 143 | ≤ 200 |
| Set: triangles | 77,975 | 49,169–49,329 | **49,297** | 49,329 | ≤ 400k |
| Set: GPU memory | 768 MB | 362 MB | **140 MB** | 104 MB | ≤ 300 MB |
| Shoot: draw calls | 239 | 191 | **100** | 63 | ≤ 200 |
| Shoot: triangles | 72,729 | 92,889 | **55,026** | 34,858 | ≤ 400k |
| Shoot: GPU memory | 1,175 MB | 821 MB | **252 MB** | 138 MB | ≤ 300 MB |

- **Medium is inside its placeholder budget in every scene.** Low is inside its memory budget (≤ 200 MB) but not its draw-call budget (≤ 120) in Walk and Set. High is over its 500 MB placeholder in Camera view (821 MB). Cinema: 410 MB in Studio view, 944 MB in Camera view (no budget).
- Studio-view draw calls are the same at every tier: tiers only change Camera-view effects, resolution, MSAA and buffer sizes.
- Merging: the room shell, ceiling and set dressing went from 272 meshes to 73 draw calls. Most of the remaining Studio-view calls are the three softboxes and stands (about 26 meshes each), the shadow pass and post-processing.
- Shoot at High has *more* triangles than before (92,889 against 72,729): merged meshes span the room, so the narrow camera culls less. It is far inside every triangle budget.
- **A leak fixed.** Before, every Studio↔Camera round trip added about 515 MB (2.8 GB after four, measured). After, memory stays flat (252 MB / 175 MB at Medium over four round trips). Cause: three.js keeps one transmission buffer per camera object, and the studio re-created its camera on every switch.

### Frame time (vsync, visible window, contended machine)

p50 / p99 ms, two alternated rounds each.

| Scene | Before (old High) | After: High | After: Medium |
| --- | --- | --- | --- |
| Walk | 115.4 / 149.3 · 108.3 / 150.4 | 50.5 / 150.0 · 66.6 / 101.8 | **33.3 / 66.1 · 33.3 / 50.7** |
| Set | 116.7 / 209.3 · 115.5 / 267.7 | 66.0 / 84.7 · 50.6 / 83.4 | **33.3 / 51.6 · 33.3 / 66.7** |
| Shoot | 150.1 / 199.7 · 134.0 / 199.6 | 149.5 / 188.2 · 117.5 / 176.1 | **67.0 / 104.3 · 66.6 / 84.9** |

- Under the same contention, Studio view is about 2× faster at High and 3× faster at Medium than before; Camera view is about the same at High and 2× faster at Medium.
- **Medium's 60 fps target is not met on this contended machine** (33 ms in Studio view, 67 ms in Camera view). Whether it holds on a quiet machine is **not measured**. p99 stays within 2× p50 in every Medium run.
- Main-thread time is 2–9 ms per frame in all runs: the GPU is the limit.

### Reflection rebuilds, idle and Auto

| | Before | After |
| --- | --- | --- |
| Reflection rebuilds during a light drag | all full size (256) | 64 px only; one 256 rebuild on release (a real mouse drag: 24 × 64 px during, 1 × 256 px on release) |
| Frames rendered per second at idle | every frame the browser offers | **0** (out of about 300 animation frames in 5 s) |
| Auto quality over 60 s (Walk, visible window) | — | one change, 2.15 s after the studio started rendering (5.4 s after navigation in a dev build): Medium 1.5× → Low 1×, median GPU 41.6 ms; no change in the remaining 58 s; p50 17.4 ms at Low 1× |

Auto chose Low because the shared GPU made every frame slow, and timer queries on a shared GPU include time spent waiting. On a quiet machine it would be expected to settle higher; that is not measured.

## Phase 2 results (measured 2026-11-28)

Each preset against the Medium budget. Apple M3 (integrated GPU, 8 GB), Chrome, `ANGLE Metal Renderer: Apple M3`, development build, Medium tier at 1.5× (1920 × 1200), `npm run perf -- --tier medium --no-ablations --product <id>`, six runs in the order bottle, watch, ring, ring, watch, bottle, then one more for the watch and the ring after a memory fix. Raw JSON and screenshots: `perf/phase2-2026-11-28-apple-m3/`. The harness gained `--product`; the Shoot scene sweeps round the product's own hero shot.

### Draw calls, triangles and GPU memory (exact; the same in every run)

| Preset | Draw calls Walk / Set / Shoot | Triangles Walk / Set / Shoot | GPU memory Walk / Set / Shoot | Medium budget (placeholder) |
| --- | --- | --- | --- | --- |
| Bottle | 181 / 142 / 98 | 57,141 / 50,673 / 56,370 | 140.2 / 140.2 / 251.5 MB | ≤ 200 calls, ≤ 400k triangles, ≤ 300 MB |
| Watch | 183 / 153 / 62 | 55,933 / 50,867 / 34,578 | 140.5 / 140.5 / 217.4 MB | same |
| Jewellery | 179 / 149 / 52 | 62,659 / 57,483 / 31,788 | 140.2 / 140.2 / 217.1 MB | same |

- **All three are inside the Medium budget for draw calls, triangles and memory in all three scenes.** The tightest is the watch in Walk: 183 of 200 draw calls.
- The bottle is one draw call lighter than Phase 1 (cap and collar merged) and about 1,340 triangles heavier per frame (the collar now casts a shadow with the cap). Memory is unchanged.
- The watch and the ring use 34 MB less than the bottle in Camera view and far fewer draw calls: neither has refracting glass, so the transmission pass and its buffer are never made.
- **A leak found and fixed during this measurement.** The first six runs showed the watch and ring 4.0–4.3 MB above the bottle. Cause: the baked contact shadow was re-created for each product and its buffers were not freed. It is now re-baked in place; the re-check runs give the figures above, and four rounds of bottle → watch → ring → bottle leave the allocation ledger unchanged (116.10 MB each time, in a different window size).
- Idle: 0 frames rendered per second with each preset.

### Frame time: not a valid measurement

**Medium's 60 fps target is not verified for any preset.** The machine was under very heavy load from other work for the whole session (1-minute load average 12 to 133), far worse than in Phase 1. For the record only, vsync p50 across the runs: Bottle 17–32 / 32–33 / 66–100 ms (Walk / Set / Shoot), Watch 18–50 / 32–33 / 35–68 ms, Jewellery 17–50 / 32–50 / 49–100 ms. The same preset moved by a factor of two or three between its own runs, so these cannot rank the presets or be compared with Phase 1. What can be said from the exact counters: the watch and the ring draw less than the bottle in every scene and skip the transmission pass, the largest single cost in Phase 0's ablations, so there is no reason to expect them to be slower. A quiet-machine run is still owed, for Phase 1 and Phase 2 alike.

### Import

16 test files through the real file input (5 valid, 11 broken), development build: every broken file refused with a plain sentence in 92–418 ms; valid files on the turntable in 168–703 ms (a 17 MB file near the cap: 703 ms). Longest single main-thread task during any import: 140 ms. Longest gap between frames: 168 ms. An imported model's cost is bounded by its limits: at most 200,000 triangles, 48 draw calls and 24 textures of 2048 px.

## Phase 4 results (measured 2026-11-28)

The baked room in both moods against the Medium budget. Apple M3 (integrated GPU, 8 GB), Chrome, `ANGLE Metal Renderer: Apple M3`, development build, Medium tier at 1.5× (1920 × 1200), bottle on the turntable, `npm run perf -- --tier medium --no-ablations --idle --mood <m>`. Raw JSON: `perf/phase4-2026-11-28-apple-m3/`. The harness gained `--mood` (it cannot click the entry screen, so it asks the development build for a mood). The `pointLights` ablation is gone, with the lights.

### Draw calls, triangles and GPU memory (exact; the same in every run)

| Mood | Draw calls Walk / Set / Shoot | Triangles | GPU memory Walk / Set / Shoot | Medium budget (placeholder) |
| --- | --- | --- | --- | --- |
| Before Phase 4 (live room lights) | 181 / 142 / 98 | 57,141 / 50,609 / 56,370 | 140.2 / 140.2 / 251.5 MB | ≤ 200 calls, ≤ 400k triangles, ≤ 300 MB |
| **Noir** | 181 / 142 / 98 | unchanged | **156.2 / 156.2 / 267.5 MB** | same |
| **Daylight** | 181 / 142 / 98 | unchanged | **156.2 / 156.2 / 267.5 MB** | same |

- **Both moods are inside the Medium budget on every counter.** The only change is the lightmap: one 2048² texture without mipmaps, **16.0 MB**. Only one mood's is ever loaded.
- **A waste found and fixed during this measurement.** The first runs showed 176.2 / 287.5 MB. An environment map I had added so baked surfaces could ignore the fill light cost 4 MB a copy (this three.js makes every such map at least 256 px), and development mode made five copies. Baked surfaces now reuse the studio's reflection map at zero intensity; the figures above are after the fix.
- Idle: 0 frames rendered per second in both moods.

### Frame time

**Both moods, four runs in the order Noir, Daylight, Daylight, Noir, while the machine was very busy (load 26–190).** Vsync p50 was 16.7 / 16.7 / 33.4 ms (Walk / Set / Shoot) in all four; p95 33–50 ms and p99 34–100 ms. Uncapped p50: Noir 11.1 / 11.7 / 27.5 and 10.7 / 12.2 / 29.1 ms; Daylight 11.7 / 12.4 / 28.8 and 10.6 / 12.3 / 34.0 ms. The moods do not differ, as expected: they run the same shaders on the same geometry.

**Before and after, alternated in one session at load 5–30** (previous commit, Noir, previous commit, Noir):

| Run | Vsync p50 / p95 / p99 ms: Walk | Set | Shoot | Uncapped p50: Walk / Set / Shoot |
| --- | --- | --- | --- | --- |
| before 1 | 16.7 / 18.1 / 18.5 | 16.7 / 18.1 / 18.4 | 16.7 / 49.9 / 187.5 | 11.6 / 15.2 / 42.1 |
| after 1 | 16.8 / 66.4 / 96.9 | 16.8 / 33.9 / 49.4 | 33.4 / 50.5 / 50.9 | 12.2 / 12.8 / 29.0 |
| before 2 | 16.7 / 17.3 / 17.6 | 16.7 / 17.4 / 17.6 | 33.4 / 50.4 / 66.7 | 14.8 / 15.5 / 33.2 |
| after 2 | 16.7 / 17.4 / 17.6 | 16.7 / 17.5 / 17.6 | 16.7 / 66.6 / 199.6 | 12.5 / 14.7 / 34.4 |

- **No measurable change from baking the room.** Neither frame intervals nor GPU timer queries show a consistent difference; the run-to-run spread is as large as any gap. The saving ADR-002 expected from removing the five point lights and the hemisphere light is not seen at Medium on this machine.
- **Medium in Studio view (Walk and Set) held 60 fps in the two quietest runs**, one before and one after: p50 16.7 ms with p99 17.6 ms. This is the first time that has been shown (it was open since Phase 1); the machine was quieter than in any earlier run but still not idle (load 5–15), so treat it as likely, not settled.
- **Medium in Camera view (Shoot) does not hold 60 fps:** p50 is 16.7 or 33.4 ms from run to run, with p99 from 50 to 200 ms. Still open.


## Phase 5 results (measured 2026-11-29)

Apple M3, Medium at pixel ratio 1.5 (1920 × 1200), both moods. New harness scene **Lap**: the first-person walker plays the scripted lap of the room (`walk/lap.ts`) at eye height with its physics running, 70 s measured. The GPU was shared with other work for part of the session (load average 3 to 106), so frame times are compared only within the session. Files in `perf/phase5-2026-11-29-apple-m3/`.

| Scene | Draw calls | Triangles | GPU memory | vsync p50 / p95 / p99 ms |
| --- | --- | --- | --- | --- |
| Lap (first person), quiet machine (load 3–4), three alternated runs | 50 | 22k | 156.2 MB | Noir 16.7 / 18.3 / 18.6 and 16.7 / 18.3 / 18.5; Daylight 16.7 / 18.2 / 18.5 |
| Lap, loaded machine (load 15–47) | 44–50 | 21–22k | 156.2 MB | Daylight 16.7 / 18.1–18.3 / 18.6 (two runs); Noir 16.7 / 33.2–33.4 / 34.5–34.9 (two runs, load 21–35) |
| Walk (Wide view, for reference), loaded | 181 | 57k | 156.2 MB | 16.7 / 18.3–33.4 / 32–35 |

- **Walking holds 60 fps at Medium in both moods** on this machine when it is not loaded: three alternated runs, p99 at most 18.6 ms. Under load, Noir's lap dropped about one frame in twenty to 30 fps in two runs while Daylight did not; with the load gone the difference went too, so this is load, not mood.
- First person is cheaper to draw than the orbiting Wide view (about 50 draw calls against 181), because at eye height most of the room is out of view.
- Physics cost is in these numbers (the walker runs every frame). Uncapped p50 for the lap was 7.5–10.4 ms on the loaded machine.
- Rapier is a separate 2.2 MB chunk (its WebAssembly inlined) loaded only when the user first walks; nothing of it loads otherwise (checked in the production build).
- Not measured: Low and High tiers, other machines, the user's own walk with the mouse (the lap is scripted).

## Performance and framing pass (measured 2026-11-29)

Asked for by the owner: why Camera view does not hold 60 fps at Medium, the watch's frame rate on its own, and the Wide view reframed to show the whole Ghana flag. Apple M3 (integrated GPU, 8 GB), Chrome, `ANGLE Metal Renderer: Apple M3`, development build, Medium pinned at 1.5× (1920 × 1200) unless said. Files: `perf/pass-2026-11-29-apple-m3/` (its README lists every run, including the spoilt ones).

**How runs were kept honest.** Each run started only when the 1-minute load was under 4.5 and no other measurement browser was rendering, and was marked spoilt if either changed during it. This mattered: another session was measuring on the same machine for part of the day, a system cache purge pushed the load to 27 during one run, and one run was slow in every scene at a low load average. **The load is given with every number below.** Earlier phases did not check for other measurement browsers, which is the likeliest reason for their "contended machine" notes.

### 1. Camera view at Medium

**Before any change** (commit `550e52c`, vsync, Shoot scene, quiet machine): it already held 60 fps.

| Product | p50 / p95 / p99 ms | Load |
| --- | --- | --- |
| Bottle | 16.7 / 18.6 / 18.7 | 3.6 |
| Watch | 16.7 / 18.7 / 18.7 | 3.4 |
| Ring | 16.7 / 18.7 / 33.4 | 4.2 |

**What stops it, then.** The graphics chip, with little to spare: the main thread uses under 1 ms a frame, and with the frame-rate cap off a frame costs about **11 ms for the watch, 12 ms for the ring and 14 ms for the bottle** against 16.7 ms. Anything else using the GPU takes the 3 to 6 ms that are left.

**Where the time goes** (cap off; each cost removed between two baselines; only clean, quiet pairings are quoted):

| Removed | Frame cost | Saving |
| --- | --- | --- |
| Depth of field (watch) | 9.2–9.6 → 6.1 ms | **about 3.2 ms** |
| Depth of field (bottle) | 11.8 → 7.9 ms | about 3.9 ms |
| Glass refraction (bottle only) | 11.9 → 9.6 ms | about 2.3 ms |
| Key light's shadow (bottle) | 15.5 / 11.9 → 16.0 ms | none measurable |

Inside depth of field (watch, the effect's buffers shrunk one at a time): as built 10.6 and 9.4 ms; the background's last blur pass at half size 8.8 ms; the masking pass too 7.9 ms; the focus map too 7.5 ms. The blur itself at quarter size instead of half saved only 0.5 ms.

**The fix (ADR-009 "Performance pass").** Medium and Low draw the background's last blur pass at half size, as the foreground's already is. The masking pass and focus map stay full size because shrinking them left a fringe on in-focus edges.

**Old against new, cap off** (alternated inside short browser sessions with rests between; median of all runs, ms):

| Product | Old | New | Saving | Load |
| --- | --- | --- | --- | --- |
| Watch | 11.85 | 10.85 | **1.0 ms** | 2.3–4.8 (first session 2.7 → 9.9) |
| Bottle | 14.65 | 14.25 | **0.4 ms** | 2.3–3.8 |
| Ring | 14.13 | 13.20 | **0.5 ms** (quiet sessions: 11.8–13.1 → 11.1–12.0) | two sessions quiet at 4.0–8.0, two spoilt at 9–27 |

In the quiet sessions new was faster than the old run beside it in all but one of 16 comparisons, by up to 1.3 ms (the exception: the ring once, 12.0 against 11.9 ms). With the effect wrongly left unapplied (a mistake caught by the memory ledger), the same protocol read 10.60 against 10.45 ms: its noise is about ±0.3 ms. Memory in Camera view: bottle 267.5 → 254.3 MB, watch 233.4 → 220.2 MB, ring 233.1 → 219.9 MB.

**Old against new, vsync, Shoot scene** (p50 / p95 / p99 ms, load in brackets; `--with dofFull` is old):

| Product | Old | New |
| --- | --- | --- |
| Bottle | 16.7 / 18.2 / 18.7 (2.3) · 16.7 / 17.9 / 18.5 (3.6) · 16.7 / 18.3 / 18.5 (3.5) · 16.7 / 33.4 / 34.4 (5.1) · 33.3 / 50.0 / 51.6 (5.9) | 16.7 / 33.7 / 35.2 (3.3) · 16.7 / 18.2 / 18.5 (3.1) · 16.7 / 33.6 / 35.1 (3.6) · 16.7 / 18.3 / 18.5 (3.4) · Daylight 16.7 / 18.3 / 18.6 (3.4) |
| Watch | 16.7 / 17.2 / 17.6 (4.4) | 16.7 / 17.4 / 17.7 (4.8) · 16.7 / 18.2 / 18.6 (4.2) · 16.7 / 18.3 / 18.6 (6.4) · 16.7 / 18.5 / 121.6 (2.6) · 16.7 / 18.2 / 18.5 (1.9) · 16.7 / 33.3 / 83.4 (3.5) · Daylight 16.7 / 18.2 / 18.6 (2.7) |
| Ring | 16.7 / 17.2 / 17.6 (3.2) · 16.7 / 18.0 / 18.5 (3.5) | 16.7 / 17.5 / 18.1 (7.0) · 16.7 / 18.3 / 18.5 (3.7) · 16.7 / 18.2 / 18.5 (2.7) · Daylight 16.7 / 18.2 / 18.4 (2.4) |

Not in the table: three runs spoilt by a load spike (bottle new at load 23, watch old at 23, bottle new at 11) and one watch run that was slow in every scene (below).

- **Watch and ring hold 60 fps at Medium in Camera view** (p50 16.7 ms, p99 18.1–18.7 ms) whenever the GPU is free: the ring in 4 of 4 runs, the watch in 5 of 7. The watch's other two had a brief stall (1 to 5% of frames) at a quiet load.
- **The bottle holds it only some of the time, before and after:** 3 of 5 undisturbed new runs and 3 of 5 old ones. In the others about 5% of frames took two refreshes (p99 34–35 ms, just over twice p50) or, once, most of them did. Reason: it costs about 14 ms of 16.7 ms, the refraction pass re-draws the whole scene, and the machine gets slower as it warms. The fix's 0.4 ms does not change that.
- **As the app runs Medium** (a pinned tier adapts its resolution, ADR-009 decision 5), the bottle steps from 1.5× to 1× within 1.5 s and then holds: 16.7 / 18.3 / 18.5 and 16.7 / 18.3 / 18.6 ms (load 2.4 and 4.1; a third run was spoilt at load 16). Pinned at 1.5× in the same session: held in 2 of 3.
- **Not changed, and why:** the refraction buffer's size (half → a third saves about 0.5 ms; half → a quarter 0.7 ms) and Medium's resolution, which is the one lever with real effect and is the owner's decision.

### 2. The watch on its own

Medium, vsync, all four harness scenes, the watch on the turntable. p50 was 16.7 ms in every row but run 4.

| Run | Walk p95 / p99 | Set | Shoot | Lap | Load |
| --- | --- | --- | --- | --- | --- |
| Noir 1 | 18.2 / 18.5 | 18.3 / 18.5 | 18.3 / 18.6 | 18.3 / 18.6 | 3.1–6.4 |
| Noir 2 | 18.2 / 18.5 | 18.2 / 18.5 | 18.5 / **121.6** | 18.5 / **83.3** | 2.3–2.7 |
| Noir 3 | 18.2 / 18.5 | 18.3 / 18.5 | 18.2 / 18.5 | 18.3 / 18.5 | 1.8–2.1 |
| Noir 4 | **33.4 / 100.0** | **p50 33.6**, 66.5 / 66.9 | **p50 50.9**, 100.2 / 116.6 | 33.4 / 68.8 | 2.2–6.9 |
| Noir 5 | 18.2 / 18.4 | 18.2 / 18.5 | **33.3 / 83.4** | 18.1 / 18.5 | 3.5–5.1 |
| Daylight | 18.2 / 18.5 | 18.2 / 18.5 | 18.2 / 18.6 | 18.2 / 18.5 | 2.4–2.7 |

- **The watch is not slow.** It is the cheapest of the three to draw in Camera view (62 draw calls, 34.5k triangles, about 11 ms a frame against the bottle's 14 ms) and held 60 fps in every scene in three runs. Nothing in the watch was changed.
- Run 4 was slow in **every** scene, including Walk and Set which have the most room, at a low load average: something else was on the GPU that the load does not show. Runs 2 and 5 stalled briefly in Camera view only. The cause of those two was not found.
- This closes Phase 2's open item as far as this machine can: held when the GPU is free, not held in 3 of 6 runs when something else intervened.

### 3. Budgets after the pass (Medium; exact counters)

| Product | Draw calls Walk / Set / Shoot | Triangles | Memory once everything has been seen: Studio view / Camera view |
| --- | --- | --- | --- |
| Bottle | 153 / 142 / 98 | 53,931 / 50,641 / 56,370 | 156.2 (190.6 once Camera view has been used: three.js keeps the refraction buffer, as before) / **254.3 MB** (was 267.5) |
| Watch | 155 / 153 / 62 | 52,723 / 50,749 / 34,502 | 156.5 / **220.2 MB** (was 233.4) |
| Ring | 151 / 149 / 52 | 59,449 / 57,515 / 31,798 | 156.2 / **219.9 MB** (was 233.1) |

- All inside the Medium budget (200 calls, 400k triangles, 300 MB), and none worse than before. Idle: 0 frames a second.
- **Walk's numbers are of a new picture.** The Wide view was reframed (ADR-007), and the Walk scene starts from it. It now draws 153 calls and 53.9k triangles with the bottle (181 and 57.1k from the old view). Frame time: p50 16.7, p99 18.5–18.6 ms in every undisturbed run, both moods.
- **A memory reading that is not a saving.** In a fresh session the harness now reads 136 MB in Walk and 235 MB in Shoot (bottle), about 20 MB less than the worst case in the table, because the new Wide view does not look at the US flag and its texture is not sent to the GPU until it is seen. The table gives the figures after it has been.
- **Found, not fixed (it predates this pass):** after visiting High and returning to Medium, Camera view keeps about 25 MB more (bottle 234.2 → 259.4 MB in one session; the previous commit does the same, 267.5 → 292.7 MB). Still inside the budget.

### 4. What was not measured

Low and High tiers' frame rates; any other machine; a production build; the bottle on a machine with nothing else running at all (this one had other sessions and system services coming and going). Cap-off numbers after the first 20 s of a browser session are unreliable on this machine and were not used.

## Gallery results (measured 2026-11-30)

The framed photographs on the front wall (PRD-006, ADR-013). Apple M3 MacBook, Chrome headless on the GPU (ANGLE Metal), Medium pinned at pixel ratio 1.5 (1920 × 1200), bottle, Noir, development build, vsync pass only, 5 s per scene. One session with the gallery hung, one with its list emptied, minutes apart; draw calls, triangles and the memory ledger are exact, so one pair is enough for them. Raw files: [`perf/gallery-2026-11-30-apple-m3/`](./perf/gallery-2026-11-30-apple-m3/).

| Scene | Draw calls, emptied → hung | Triangles | GPU memory (ledger) | p50 / p99 ms, hung |
| --- | --- | --- | --- | --- |
| Walk | 175 → 178 | 84,751 → 84,983 | 146.0 → 149.0 MB | 16.7 / 33.4 |
| Set | 158 → 158 | 76,131 → 76,131 | 147.0 → 150.0 MB | 16.7 / 16.8 |
| Shoot | 104 → 104 | 93,914 → 93,914 | 237.5 → 240.5 MB | 16.7 / 16.8 |
| **Gallery** (new scene: facing the front wall, tracking 3 m along it) | 34 → 41 | 24,097 → 24,337 | 173.8 → 196.4 MB | 16.7 / 16.8 |

- **Inside the Medium budget on every counter** (200 calls, 400k triangles, 300 MB). The emptied figures equal the last recorded ones (PHASES "Phase 9", fourth follow-up) and the untouched commit `ce15983` measured the same day (Walk 175, 84,751, 146.0 MB).
- **What the gallery adds:** 7 draw calls and 240 triangles when the wall is in view; 3 calls and 232 triangles in Walk, which stands 0.7 m from the front wall with its back to it (the three merged meshes are inside the view's bounds; the four pictures are not). Memory: 3.0 MB for the plaques' texture, and 22.6 MB in all once the four pictures have been looked at. The pictures are not sent to the GPU until then, so Set and Shoot pay only for the plaques, and only in a session that has drawn them. Transfer: 257,954 bytes for the four files, after the room is on screen.
- **Walk's p99 of 33.4 ms with the gallery hung is one dropped frame in a 5 s run** (p95 16.8 ms); the emptied run's was 16.8 ms. One run each, on a machine with other work going on, so it is not evidence either way; it was not repeated.
- **The gallery scene's memory figure includes Camera view's leftovers:** it ran after Shoot in both sessions, so both numbers carry the buffers three.js keeps from Camera view. The difference between them is the gallery's.
- **Found, not fixed, and not the gallery's: Studio view does not come to rest in the harness.** *(Fixed 2026-12-02: the screens' preview re-armed its own trailing picture every frame; see "Photographer v2 adopted: results".)* "Idle" read 13.2 frames a second after the Gallery scene with the gallery hung, 13.2 with it emptied, 14 after Walk alone, 13.4 after Walk on the untouched commit `ce15983`, and 0 after Shoot. Earlier phases recorded "idle 0 fps" from runs that ended in Camera view. So something in Studio view keeps asking for frames at about the live preview's rate (PHASES "Phase 9", fourth follow-up: the screens' picture is redrawn at most 15 times a second while something moves). Whether a user's idle Studio view does the same, outside the harness, was not checked. RULES 23 says it should not.
- **With the fifth frame (2026-12-01, the maker's portrait).** The Gallery view moved back to 6 m, so its scene is of a new picture; measured emptied and hung from there, minutes apart: 37 → 45 draw calls, 24,421 → 24,721 triangles, 145.8 → 174.5 MB with all five pictures seen (that pair ran alone, without Camera view's leftovers). In the full run: Walk 178 calls, 85,041 triangles, 149.7 MB; Set 158, 76,131, 150.7 MB; Shoot 104, 93,914, 241.3 MB; p50 16.7 and p99 16.8 ms in all four scenes. Inside the Medium budget. Transfer: 337,710 bytes for the five files.
- **With the title plate (2026-12-01, the name Sankofa).** Walk 178 calls, 85,043 triangles, 150.5 MB; Set 158, 76,131, 151.5 MB; Shoot 104, 93,914, 242.0 MB; Gallery (now from 7.2 m) 45, 24,723, 203.2 MB. Same draw calls everywhere; +2 triangles and +0.75 MB (one more row in the plaques' texture). Inside the Medium budget.
- **Not measured:** Low, High and Cinema; Daylight (the counters do not depend on the mood); an uncapped pass, so frame time says only that nothing took longer than a frame; any other machine; a production build.

## Phase 6 results (measured 2026-11-29)

Evidence: `perf/phase6-2026-11-29-apple-m3/`.

- **Per frame: nothing added.** The analyser, ID pass and Journal run only when the player captures for review or saves. Alternating the previous commit and Phase 6 in one session (`ab/`), draw calls, triangles and GPU memory were **identical** in Walk, Set and Shoot in both moods (Walk 155 / 53,945 / 136.08 MB; Set 152 / 52,135 / 137.08 MB; Shoot 102 / 59,442 / 235.22 MB at Medium).
- **Frame times: not measured meaningfully.** The machine's load ran from 3.5 to 70 during the runs and the pairs flipped direction. In the one quiet pair (Noir) Walk and Set were 60 fps on both sides (p99 17.6 ms before, 18.4–18.5 ms after). This is a placeholder until a quiet re-run (RULES 33).
- **Per capture:** click to review 0.3–0.6 s on the M3 (fresh frame, crop, 512 px copy, ID pass, analysis). GPU memory after three reviews is unchanged (190.8 MB, 44 textures, 18 renderbuffers): the ID pass frees its target and materials.
- **Idle:** 0 frames per second, including after each tier switch with the canvas idle (`tier-switch-idle.json`), and after a review.
- **A pre-existing bug fixed:** some prop changes never redrew the idle canvas (ADR-009 "Correction (Phase 6)"). The fix asks for no extra frames when nothing changes.

## Phase 7 results (measured 2026-11-29)

Evidence: `perf/phase7-2026-11-29-apple-m3/`.

- **Counters (exact), previous commit → Phase 7, at Medium, both moods:**
  - Walk: 155 → 157 draw calls, 53,945 → 56,173 triangles.
  - Set: 152 → 153 draw calls, 52,135 → 54,361 triangles.
  - Shoot: unchanged at 102 and 59,442 (the photographer is hidden in Camera view).
  - GPU memory: +0.02 MB.
  - All within Medium's placeholder budget (≤ 200 draw calls, ≤ 400k triangles, ≤ 300 MB). Low and High were not measured; the photographer adds the same 1–2 draw calls at every tier.
- **The photographer's CPU per frame** (posing and stepping, Chrome, Medium, five recorded jobs): p50 0.2 ms, p95 0.5–0.6 ms, p99 1.0–1.5 ms.
  - A few single frames per job take 2–7 ms, when a path is planned. One frame of 15.8 ms after a job had ended: cause not found.
  - **The ≤ 1 ms budget (PRD-004 R7) holds for typical frames but not for every frame.** At rest the photographer costs nothing per frame.
- **Planning:** about 2 ms to build the floor's distance field (Node, Apple M3), once per setup change, 250 ms after the change settles, outside the frame loop. About 0.8 ms to plan a path.
- **Idle:** 0 frames per second on both sides; the photographer asked for 0 frames in every idle window.
  - The tier-switch check drew 5–14 stray frames after a Medium or High switch in Camera view (Phase 6: 0 at lower load). They are not the photographer's, and I didn't run the previous commit under the same load.
- **Frame times: not measured meaningfully.** Load averages ran from 33 to 132 during the runs (other work on the machine). This is a placeholder (RULES 33).

### Proposed, 2026-12-01: the photographer v2 budget (unmeasured)

ADR-005 "Photographer v2" proposes, in place of PRD-004 R7: ≤ 35,000 triangles, ≤ 90 bones, ≤ 5 draw calls (twice that in the shadow pass), ≤ 30 MB GPU memory, ≤ 1 ms CPU per frame at p95 on Medium. And, while only his idle plays, at most about 12 frames a second, only on screen and within about 12 m. *When proposed, none of it was measured.* **Measured in the spike on 2026-12-01** (M3, Medium, Noir; ADR-005 "Photographer v2 spike: results"; `perf/photographer-v2-spike-2026-12-01-apple-m3/`): 18,004 triangles, 53 bones, **8 draw calls (over the 5 proposed)**, +27.5 MB GPU memory over v1, 0.2 ms CPU at p95, 1.98 MB download; Walk 178 → 185 calls and 85,043 → 100,821 triangles, Set 158 → 165 and 76,131 → 91,909, Shoot unchanged; at rest he asks for 0 frames; a 12 Hz idle would cost 0.1 ms a frame. The off-screen and distance rules for the idle are not built or measured. **The owner's decision was no-go (2026-12-01): this budget does not replace PRD-004 R7, and these figures are a record of the spike only.** *(2026-12-02: v2 adopted and R13 replaces R7 for it; results below.)*

### Photographer v2 adopted: results (2026-12-02)

M3, Chrome headless on Metal, Medium, Noir, two runs each alternated; `perf/photographer-v2-2026-12-02-apple-m3/`; details in ADR-005 "Photographer v2 adopted".

| Scene | v1: calls · triangles · GPU memory | v2 |
| --- | --- | --- |
| Walk | 178 · 85,043 · 150.5 MB | 178 · 104,833 · 176.7 MB |
| Set | 158 · 76,131 · 151.5 MB | 158 · 92,097 · 177.7 MB |
| Shoot | 104 · 93,914 · 242.0 MB | 104 · 93,914 · 268.3 MB |
| Gallery | 45 · 24,723 · 203.2 MB | 45 · 24,723 · 229.5 MB |
| Idle (after Gallery, he is in view) | 0 frames/s | 12 to 12.2 frames/s |

- **Inside Medium** (≤ 200 calls, ≤ 400k triangles, ≤ 300 MB) in every scene. Frame times p50 16.7 ms and p99 16.8 ms everywhere for both (the display's rate: they do not separate the two). Posing him: 0.1 ms p50, 0.2 ms p95, 0.3 to 0.4 ms p99.
- **R13:** 22,016 triangles, 53 bones, 1 draw call, +26.3 MB (≤ 30), 1.46 MB download.
- **Idle:** his ticks are 12 a second in view and near; 0 looking away, from 18 m, with "Reduce motion" and during a job.
- **Studio view's stray frames, fixed:** the screens' preview (`PreviewRender.tsx`) armed a trailing picture on every main frame, and that picture's own frame armed the next. Its own frames no longer do. v1 at rest: 0 frames a second (was 13.2 to 14). The preview is still current after a light move.
- **Not measured:** Low, High, Cinema; Daylight (the counters do not depend on the mood); an uncapped pass; power or heat at 12 Hz; a production build's numbers. Headroom in the widest view today: 178 of 200 draw calls, of which the v1 photographer is 2.

## What costs what in this scene

Written before anything was measured. The "Cost" column is how each feature costs in principle; the measured sizes on one machine are in "Where the time goes" above.

| Feature | Cost | Mitigation |
| --- | --- | --- |
| Many small meshes and materials | Draw calls (CPU) | Merge static meshes by material; instance repeats; bake the room |
| Many dynamic lights | Per-pixel shading | Bake the room; keep 3–4 live lights; drop point lights |
| `RectAreaLight` | Per-pixel LTC lookups per light | Cap the count; disable off-screen or off lights |
| Transmission glass | Extra scene pass | Only in Camera view; fall back to a cheaper glass in Walk view |
| Mirror turntable | Extra scene pass | Camera view and High tier only; reduce resolution |
| Depth of field, bloom | Full-screen passes | Camera view only; half-resolution bloom |
| Reflection map rebuild | One cube render on every light move | Debounce; lower resolution while dragging; rebuild on release |
| Shadows (VSM) | Shadow pass and blur | Key light only; smaller map in lower tiers; static shadows baked |
| Character (later) | Skinning, CPU animation | One character, shared skeleton, simple clips |
| Ghana flag, US flag | Four small meshes each, one face texture and one small weave texture each | Budget: ≤ 4 draw calls, ≤ 2k triangles, no per-frame work. **Measured (below): met per pass** |

## Requirements

- R1. **Stats overlay** (dev only): fps, frame time, draw calls, triangles, textures, geometries, JS heap. Toggle with a key. **Built (Phase 0):** the backtick key (`` ` ``) toggles it; it is absent from production builds.
- R2. **Perf harness:** a scripted camera path and a fixed scene state, run on real hardware, outputting JSON. Software GL runs do not count. **Built (Phase 0):** `npm run perf`; it refuses software GL.
- R3b. **Each mood holds the Medium budget with one mood loaded.** **Built (Phase 4):** draw calls, triangles and memory measured and inside the budget in Noir and Daylight; Studio view held 60 fps in the quietest runs; Camera view does not. **Updated 2026-11-29:** on a quiet machine Camera view holds 60 fps for the watch and the ring in both moods, and for the bottle in about three runs in five ("Performance and framing pass").
- R3a. **Each product preset holds the Medium budget.** **Built (Phase 2):** draw calls, triangles and memory measured and inside the budget for Bottle, Watch and Jewellery; frame rate not verified (busy machine). **Updated 2026-11-29:** verified on a quiet machine for the watch and ring in all scenes; the bottle holds in Studio view and, at its top resolution, only some of the time in Camera view ("Performance and framing pass").
- R3. **Quality tiers** (Low / Medium / High / Cinema) with the table above as acceptance. **Built (Phase 1, ADR-009).** Medium meets its draw-call, triangle and memory budget in all three scenes; its frame rate is not yet verified on a quiet machine.
- R4. **Adaptive quality:** monitor frame time; step resolution first, then effects, then tier. Hysteresis so it does not oscillate. Show the current tier; the user can pin one. **Built (Phase 1, ADR-009):** Auto uses GPU timer queries where available; the current tier and resolution show under the Quality buttons.
- R5. **Mode-aware cost (and product-aware):** Walk mode never pays for DOF, mirror or transmission. **Built (Phase 1):** Studio view never pays for transmission, mirror, depth of field or bloom, at any tier.
- R6. **Idle is cheap:** when nothing moves and the user is not interacting, render on demand (`frameloop="demand"` or lower rate), especially on laptops on battery. **Built (Phase 1):** `frameloop="demand"`; 0 frames per second at idle (measured).
- R7. **Budgets enforced in CI** where possible: asset size, triangle and draw-call ceilings per prop, checked by script.
- R8. **Progressive loading:** room shell first, props streamed in by priority, textures at low resolution first.

## Measurement plan (Phase 0)

1. Add the overlay and a `window.__perf` hook. **Done.**
2. Define three scenes: Walk (wide view), Set (close view), Shoot (Camera view with all effects). **Done** (`src/studio/perf/scenes.ts`).
3. Run on: a recent MacBook, a mid Windows laptop with integrated GPU, a desktop with a discrete GPU. Record frame time percentiles (p50, p95, p99), not just averages. **MacBook done; the other two are not measured.**
4. Record the numbers back into this file. **Done for the MacBook** ("Baseline" above).

### How to run it

`npm run perf` on the machine to be measured (it needs Chrome; it starts a dev server if none is running). Phase 1 options: `--tier low|medium|high|cinema|auto`, `--drag` (light drag in the vsync pass), `--idle` (renders per second at idle), `--auto 60000` (Auto's decision log over a run), `--headless` (GPU headless, when the machine is in use), `--label`. Every run records GPU memory from the allocation ledger. Leave the Chrome window it opens visible and do nothing else on the machine. It writes a JSON file to `perf-results/` with p50/p95/p99 frame time, draw calls, triangles, textures, geometries and the GPU renderer string, for the three scenes and for each ablation. Runs worth keeping are copied to `docs/studio/perf/`.

- The camera path and scene state are fixed in code, so two runs render the same frames.
- Ablations remove one cost at a time: transmission, mirror turntable, depth of field, bloom, point lights, shadows, reflection rebuild.
- The file flags itself `unstable` when a scene's two baselines disagree by more than 10%, and `softwareGL` (and refuses to measure) on SwiftShader or llvmpipe.
- Start from a rested machine. Laptops slow down under sustained load (see "Baseline").

## Success measures

- Medium tier holds the target in all three scenes with the full P0 and P1 prop set.
- p99 frame time is no worse than 2× p50 (no stutter).
- Auto-tier settles within 3 seconds of load and does not flip-flop.
- Total transfer for first interactive stays under budget.

## Risks

- **Real-device access.** Without a weak integrated-GPU laptop to test on, the Low tier stays a guess.
- **Product variety.** User-imported models can blow the budget. Import validation (ADR-003, ADR-006) enforces caps, and the stats overlay shows when a product is the cause.
- **Baking reduces flexibility.** See ADR-002.
- **WebGPU would help, but isn't free.** See ADR-001.

## Video results (2026-12-02; ADR-014, PRD-007)

A recording is an on-demand job, like the Cinema tier: it has no frame-rate target, and the live studio's budgets do not change (nothing of video is drawn or loaded until Record is pressed; the dialog is 3.3 KB and the encoder 64 KB gzipped, each fetched only when needed). Measured on the Apple M3 (Chrome 158, headless on Metal), details in ADR-014 "Stage 1 as built":

- **Time:** 180 frames at 1080p in 3–5 s; a 12 s 1080p turn (360 frames) in 9.2 s; 180 frames at 3840 × 2160 in 16.0 s (89 ms a frame) with the live tier on Medium.
- **GPU memory at its peak:** 1,538 MB for 3840 × 2160 (Medium live, 188 MB at rest); 801 MB for 2160 × 2700 (High live, 256 MB at rest). Before any recording, Camera view at Cinema with a 3840 × 2160 canvas measured 1,690 MB, of which 760 MB is four-sample anti-aliasing buffers at full size.
- **After a recording or a cancel, memory returns to where it was** (to 0.1 MB), and the canvas draws 0 frames a second at rest.
- **Found, not fixed (older than this work): changing the quality by hand leaks about 100 MB when the turntable's mirror is rebuilt.** In Camera view, Medium → Cinema → Medium left +100 MB of 1024 px buffers: drei's `MeshReflectorMaterial` never frees its four render targets, and three keeps a glass (transmission) buffer for the reflector's own camera (RULES 23a). Every change of the mirror's size or switching it on rebuilds it. A recording avoids it by keeping the live mirror. A fix would mean a reflector that frees what it makes (drei's has no way to), which is a change of its own.
- **Not measured:** any other machine; Low, High and Cinema as the live tier at 4K; 4K at 60 fps; power and heat.

## Video editor results (2026-12-02; ADR-015, PRD-008)

The editor is an on-demand tool beside the live studio: it uses no WebGL and loads only when it is opened, so the studio's draw calls, triangles and GPU memory are unchanged.
- **Production build:** the editor's own chunk is 17 KB gzipped. Mediabunny's lazy chunk grew from 64 KB to 140 KB gzipped (the editor reads and decodes as well as writes); it still loads only on Record or when the editor opens.
- **Measured on the Apple M3:**
  - a 7 s edit (two clips, a title, music) exported in 0.86 s, and an 11 s one in 1.28 s, both at 1080 × 1350, 30 fps, with AAC;
  - a seek in the preview: 15 ms at the median at 1080p, 46 ms at 4K;
  - decoding a 1080p clip: 659 fps.
- **Not measured:** long edits, 4K recordings in the editor, memory over a long session, other machines.

### Video editor performance pass (2026-12-03; ADR-015 "Performance pass")

- **The live studio no longer draws behind the open editor.** With the turntable spinning it drew 47 frames a second at Camera view's full quality; now 0, and 60 again after the editor closes. That one change took the editor's preview from 17 to 60 fps.
- **In the editor** (Apple M3, 1440 × 900 at 2×):
  - timeline pictures for four clips in 0.1 s (was 1.2 s and 2,482 decoded frames);
  - 4K 60 fps clips play at 60 fps (was 29);
  - a playhead drag over 4K clips settles in 0.2 s (was 21.6 s, with the page frozen for up to 2.3 s);
  - typing a title decodes nothing (was 424 frames).
- **Not measured:** other machines; more than four clips; long clips.

### Editor stage D, and camera moves (2026-12-03; ADR-015 "Stage D", ADR-014 "Stages 2 and 3 as built")

4K 60 fps clips in the viewer (846 × 476): forwards, reversed, ramped, across a freeze frame and with a video layer all play at p50 16.7 ms, p99 16.8 ms, at most one frame over 34 ms in 241 (two runs of each, twice). A 4 s 4K export takes 4.8 s forwards and 5.0 s reversed. A 13 s GIF at 640 × 360 and 12 fps is made in 4.9 s. The editor's chunk is 202 KB gzipped (178 KB before). In the studio, two camera-move recordings in a row at 1080 × 1350: GPU memory 179 MB before, 355 MB at the peak, 179 MB after each.

### Editor toasts (2026-12-03; ADR-017)

The editor's chunk is 178 KB gzipped (142 KB before): Sileo's springs are Motion (`motion` 12.43.0); Sonner is gone. The studio does not load it. 4K 60 fps clips playing, three runs each way, alternated: no toast, p50 16.7 ms, p99 16.8 ms, no frame over 34 ms; toasts arriving, opening and changing over the picture, p50 16.7 ms, p99 33.3 ms, 0 to 2 frames over 34 ms in about 238 (worst 50 ms). Measured in development, on an Apple M3, Chrome on Metal.

### Editor presets (2026-12-03; ADR-015 "More presets")

4K 60 fps clips playing in the viewer (846 × 476) with every new effect on, and through the new transitions: p50 16.7 ms, no frame over 34 ms on the second run (first use of the blur dissolve: one frame of 117 ms). A 3 s edit with every effect exports at 3840 × 2160 in 4.0 s. Effects that draw aside use up to five scratch canvases the size of the frame (about 33 MB each at 4K), released after an export and when the editor closes. The editor's chunk is 142 KB gzipped (134 KB before).

### Editor previews (2026-12-03; ADR-015 "Previews…")

4K 60 fps: a transition preview looping had a 617 to 700 ms hold at every loop seam; with the next round's decoders opened early, the worst gap is 17.6 ms (two runs). Playing through a 4K transition: p50 16.7 ms; worst 17.7 and 33.4 ms after the first run (99.9 ms, the song's first decode). Looks preview without decoding. The editor's chunk is 134 KB gzipped (131 KB before).

### shadcn/ui in the editor (2026-12-03; ADR-015 "The shake, shadcn/ui in the editor, and alignment")

The editor's chunk is 131 KB gzipped (77 KB before): Radix menus, select, dialog, popover and scroll area, and Sonner. Still loaded only on its page. Playing with the pointer on Play: median gap 16.7 ms, three runs; one gap over 50 ms in the first.

### A modern editor (2026-12-03; ADR-015 "A modern editor")

The editor's chunk is 77 KB gzipped (71 KB before), still loaded only on its page. The player and the drawing did not change, so 4K playback was not measured again.

### Video editor as its own page (2026-12-03; ADR-015 "The editor as its own page")

- **The studio behind the page:** 0 WebGL draws while the editor is in front, with the turntable spinning (8,200 in 2 s before, 13,600 to 14,280 after coming back).
- **The editor's chunk:** 71 KB gzipped, up from 40 KB. Phosphor's icons carry six weights each (about 0.6 KB gzipped an icon; 45 in the chunk), and the new controls add the rest. It is still loaded only when the page opens.
- **4K 60 fps** with five keyed overlays: 60 fps, worst gap 33 ms, three runs.
- **Resizing the panels** reads the picture again only when resizing stops.

### Video editor, stage C (2026-12-03; ADR-015 "Stage C as built")

Still no WebGL and still loaded only when opened. The editor's chunk is 40 KB gzipped, up from 29 KB.

On the Apple M3, a shared machine, a 4K 60 fps clip with a logo and four stickers, all moving on keyframes, played at 60 fps. Alternated three times with the same clip without the overlays:
- the median gap was 16.7 ms in every run, and no gap was over 50 ms;
- the worst gap was 50.0 ms with the overlays and 33.5 ms without.

Two earlier runs, not alternated and while another dev server and browser were busy, had long gaps (up to 150 ms). The 4K export varied from 9.3 to 24.4 s on the shared machine and was not alternated, so it is not compared with stage B.

Not measured: other machines and browsers, and many logos at once.

### Video editor, stage B (2026-12-03; ADR-015 "Stage B as built")

Still no WebGL and still loaded only when opened (the editor's chunk is 29 KB gzipped). On the Apple M3 the preview holds 60 fps with every effect on 4K 60 fps clips through a transition; an 8.5 s 1080p edit with a transition, effects, a title and music exports in 1.4 s, and 8 s of 4K 60 fps in 15.9 s. One 1.8 s stall was seen once and not reproduced. Not measured: other machines and browsers.
