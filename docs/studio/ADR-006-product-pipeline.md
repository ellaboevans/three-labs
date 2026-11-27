# ADR-006 — Product pipeline: a ladder of fidelity, client-side first

Status: **Proposed**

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
