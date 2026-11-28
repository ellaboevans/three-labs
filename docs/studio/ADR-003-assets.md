# ADR-003 — Asset pipeline: glTF, compressed, budgeted

Status: **Proposed**

## Context

Everything in the studio is procedural today. That got us a long way, but real props (a proper C-stand, a road case, a beauty dish) are better authored in a modelling tool, and the character (PRD-004) cannot be procedural. Search results agree on the priorities for web 3D: keep draw calls low, merge static geometry, compress textures, and profile on real devices. They disagree on exact numbers and on Draco versus Meshopt.

## Decision

1. **Format:** glTF 2.0 (`.glb`). Authoring in Blender; Blender is the source of truth for props and the room.
2. **Processing:** a scripted pipeline using `gltf-transform` (or equivalent): dedupe, prune, flatten, **join meshes that share a material**, resample animations, then compress.
3. **Compression:** Meshopt for geometry and animation by default (faster decode); Draco only where file size matters more than decode time. **KTX2** (Basis) for textures. The choice is finalised after a measured comparison on our own assets (Phase 2). *Phase 4 (2026-11-28): the only shipped textures are the two room lightmaps. They are lossless WebP (2.5 MB each, against 4.1 MB as PNG); lossy WebP was measured and rejected, and KTX2 was not applied because the project has no encoder (ADR-002 "Encoding"). Every other texture is drawn in code at runtime, where file compression does not apply.*
4. **Materials:** a small shared material library (concrete, brick, steel, black nylon, paper, wood, rubber, glass). Props reference materials by name instead of carrying their own textures where possible. Fewer materials means fewer draw calls. *Built in Phase 2 (2026-11-28) for products: `materials.ts` and `materialsLib.tsx` hold glass, metal, plastic, matte, paper, fabric and gem, and the three presets and the turntable use only those. The room and props are not on it yet.*
5. **Texture atlas and packing:** pack ORM (occlusion, roughness, metalness) into one texture. Targets: props ≤ 1024 px, hero items ≤ 2048 px, the Low tier loads half-resolution mips.
6. **Instancing:** repeated objects (sandbags, apple boxes, paper rolls, tape marks) use `InstancedMesh`.
7. **Conventions:** metres, Y up, pivot at floor contact, named nodes, `_COL` suffix for collision proxy, empty nodes `grip_*`, `mount_*`, `stand_here` for interaction points, `static` or `dynamic` in extras (ADR-002, ADR-004).
8. **Budgets** enforced by a script in CI: per-prop triangle count, texture sizes, total download. Initial values from PRD-002. *Built in Phase 2 for runtime imports only (ADR-006 "Import as built"): 25 MB, 200,000 triangles, 48 parts, textures reduced above 2048 px. No CI script yet.*
9. **Licensing:** every third-party asset is recorded in `ASSETS.md` with source URL, author, licence and date. CC0 or licences that allow web redistribution only. **We have not verified any specific library's terms**; do this before importing.
10. **Loading:** `useGLTF` with preloading and suspense, Draco or Meshopt decoders configured once, props streamed by priority.

## Sources of assets (decided)

Users and we both bring assets from three places:

1. **The user's own models**, usually from Blender (the project owner is not producing GLBs yet, so our own presets are procedural): imported at runtime as `.glb` through the same validation (budgets, scale, textures) as our own assets. Stored locally; see ADR-006 for the product flow.
2. **Free libraries**, curated into the built-in library. Each item records source, author, licence and date in `ASSETS.md`; we do not import anything whose terms we have not read.
3. **Commissioned work**, for the hero items (the photographer, and later any hero product). We publish a short **asset spec** for contractors: units, scale, pivot, polygon and texture budgets, node naming, interaction points, delivery format and checks.

All three go through the same pipeline and the same budgets, so a prop's origin never affects performance rules.

## Procedural-first (decided)

For now every prop and preset is built in code. The pipeline above applies when a glTF arrives (user import, a free-library item, or a later commission). Procedural assets still follow the same budgets, naming and material library.

Two procedural identity assets get explicit constants and tests: the **Ghana flag** (colours in `GHANA_FLAG`, vector-drawn texture, exact star geometry; see ADR-007) and the studio sign.

## Consequences

- Real-looking props and a path to the character.
- A new toolchain to maintain (Blender, scripts, KTX2 encoder).
- Procedural props stay valid as placeholders and are replaced one by one.
- Visual consistency becomes a review concern (one art direction, one material library).

## Alternatives considered

| Option | Why not |
| --- | --- |
| Keep everything procedural | Cannot reach "real" or a character; code grows with every prop |
| FBX or OBJ | No PBR material standard, poor animation support on the web |
| Per-prop textures, uncompressed | Download and GPU memory blow up |
| Generated assets only | Inconsistent topology and scale; still needs this pipeline |

## Open questions

- Who authors? You, a contractor, or CC0 plus edits?
- Do we need LODs, or are budgets enough for a single room?
- Meshopt vs Draco: decide with real numbers.
