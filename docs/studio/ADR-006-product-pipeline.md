# ADR-006 — Product pipeline: a ladder of fidelity, client-side first

Status: **Proposed**. The first rung of the build order (parametric presets and Import) was built in Phase 2 (2026-11-28) and awaits the owner's acceptance; see "Phase 2 notes".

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

`materials.ts` (numbers) and `materialsLib.tsx` (components) hold the seven classes: glass, metal, plastic, matte, paper, fabric, gem. The three presets and the turntable use only these. The room and props still carry their own materials; moving them over is room work. The material *picker* in §5 above is for products made from pictures (Phase 3); imports keep the materials they were made with.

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
