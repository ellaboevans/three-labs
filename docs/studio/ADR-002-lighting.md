# ADR-002 — Lighting: a baked room, a few live lights on the set

Status: **Accepted** (owner, 2026-11-28): **script bake** of the whole room shell, point lights removed. See "Spike result". Built in Phase 4 (2026-11-28, accepted); how it was built, and where it differs from the decision, is in "Phase 4 notes", which are Proposed until the owner accepts them.

## Context

A real studio has two kinds of light:

1. **The room**: windows, ceiling lights, and bounce off walls and floor. It is static.
2. **The set**: softboxes, strips and reflectors the photographer moves. It is dynamic and is what the player cares about.

Today both are done live: three area lights, one spotlight, five point lights, a hemisphere light, and a reflection map rebuilt from a stand-in scene. It looks decent but costs per-pixel work everywhere and cannot do real bounce light (a white cyc lighting the bottle from behind) or soft contact shadow from everything.

three.js offers: baked lightmaps (static, cheap, high quality), light probes (diffuse only; probe volumes can be baked offline and loaded), and live lights. Our searches found community lightmap and probe tooling but no settled Blender-to-three.js bake workflow.

## Decision

1. **Bake the room.** Light the room shell and static props in Blender (or a baking tool), export lightmaps and, where useful, irradiance probes. Apply them as `lightMap` and baked textures. The five point lights and hemisphere light are removed at runtime. *Changed 2026-11-28 (Phase 1b spike; reason: no Blender, see below): the bake is done from code with three's `ProgressiveLightMap`, run once per mood and saved as images. It covers the whole room shell (floor, cyc, walls), not only the cyc and floor. Probes are not part of it.*
2. **Keep at most 3–4 live lights on the set** (the softboxes), plus one shadow-casting light for the key. Area lights remain `RectAreaLight`.
3. **Reflections stay data-driven.** Keep the PMREM reflection map built from the real setup, but: lower resolution while dragging, full resolution on release, and add static room reflections from the baked room (windows visible on glass). *Built in Phase 1 (2026-11-28): 64 px while dragging or during a burst of changes, one full-size rebuild on release or after 250 ms of quiet (SPEC §7, ADR-009). Room reflections from a bake wait for the spike.*
4. **Separate static from dynamic.** Anything that can move (lights, stands, flags, products) carries no baked shadow or light. Anything that cannot move can. Props are tagged `static` or `dynamic` in the scene document (ADR-004).
5. **Fake bounce for the set.** A cheap "bounce card" approximation: a low-intensity coloured fill from the cyc direction, scaled by backdrop colour and live power. Revisit with probes if it looks wrong.
6. **Optional Cinema render** (Phase 8): progressive path tracing for stills, using a library such as `three-gpu-pathtracer`. Not yet evaluated. *Built in Phase 8b (2026-11-29) as "Render": see ADR-011 (Proposed). It traces the set only. The baked room is not in it, because the path tracer reads no lightmaps; so it gives real soft shadows, refraction and depth of field on the set, and it still does not give the cyc-to-subject bounce of a whole traced room beyond what the traced cyc itself returns.*

## Procedural-only consequence (decided: no Blender for now)

The owner is keeping everything procedural, so the room cannot be baked in Blender. Options for baking a **code-built** room:

1. **Script or in-browser bake.** Use three.js lightmap tooling (for example a progressive lightmap pass over the room), render once per mood, and save the textures with the project. Needs a spike to confirm quality, UV needs and time.
2. **No lightmaps.** Cut the live work lights, keep a hemisphere light, and add **baked ambient occlusion only** to ground contact areas. Cheaper, less realistic.
3. **Hybrid.** Bake only the cyc and floor (where bounce matters most) and leave walls simple.

Recommendation: spike option 1 on the cyc and floor first (option 3), measure the benefit, then decide. The room's look must not depend on a decision that has not been tested.

## Spike result (Phase 1b, 2026-11-28)

**Recommendation: script bake** (option 1), extended from the cyc and floor to the **whole room shell**, with the five point lights removed. **Not** hybrid as scoped (option 3), and **not** "no lightmaps" (option 2). Accepted by the owner 2026-11-28.

### What was built (throwaway branch `spike/bake-1b`, not merged)

- Floor, cyc sweep and both cyc end caps share one lightmap atlas. Charts are laid out by real size in a 25.8 m square: 2.5 cm per texel at 1024², 1.26 cm at 2048².
- The bake runs **in the browser from code**, using three r187's `ProgressiveLightMap` in a separate offscreen `WebGLRenderer`. The result is read back, saved as PNG and loaded as `lightMap` and `aoMap` on `uv1`. It is seeded (`mulberry32`), so it is deterministic.
  - **Lightmap:** the five room work lights, each jittered inside a 0.25 m ball per sample, so their shadows are soft. Shadow casters are the static batches (room, dressing, ceiling) and the cyc. Props, stands, cards and the subject are excluded because they move or toggle (rule 25).
  - **AO:** a cosine-weighted sky dome (one directional light per sample), baked once with shadows and once without using the same directions. AO is the ratio of the two.
- `?bake=live|lightmap|ao` switches the variant.
  - **Live:** today's room lighting.
  - **Lightmap:** point lights removed; lightmap plus AO on the cyc and floor.
  - **AO:** point lights removed; AO only on the cyc and floor (option 2).
  - In both baked variants the hemisphere light and environment stay live.

### Numbers

Apple M3 (integrated GPU), Chrome, `ANGLE Metal Renderer: Apple M3`, development build, **Medium** tier at 1.5× (1920 × 1200), Phase 0 harness (`npm run perf --pass both --no-ablations --tier medium`), six runs in the order live, lightmap, ao, ao, lightmap, live. Raw JSON, bake metadata and screenshots are in `perf/bake-spike-2026-11-28-apple-m3/`.

**Bake** (same machine, 1024 light samples; AO 1024 samples × 2 passes):

| Size | Lightmap bake | AO bake | PNG size (light + AO) |
| --- | --- | --- | --- |
| 1024² | 2.9 s | 2.7 s | 742 KB + 330 KB |
| 2048² | 7.7 s | 7.1 s | 2.1 MB + 0.98 MB |

**Counters and memory** (exact; same in every run):

| Variant | Draw calls Walk / Set / Shoot | Triangles | GPU memory (allocation ledger) Walk / Set / Shoot |
| --- | --- | --- | --- |
| Live | 182 / 142 / 100 | unchanged | 140.2 / 140.2 / 251.5 MB |
| Lightmap + AO (2048²) | 182 / 143 / 100 | unchanged | 182.8 / 182.8 / 294.2 MB (+42.7) |
| AO only (2048²) | 182 / 143 / 100 | unchanged | 161.5 / 161.5 / 272.8 MB (+21.3) |

Each 2048² map costs 21.3 MB with mipmaps (5.3 MB at 1024²). Lightmap + AO at 2048² puts Shoot at 294 of Medium's 300 MB budget.

**Frame time, uncapped pass, p50 / p95 / p99 ms:**

| Run | Walk | Set | Shoot |
| --- | --- | --- | --- |
| r1 live | 17.4 / 43.6 / 58.3 | 16.0 / 35.8 / 55.0 | 32.6 / 64.3 / 95.2 |
| r2 lightmap | 10.2 / 29.2 / 32.5 | 10.9 / 29.6 / 31.8 | 25.9 / 37.5 / 61.0 |
| r3 ao | 10.7 / 32.3 / 44.4 | 21.4 / 41.8 / 56.6 | 27.1 / 56.6 / 78.6 |
| r4 ao | 11.9 / 33.5 / 42.6 | 19.9 / 42.4 / 53.0 | 45.8 / 76.7 / 115.0 |
| r5 lightmap | 18.6 / 42.7 / 55.3 | 20.7 / 39.7 / 49.9 | 42.2 / 67.4 / 92.4 |
| r6 live | 23.1 / 43.3 / 53.9 | 22.8 / 47.9 / 54.8 | 46.5 / 73.7 / 121.5 |

**These frame times are not a clean measurement.** The machine was in heavy use throughout: 1-minute load average 5 to 66, and the GPU was shared. The same variant moved by up to 70% between its two runs, and everything drifted slower across the session. Read them only as adjacent pairs:
- **Live vs lightmap:** removing the point lights was faster in **all six** adjacent scene pairs, by GPU timer queries and by frame interval. GPU p50 went r1→r2: Walk 29.6 → 17.2, Set 28.0 → 18.6, Shoot 112.6 → 85.5 ms; and r6 vs r5: 36.0 vs 30.8, 40.5 vs 33.7, 153.8 vs 128.1 ms.
- **Lightmap vs AO only:** not separable, as expected, since the only shader difference is one texture fetch.
- Phase 0's ablation put the point lights at 4–18% of the frame on High. The size of the saving at Medium is **unmeasured**; it needs a quiet-machine run.
- The vsync pass is quantised to 60 Hz and equally disturbed. It is in the JSON but not used here.

**Look** (screenshots of the Walk, Set and Shoot start poses at Medium; mean linear luminance of the frame; diff images in the same folder):

| | Live | Lightmap + AO | AO only |
| --- | --- | --- | --- |
| Walk, whole frame | 0.086 | 0.042 | 0.038 |
| Walk, lower third (mostly floor) | 0.034 | 0.028 | 0.020 |
| Set, whole frame | 0.057 | 0.043 | 0.041 |
| Shoot, whole frame | 0.049 | 0.048 | 0.048 |

- **Cyc and floor.** The lightmap reproduces the live floor closely: the work-light pools are in the same places, and the bake adds soft shadows under the road cases, lounge, tether desk and stands. The cyc barely changes in any variant, because the softboxes light it and the room's work lights hardly reach it. AO only loses the light pools; the floor away from the set is about 40% darker than live.
- **Everything else.** The walls, roll-up door, V-flats, tether area and **both flags** are noticeably darker in both baked variants. That accounts for most of the drop in Walk's frame brightness. These surfaces were lit by the point lights, and cyc-and-floor-only baking leaves them with only the hemisphere and environment.
- **Camera view (Shoot).** Unchanged: under 1% of pixels differ by more than 1% luminance.
- Console: 0 errors in every variant. One warning, `THREE.Clock … deprecated`, which is already present on the live page and in Phase 1's records.

### What limits quality

- **No bounce.** `ProgressiveLightMap` accumulates direct light and soft shadow only; it does not gather light from other surfaces. The bake gives soft shadows and AO, **not** the cyc-to-subject bounce that motivated this ADR. Bounce still needs the fake bounce card (decision 5), probes, or a path-traced bake later (Phase 8).
- **UVs.** Its built-in packer gives every mesh an equal square whatever its size, which is unusable for a 24 × 16 m floor next to a 2 × 2 m end cap. The spike lays out its own charts by real size (in metres), and each new surface needs a chart. Plane-like room surfaces are easy; curved or detailed props are not.
- **Shadow maps, not rays.** Bias lets light leak under objects resting on the floor: the floor under the road cases reads lit, hidden here only by the cases. Contact detail finer than about 3 cm is lost in the AO. Each light needs bias tuning.
- **Resolution and memory.** 2048² is sharp (1.26 cm per texel) but costs 21 MB per map. Medium needs 1024², or one combined map (AO multiplied into the lightmap), to keep Shoot clear of its budget.
- **Encoding.** Light is stored as 8-bit sRGB over a scale (`lightMapIntensity = π × max × exposure`, so it follows exposure as required above). There is no visible banding at this range; HDR or KTX2 is not evaluated.
- **Exactness.** `aoMap` darkens everything indirect in three.js, including the lightmap, so contact areas get slightly more darkening than physically correct.

### Why script bake, not hybrid or no lightmaps

1. **The point lights are what costs, and they light the walls.** Every frame-time gain comes from removing them, and both baked variants remove them the same way. Baking only the cyc and floor (hybrid) leaves the walls, door, V-flats and flags without their light. Walk loses about half its brightness. Hybrid fails its own premise of "leave walls simple".
2. **The bake reproduces the live look on the surfaces it covers, and the tooling is cheap.** It takes seconds per map, runs from code with no new dependency, is deterministic, and the result is an image saved with the project. Extending the charts to four walls is simple, since they are planes.
3. **"No lightmaps" (AO only) gives the same speed at half the memory, but a flatter, darker room.** Getting the brightness back means raising the hemisphere light, which is flat and unshadowed. It is the fallback if a quiet-machine run shows the lightmap's memory is not worth it.

### Conditions and follow-ups (not done in this spike)

- **Re-run the A/B on a quiet machine** before claiming a percentage saving.
- In Phase 4, **light the flags explicitly** (picture lights, or include them in the bake), then verify both flags in both moods (rule 35). This spike shows they dim when the point lights go.
- Size the atlas for Medium: 1024², or one combined light-and-AO map. Re-check Shoot's memory against 300 MB.
- Decide in Phase 4 whether the bake runs at build time (saved PNGs, as in the spike) or on first entry in the user's browser. The bake takes seconds, so both are possible; saved images are the deterministic choice.

## Phase 4 notes (2026-11-28): the room as built

Built as the spike recommended: three's `ProgressiveLightMap`, run from code, saved as one image per mood. Code: `src/studio/bake/` (layout, baker), `src/studio/mood.ts` (the two moods), `src/studio/roomLight.tsx` (loading and applying), `scripts/bake-room.mjs` (`npm run bake`).

### What is baked

- **One lightmap per mood, 2048 × 2048**, shared layout. It covers the floor, the four walls, the cyc (sweep and both end caps) and **both flags' cloth**. Charts are laid out by real size in a 41.2 m square with 0.4 m gutters: **2.0 cm per texel** (the flags at 1.5 times that density, 1.3 cm). 67.5% of the texture is used.
- **Four components, baked once for the room's shape**, each as plain white light with soft shadows (1,024 jittered samples):

| Component | What it is |
| --- | --- |
| work | The five room work lights, exactly as they were when they were live point lights, each jittered in a 0.25 m ball |
| windows | Skylight from the five windows: a source jittered over each pane, shining into the room, brightest straight ahead |
| dome | Even fill from above (one direction per sample), shadowed by the props, the cyc and the floor but not by the walls. It stands in for light bouncing round the room |
| picture | The picture light over each flag: a source jittered along its bar, thrown down the cloth |

- **A mood is a mix of the four** (weights and colours in `mood.ts`), so a mood's balance can be changed without baking again:

| | work | windows | dome | picture | Windows | Fill for unbaked things |
| --- | --- | --- | --- | --- | --- | --- |
| **Noir** | 1.0, warm | 0 | 2.0, cool grey | 1.0 | night blue, dim | 0.5 |
| **Daylight** | 0.35, near white | 1.4, cool white | 4.0, near white | 0.6 | glowing sky | 1.0, strongest from the window side |

- **Shadow casters:** everything that never moves (the room and set-dressing batches, the cyc): 56 meshes. Nothing that moves or can be switched off is in the bake (rule 25): no product, turntable, props, cards, stands or softboxes. The flags' rod, cords and lamp cast nothing, so nothing shadows a flag.
- **Deterministic** (seeded): baking again gives a byte-identical file (checked for Noir).
- **Bake time** for both moods together: 14 s on a quiet machine, 33 s on a busy one (Apple M3).

### At runtime

- **No room lights at all.** The five point lights, the hemisphere light and the ambient light are gone. Live lights are the three softboxes and the key's shadow spotlight, as decision 2 says.
- **Baked surfaces take all their room light from the lightmap** (through a second UV set, scaled by exposure) and none from the fill light: their materials carry the studio's reflection map at zero intensity, which makes three.js ignore the scene's environment for them.
- **Everything not baked** (products, props, stands, set dressing, the camera) is lit by the softboxes and by an image-based fill of three soft panels (overhead, window side, far side), set by the mood. This fill is even across the room: it does not know where the work lights or windows are.
- **Reflections** (decision 3): the reflection map's stand-in scene takes its windows and wall brightness from the mood, so glass and chrome show bright windows in Daylight and night in Noir. This is not taken from the bake itself.
- **Only the chosen mood's lightmap is ever requested** (checked in the browser's network events; PRD-001 R12).

### The spike's follow-ups, answered

| Follow-up | Outcome |
| --- | --- |
| Light the flags explicitly | **In the bake**: both cloths are baked surfaces, lit by the room and by their picture lights. Checked in both moods under all six presets (below) |
| Size the atlas for Medium | **One combined map at 2048², no mipmaps: 16.0 MB.** No separate AO map: occlusion is in the dome component. Camera view at Medium is 267.5 MB of the 300 MB budget |
| Build time or first entry? | **Build time**: saved images, made by `npm run bake` |
| Re-run the A/B on a quiet machine | Done in one session at load 5–30 (previous commit, new, previous, new): **no consistent difference** in frame time or GPU time. See "Cost" |

### Encoding

- 8-bit, sRGB-encoded, one scale per mood (`lightMapIntensity = π × max × exposure`).
- **Highlights are compressed.** One work light is 1 m from the front wall and lights that patch many times more brightly than the floor (about 26 units against under 1); scaled to hold that, 8 bits left too few levels for the floor and cyc. Light above 3 units is compressed smoothly toward 6 (3.7% of texels in Noir, 16% in Daylight, all within about 2.5 m of a work light or a window; they end near white after tone mapping either way).
- **Dithered** by up to half a level (seeded), so the remaining steps never line up into bands on the cyc.
- **File format: lossless WebP, 2.5 MB per mood** (PNG: 4.1 MB). Lossy WebP at quality 0.99 is 150 KB and differs by at most 3 levels on screen, but at ten times the contrast it shows blocky colour patches on a white cyc, so it was not used (`shots/lossless-vs-lossy-10x-contrast.jpg`).
- **Not GPU-compressed.** KTX2 needs an encoder the project does not have; the lightmap is uncompressed RGBA8 in memory. Not evaluated further.

### Look (Medium tier, same camera poses, mean luminance against the previous commit)

| | Noir | Daylight |
| --- | --- | --- |
| Wide view, whole frame | 96% | 213% |
| Brick walls | 104–107% | 156–191% |
| Concrete floor | 87% | 444% |
| Camera view, hero shot, whole frame | 95% | 112% |
| Bottle label (lit by the key) | 96% | 99% |
| Backdrop behind the product | 97% | 293% (still dark: 0.011 → 0.032) |
| A V-flat by the back wall (not baked) | **54%** | 203% |

- **Noir is close to the look before Phase 4**, with soft baked shadows added under the road cases, lounge, desk and stands, and night outside the windows instead of daylight.
- **Daylight** is a bright room: glowing windows, window light across the floor, light walls. On the set the softboxes still dominate, so every preset keeps its character.

### What limits quality (beyond the spike's list, which still holds)

- **Things that are not baked lost their local light.** Props near a work light (the V-flats, road cases, lounge) used to be lit by it; now they get the same even fill as everything else. In Noir the V-flats are at 54% of their former brightness.
- **Brick loses its relief under room light.** A lightmap has no direction, so the bump on the walls now shows only under the softboxes.
- **The bake goes stale.** Changing anything static (the room's shape, a prop under `StaticBatch`, a flag, the cyc) needs `npm run bake` again, or shadows and light no longer match. Nothing checks this automatically (rule 25a).
- **No bounce**, as the spike said: the dome is a stand-in. The cyc still does not light the product from behind (decision 5, the fake bounce card, is **not built**).
- For the first frame or two, before the reflection map exists, baked surfaces also take the fill light.

### Cost

Exact, both moods identical (Apple M3, Medium, Walk / Set / Shoot): **181 / 142 / 98 draw calls** (unchanged), 57k / 51k / 56k triangles (unchanged), **156.2 / 156.2 / 267.5 MB** of GPU memory (+16.0 MB, the lightmap). Idle: 0 frames per second.

Frame time: **no measurable change.** In the same-session A/B, uncapped p50 was 11.6 / 15.2 / 42.1 and 14.8 / 15.5 / 33.2 ms before, 12.2 / 12.8 / 29.0 and 12.5 / 14.7 / 34.4 ms after; GPU timer queries agree. This ADR's expected "big drop in per-pixel cost" from removing the room lights is **not seen** at Medium on this machine. Full numbers in PRD-002 "Phase 4 results".

### Where the build differs from the decisions above

- Decision 1's irradiance probes: not used.
- Decision 3's "static room reflections from the baked room": the reflection scene is mood-aware, but is not made from the bake.
- Decision 4's `static` / `dynamic` tags in the scene document: not built. Static is what sits under `StaticBatch`, plus the cyc.
- Decision 5 (fake bounce for the set): not built.
- Open question on blinds: not built; two moods only.

Evidence: `docs/studio/perf/phase4-2026-11-28-apple-m3/` (bake report, harness runs, flag measurements, screenshots).

## Moods (decided): Noir and Daylight

Users choose a dark or bright studio (PRD-001). That multiplies the baking work, so:

- Bake **two variants** of the room: *Noir* and *Daylight*. Each has its own lightmap set and window and work-light state.
- **Pick once on entry (decided).** The user chooses at the door; only that variant is downloaded and loaded. No live switching, so no second set in memory and no mid-session stall.
- Geometry, UVs and props are shared; only lightmap textures, window material and a few light parameters differ.
- Changing mood later means going back through the entry choice and reloading the room. The scene document (ADR-004) preserves the setup across that reload.
- Dynamic set lights are the same in both moods; their balance against room light is tested in each.

## Consequences

- Big drop in per-pixel cost and a more convincing room.
- The room's look is fixed once baked; changing wall colour or window state needs a re-bake or a small set of pre-baked variants (for example blinds open or closed, lights on or off).
- Adds a tool step to the workflow (bake and export). Needs a documented, scripted pipeline (ADR-003).
- Baked light does not react to the user's exposure slider unless we scale the lightmap intensity; we will do that.
- Flags only block the live lights, not baked light. That is correct, since baked light is the room, not the set.

## Alternatives considered

| Option | Why not (as the main plan) |
| --- | --- |
| Everything live | Cost grows with every light and prop; no real bounce |
| Everything baked | Kills the core interaction (moving lights) |
| Screen-space GI or reflections | Artefacts on glass and bottles, extra cost, hard to tune |
| Live path tracing | Not feasible at interactive rates in the browser |

## Open questions

- Beyond Noir and Daylight, do we also bake blinds-open and blinds-closed, or just two moods?
- Lightmap vs probe volume for dynamic props that walk through the room (the character)?
- ~~Which bake route survives the spike (script, in-browser, or none)?~~ *Answered 2026-11-28 by the Phase 1b spike: script bake from code with `ProgressiveLightMap`, covering the room shell (see "Spike result"). Accepted 2026-11-28.*
- ~~The Ghana flag (ADR-007) is a static prop: it can be baked into the room or lit live by its picture light only. Decide after the spike; either way its colours must be checked in both moods.~~ *Answered in Phase 4 (2026-11-28): baked, with its picture light; checked in both moods ("Phase 4 notes").*
