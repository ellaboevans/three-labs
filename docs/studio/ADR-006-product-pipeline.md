# ADR-006 — Product pipeline: a ladder of fidelity, client-side first

Status: **Proposed**. Presets and Import were built in Phase 2 (2026-11-28, accepted). Card and Revolve were built in Phase 3 (2026-11-28, accepted); see "Phase 3 notes". Relief is not built.

## Context

PRD-005 wants arbitrary products from a PNG. Research findings (mostly vendor blogs and aggregator reviews, so weak evidence; verify before committing):

- **Image-to-3D services and models exist** (Tripo, Meshy, Hunyuan3D, Rodin, TRELLIS and others). Rankings conflict between sources. Single-image output often has artefacts, such as a reconstructed ground plane, and quality is inconsistent on some shapes. One catalogue marks several model versions deprecated, so versions churn fast.
- **In-browser depth estimation works.** Depth Anything V2 small runs through Transformers.js or ONNX Runtime Web, with WebGPU when available and WASM as fallback. Existing projects turn the depth map into a displaced mesh and export GLB, and are explicit that the result is a front-facing relief, not a volume.
- **Background removal:** RMBG-1.4 is source-available for **non-commercial use only**; commercial use needs a deal with its publisher. Running it in the browser does not change that. We did not search for a commercially licensed alternative.

A product photo is one view. The honest approach is a ladder of methods with clear limits, not one magic button.

## Decision

1. **Adopt the fidelity ladder** from PRD-005: Card, Revolve, Relief, Import. (Generated is dropped; see point 7.) Each produces the same output type: a `Product` with geometry, materials, scale, pivot, collision proxy and category profile.
2. **Build in this order:** parametric presets and Import first, then Card, then **Revolve** (high value, fully client-side, extends our existing lathe bottle), then Relief.
3. **Client-side only.** Cut-out, silhouette analysis, Revolve, Card, and (later) Relief run in the browser. Images and models never leave the device and the app has no backend. Models run in a Web Worker with WebGPU when available and a WASM fallback; heavy models are downloaded on demand with a progress indicator and cached.
4. **Revolve algorithm (sketch):** take the alpha mask; find the vertical axis (centroid line, with a symmetry score); sample the half-silhouette as a radius-by-height profile; smooth and simplify to about 40–80 points; build a `LatheGeometry`; wrap the source image as the front texture, mirrored for the back unless the user supplies a second photo. Refuse (suggest Card) when the symmetry score is low.
5. **Materials are explicit.** A material class picker (Glass, Metal, Plastic, Matte, Paper, Fabric) maps to our shared material library (ADR-003). We never infer glass or metal from pixels.
6. **Background removal (decided):** use the PNG's alpha if present. Otherwise provide simple, licence-free tools: flood-fill removal of a flat background with an adjustable tolerance, plus a manual brush to erase and restore. A learned model is **not** in the first version. If added later, only after confirming a commercially acceptable licence; RMBG-1.4 is non-commercial only and is excluded.
7. **Generated 3D is out of scope (decided).** Image-to-3D services and models need a server GPU or a paid API, which sends the image off-device. That conflicts with the on-device decision. If the decision ever changes, it must go behind a provider interface, be consent-gated, and pass the same import validation, and vendor choice needs a bake-off on our own samples.
8. **Import validation** (ADR-003): size, triangles, texture dimensions, missing resources, scale sanity; auto-fixes offered (decimate, downscale, recentre). Imported glTF is treated as untrusted: no external URL loading, no scripts, strict size limits, parsed in a worker where possible.
9. **Storage:** IndexedDB for products and images, exportable as a zip; the scene document (ADR-004) references products by id.
10. **Test set:** about 20 product images (round, flat, awkward) with the expected best rung, used to tune thresholds and as regression tests. First batch (decided): **PNG captures rendered by the studio itself** (bottle, watch, ring, plus deliberately awkward shapes). They have exact alpha, so they test the geometry steps in isolation. Real photos come later for the cut-out tools.

## Phase 2 notes (2026-11-28): presets and Import as built

Built in `src/studio/products/` (SPEC §8). Decisions made while building, all **Proposed** until the owner accepts them, and where the build differs from the decision above.

### One scale for everything on the turntable (new decision)

The room is in metres, but the tabletop set never was life size: the bottle on the turntable is 1.83 m tall, the turntable 2.3 m across and the softboxes about 2 m, so that a walk-around room and a product both read on screen. Phase 2 needs products "at a correct real-world scale", and rebuilding the set at life size is room work, which Phase 2 excludes. So:

- Every product is specified in **real centimetres** (`heightCm`, a collision cylinder, the height and size of its detail).
- The set draws all of them at **one magnification, `SET_SCALE` = 16** (`catalog.ts`). The existing bottle is unchanged and is therefore 11.4 cm; the watch stands 6.5 cm on its strap with a 40 mm case; the ring is 2.55 cm tall with a 6.5 mm (one-carat) stone.
- Sizes are right **relative to each other**, and an import at real size sits correctly beside them. Relative to the room the whole set is 16 times life size, as it always was.
- Alternative not taken: a life-size set (a 30–60 cm softbox half a metre from a 10 cm bottle). It is the honest long-term answer and would need new shots, lighting presets, props and perf scenes. It belongs with the room work (Phase 4), if the owner wants it.

### Shots follow the product

The six shots were composed for the bottle. `shotPose` re-composes each for the product on the turntable: same angle and lens; distance from the larger of its height and three times its radius; aim height from its height. The **macro** is composed for the product's *detail* instead (the label, the dial, the stone): it aims at it, from a distance that fits it, and looks down on it when it is on top (42° for the ring). For the reference bottle every shot is returned unchanged (tested). Changing product re-composes the current shot; a hand-set pose is replaced by the hero shot when the product changes and kept when only a size changes. The camera's minimum distance went from 0.4 to 0.1 so that small products can be shot from close.

### Gem material

The gem is built from **standard three.js materials, with no ray tracing and no custom shader** (RULES 26):

- Geometry: a true round brilliant, 57 facets plus the girdle, standard proportions (`gemGeometry.ts`, tested for facet counts, flatness and a closed surface).
- Under the surface sits a second mesh of small mirrors, one for each quarter of each facet. Each has an *optical* normal: the normal of the single mirror that returns light roughly where the real stone's internal reflections would. So every piece shows a different patch of the softboxes and the room, bright beside dark, changing as the stone or the camera turns. Vertex colours dim about a third of the pieces and give a few a spectral tint; the stone's colour (diamond, ruby, emerald, sapphire) tints the lot.
- On top is the polished surface: an additive reflective layer at the stone's refractive index (capped at three.js's limit of 2.33).
- Cost: two draw calls, 448 + 110 triangles, no extra render pass, the same in Studio and Camera view.
- **Limit:** it is an approximation. Nothing behind the stone is refracted through it, and the pattern of light and dark is plausible rather than physically exact.
- Alternative not taken: a ray-traced refraction material (for example drei's `MeshRefractionMaterial`). It traces bounces inside the stone, but it is raw GLSL (not WebGPU-ready), needs a second cube map of the surroundings and a BVH of the stone. **Not evaluated in this scene.** Revisit if the look is judged not good enough.

### Import as built

Local only. A file is checked in this order, and refused with one plain sentence at the first failure (`glbValidate.ts`, `importModel.ts`):

| Check | Limit |
| --- | --- |
| File type | `.glb` or `.gltf` (a picture gets "not built yet") |
| File size, before a byte is read | 25 MB (a text `.gltf`: 12 MB) |
| Container | glTF 2 only; complete; scene description at most 4 MB and valid JSON |
| Nothing outside the file | every buffer and image embedded; any other address is refused |
| Features | Draco and KTX2 refused by name (no decoder shipped); any other required extension the loader does not know is refused; Meshopt is supported |
| Triangles | 200,000 (half the Medium tier's whole-scene budget) |
| Parts (draw calls) / objects / textures | 48 / 2,000 / 24 |
| Texture size, read from the image header | refused above 8192 px; above 2048 px it is **reduced to 2048** on load (the one automatic fix) |
| After loading | cameras and lights removed; triangles counted again; must have a finite, non-zero size |
| Scale | glTF is in metres. If the model fits the set (up to 20 cm tall and 13 cm wide) it is shown at its real size; otherwise it is fitted (12 cm, or 5 cm if it was too small to see) and the user is told and given a height slider |

The loader gets a URL filter that answers only embedded data, as a second line of defence: a file that passes validation and still asks for an outside address is refused.

Differences from the decision above, and why:

- **Parsed on the main thread, not in a worker (§8).** The three.js loader needs the page's image decoding, and the scene it builds cannot be handed between threads. Measured instead: the longest main-thread task during any of 16 test imports was 140 ms and the longest gap between frames 168 ms (development build, Apple M3, a 17 MB file near the cap included). The size cap is what keeps this bounded.
- **Decimation is not offered (§8).** Over-budget models are refused with the numbers and a pointer to the Decimate modifier. Texture reduction is the only automatic fix.
- **Draco and KTX2 files are refused**, with a message saying how to re-export. Shipping the decoders is a later choice (ADR-003 §3).
- **Storage (§9):** IndexedDB database `three-lab.studio.products`, one store, keyed by the first 16 hex digits of the file's SHA-256. The scene document holds only a reference (key, name, height, aspect). Stored files are re-validated every time they are read back. Imports the current setup does not refer to are removed when the studio opens. **Not built:** export as a zip, and a library of several stored products.
- **Animations are not played**; skinned models show in their rest pose.

### Material library

*Phase 8b (2026-11-29; Proposed with ADR-011): every class also has a traced counterpart in `materials.ts`, used only by the optional path-traced Render. Where the live material is a trick (the gem, glass, clear coat), the traced one is the physical surface, and the two pictures differ on purpose (ADR-011 §5). The gem's "Alternative not taken" below, a ray-traced stone, is what the Render now does, outside the live view.*

`materials.ts` (numbers) and `materialsLib.tsx` (components) hold the seven classes: glass, metal, plastic, matte, paper, fabric, gem. The three presets and the turntable use only these. The room and props still carry their own materials; moving them over is room work. The material *picker* in §5 above is for products made from pictures (Phase 3); imports keep the materials they were made with.

## Phase 3 notes (2026-11-28): Card and Revolve as built

Built in `src/studio/products/picture/` (SPEC §8). All **Proposed** until the owner accepts. Where it differs from the decisions above, it says so.

### The flow

A picture (PNG, JPEG or WebP; dropped anywhere on the studio or picked with "From a picture…") is checked from its first bytes before it is decoded: type by its signature, size (25 MB), dimensions (16,384 px a side, 50 megapixels), at least 32 px. It is decoded by the browser's own decoder, reduced while decoding to at most 1,536 px on its longer side, and opened in the editor. Nothing is uploaded (checked: see "Evidence").

The editor shows the picture with removed parts faint, the 3D object it makes beside it (drag to turn), the suggested rung and why in plain words, the measurements behind it, and the settings: rung (the user can override), material, real height (number and slider; capped so it fits the turntable), card thickness, and whether the picture also shows on the back. "Put it on the turntable" stores it and places it; the product's settings stay editable in the panel, and "Edit cut-out…" reopens the editor.

### Cut-out (§6)

- The picture's own alpha is used when it is a real cut-out (at least 2% transparent and most of the border transparent).
- **Remove background:** the border's median colour, flooded inward from every border pixel within the tolerance. **Click to remove colour:** a flood fill from the clicked pixel. **Brush:** erase and restore, any size. Undo (20 steps) and Start again.
- **Default tolerance 8 (of 100), set by measurement.** On coloured and mid-grey backgrounds, nine test pictures come out at IoU ≥ 0.977 with the true cut-out at any tolerance from 8 to 20. On near-white, light products are eaten from about 12 (a white candle drops to 0.68 at 15; the ticket to 0.43). At 8 all are ≥ 0.993 except a white paper cup on white (0.847), which needs the brush.
- No learned model, as decided.

### Silhouette analysis and the suggestion (§4)

Measured on the cut-out: separate parts, holes, lean of the axis, mirror symmetry about the axis, row solidity (gaps such as a handle), how the base's outline curves, and shading across the object. The rule, in order:

1. Card if it is several pieces, has holes, leans more than 3°, is not mirror-symmetric (overlap with its mirror image below 0.97), or has gaps at the side.
2. Card if it **stands on a straight edge** (base curve below 0.04): a flat thing facing the camera. A round thing seen from even slightly above shows its base as a curve.
3. Card if its bottom is round or pointed (base curve above 0.35) **and** it is lit evenly edge to edge (a flat badge or disc).
4. Otherwise Revolve.

**How the thresholds were set, honestly.** The first rule leaned on shading (symmetric, solid, upright, and shaded like a round object). It scored **20/24 on the test set and 12/16 on a first hold-out**: evenly lit round things (rim-lit, high-key, clamshell) read as flat, and printed artwork read as shaded. The base outline separated them cleanly and does not depend on the lighting, so the rule was rewritten around it, and the symmetry threshold was raised from 0.92 to 0.97 (every round object in the set scores ≥ 0.996; the watch face-on 0.96). The first hold-out's measurements were visible while doing that, so it is **not** a clean check. A **fresh hold-out of 18 pictures was captured after the rule was frozen and classified once.**

| Set | Result | Misses |
| --- | --- | --- |
| Test set (24) | **23/24, 95.8%** | the gold coin face-on |
| First hold-out (16; seen while tuning) | 15/16 | the coin face-on again |
| **Fresh hold-out (18; after the freeze)** | **16/18, 88.9%** | the coin face-on; the shield turned 15° under Butterfly light |

Every miss is the same kind: a symmetric, flat object with a round or pointed bottom. From one picture its outline is the same as a sphere's or a round-bottomed vase's; the even-lighting test catches some of them, not all. The user can override, and the editor says what each rung can and cannot do.

**Known weak spots** (not in the test set, so unmeasured): a round thing photographed exactly level with a square-edged base may be suggested Card; real photos are less symmetric than renders, so a slightly crooked photo of a round thing can fall below 0.97 and be suggested Card; cleaning the base flat with the brush makes the base straight, and the suggestion follows it (seen once in testing; the product kept the rung the user had).

### Revolve and Card

- **Revolve:** the outline's half-width per row, symmetrised about the axis, smoothed over about 1% of the height, simplified (Douglas-Peucker) to at most 80 points, closed at the axis top and bottom, spun in 96 segments with the seam at the back. The picture is projected straight from the front; the back shows it mirrored, or a plain colour (the picture's average) if the user turns that off. ADR §4 says to *refuse* Revolve when symmetry is low; as built it is **suggested against** and still allowed, since the user may know better.
- **Card:** the outline traced with marching squares (outer edges and holes; specks under 2% of the main part dropped), simplified to within 0.75 px and 1,200 points, extruded to the chosen thickness (default 2 mm). Front: the picture; back: the picture mirrored or the average colour; edge: the average colour, darker.
- The picture's colours are spread a few pixels past the outline before it becomes a texture, so the edges have no dark fringe.
- Real height: the user's, in centimetres, drawn at the set's scale like every product. Starting value: 14 cm for a tall round thing, 9 cm for a squat one, 12 cm for a card, always capped so the object is at most 13 cm wide.
- Materials (§5): plastic, glass, metal, matte, paper, fabric, from the shared library (`PICTURE_SURFACES`). The starting material is set by the rung (Revolve plastic, Card paper), **never guessed from the pixels** (ADR §5 wins over PRD-005 R5's "guessed from colour and edges").

### Storage and export (§9)

- IndexedDB `three-lab.studio.products`, now version 2 with a `pictures` store beside `imports`: the original (as opened, at working size) and the cut-out, both PNG, keyed by the first 16 hex digits of the cut-out's SHA-256. The scene document (version 3) holds only a reference and the settings. Stored pictures go through the same checks when read back. Pictures the setup no longer refers to are removed when the studio opens. **One picture product at a time**, like imports.
- **Export:** a zip (stored, no compression; written in code, no dependency) with `product.json` (settings, the rung's limits, what the analysis measured), `original.png`, `cutout.png` and `model.glb` (the object at its real size in metres). The `.glb` passes this studio's own import checks, so it can be brought back as an Import. **Not built:** importing the zip itself.

### Differences from the decisions, and why

- **No Web Worker (§3).** Decoding is the browser's (off the main thread) and the rest runs on the main thread, so it was measured instead, on the Apple M3 in a development build while the machine was busy with other work (load 13–20):
  - A 407 × 512 picture: suggestion in under 100 ms; placed 166 ms after the click, no long task.
  - A 1,536 × 1,536 picture (the largest working size), four runs: the longest main-thread task while the editor opened was 119–268 ms in three runs and **769 ms in one**; placing it, at most 113 ms in all four.
  - The **first** time the editor opens in a session there is one long task of about 0.5 s (its preview: a second WebGL context and its shaders); later opens of a small picture stay under 70 ms.
  - A first version spread the picture's colours past the outline with an allocation per pixel and ran it twice; placing a full-size picture then blocked for 424 ms. It now visits only the pixels beside the outline, once per picture.
  - A worker remains the next step if real photos at full size prove slower.
- **Refuse vs suggest (§4)** and **default material (§5)**: above.

### Evidence

`docs/studio/perf/phase3-2026-11-28-apple-m3/`: screenshots, contact sheets of all three picture sets, `classification.txt`, `browser-checks.json`. The pictures themselves, with the expected rung and why, are in `src/studio/products/picture/testset/` (`manifest.json`); `npm test` classifies them every run and fails if the test set drops below 90% or a hold-out gets worse.

## Consequences

- A large class of products (anything round) gets a convincing result with no server and no AI.
- We can tell users truthfully what they got and what the next step is.
- Revolve and Relief add a symmetry analyser and a mesh builder to maintain.
- ONNX or Transformers models add download weight; they load only when the user asks.
- No "any shape" support from a single photo. That is the honest cost of keeping everything on the device.
- Brand and copyright obligations rest with the uploader; we need terms and a clear local-only default.

## Alternatives considered

| Option | Why not (as the main plan) |
| --- | --- |
| Image-to-3D via an API or server model | Needs a server, sends user images off-device, inconsistent quality, vendor churn. Rejected by the on-device decision |
| Only Card billboards | Reliable but underwhelming; fails the "3D" promise |
| Relief for everything | Breaks at modest camera angles; shots in this studio move around the product |
| Photogrammetry or NeRF from many photos | Needs many photos and heavy compute; a different product |
| Require users to model it | Valid as Import, too high a bar as the only way in |

## Open questions

- If we later want better cut-outs, which commercially licensed in-browser approach?
- One photo and mirrored back, or accept two photos (front and back) for Revolve?
- Does the product pipeline need its own page or is it a panel inside the studio?


## Phase 8a notes: Relief (2026-11-30; Proposed until the owner accepts)

- **Relief is the third picture rung, chosen by the user, never suggested.** The analysis's suggestion type is `"card" | "revolve"`; a test refuses Relief as a suggestion. A Relief product is a `PictureRef` with `rung: "relief"` and `reliefDepth` (0 to 1); a document saved before it reads as 0.35.
- **The model:** Depth Anything V2 **Small**, fp16 ONNX (49.6 MB), the only size under a permissive licence (Apache-2.0; Base, Large and Giant are CC-BY-NC). Measured against fp32, int8 and q4f16 (`perf/phase8a-spike-2026-11-30-apple-m3/`): fp16 is as accurate as fp32 at half the size; int8 gained nothing on WebGPU; q4f16 broke on the ring.
- **The runtime:** `onnxruntime-web` 1.31.1, the single `.jsep.wasm` build (29.5 MB), which serves both WebGPU and the single-thread WASM fallback (measured: both fetch only these three runtime files). Together with the model, **79,582,397 bytes**, 0.42 MB under the cap. Any change to either file changes that total and needs `files.json`, the fetch script and ASSETS.md updated together.
- **Where the files live:** not in git. `npm run fetch:depth` writes them to `public/studio/depth/` from a pinned revision and runtime pin, each checked against its SHA-256. The browser checks the same list again before every use and keeps verified files in Cache Storage. The depth worker is a plain file in `public/` and is given the checked bytes, so it fetches nothing.
- **One worker per estimate, ended afterwards.** WebGPU first, WASM if the session cannot be made. The depth is estimated on the whole original (squashed to 518 × 518), stored as 16-bit numbers 0 to 65535 over the whole picture, so editing the cut-out afterwards never needs a new estimate.
- **The mesh** (`relief/reliefMesh.ts`): a grid of square cells over the cut-out's box, a cell kept if at least 5 of 9 sample points are inside it; the cell size is the smallest that keeps front + back + sides within 80,000 triangles. Front vertices are shared (smooth); each side quad has its own (a hard edge); the back is flat. **Front is group 0, sides and back are group 1: two draw calls.** The back shows the edge colour, not the picture (so "picture on the back" is not offered for Relief). Depth is normalised over the object (2nd to 98th percentile) and scaled so 100 % is half the object's width. *Alternative not taken:* tracing the outline (as Card does) and triangulating it, which would give smooth edges; the grid's edges are stair-stepped at the cell size, which is visible from the side.
- **Known limits, not fixed:** the depth is relative, not metric; the estimate is weak on glass and mirrors; Relief holds up only near the front; a relief seen from the side shows its stair-stepped profile.
