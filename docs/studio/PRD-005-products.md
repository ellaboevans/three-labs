# PRD-005 — Products: presets and "upload your own"

Status: Proposed · Depends on: ADR-006, ADR-003, ADR-004 · Related: PRD-001, PRD-003 · Presets and Import built in Phase 2 (2026-11-28, accepted). Card and Revolve from a picture built in Phase 3 (2026-11-28, accepted). What was built against each requirement is under "Built so far".

## Problem

The studio shoots one bottle. The idea is that **anyone can bring their own product** (upload a PNG, get it into the studio) and that a few strong presets show what the studio can do. A photograph of a product is only as good as the product on the turntable, so this is the feature that makes the studio a portfolio piece instead of a tech demo.

## Decisions already made

- Audience: portfolio piece and exploration. Desktop only.
- Presets: **Bottle, Watch, Jewellery**, built **procedurally** (you are not making GLBs yet).
- Users can bring products in several ways: upload a PNG, import a GLB from Blender, or use library models.
- **Everything stays on the user's device.** No server, no accounts, no uploads.
- Background removal starts simple: transparent PNGs, manual brush, simple tools. No learned model.
- This is a portfolio and exploration project.

## Honest feasibility

A single PNG contains one view and colour only. It has no depth, no back, and no idea whether a surface is glass or metal. So "PNG in, perfect 3D out" is **not** achievable for arbitrary products. What is achievable is a ladder, where each rung is honest about what it can do:

| Rung | Method | Good for | Limit |
| --- | --- | --- | --- |
| **Card** | Cut-out PNG becomes a thin standing object (extruded silhouette) | Flat items: prints, packaging fronts, badges | Obviously flat from the side |
| **Revolve** | Read the silhouette and spin it into a lathe solid, wrap the PNG as the front texture | **Round things: bottles, jars, cans, candles, vases, tubes.** A big share of product photography | Rotationally symmetric objects only |
| **Relief** | In-browser depth estimation turns the PNG into a bas-relief mesh | Front-facing hero shots with small camera moves | Falls apart past about 25° off-axis; no back |
| ~~Generated~~ | ~~An image-to-3D model produces a full GLB~~ | | **Not planned.** Needs a server or paid API, and your decision is that images never leave the device |
| **Import** | The user supplies a GLB (Blender, scan, library, commissioned) | Anything, at full quality | The user must have a model |

We expect **Revolve and Import to carry most of the value**, with Card as the always-works fallback. Relief is a later, optional addition because it runs in the browser too.

## Goals

1. A first-time user gets *something shootable* from a PNG in under a minute, with an honest preview of what they got.
2. Presets look excellent and prove the system is general.
3. Materials are chosen by the user, because a PNG cannot tell us what the object is made of.
4. Imported models are safe, correctly scaled and within budget.

## Non-goals

- Guaranteeing a faithful 3D reconstruction from one photo.
- Model marketplace or hosting user uploads on our servers.
- Real brand assets (logos, artwork, designs) shipped without permission (see the watch below).

## Presets

| Preset | Notes |
| --- | --- |
| **Bottle** | Exists (procedural). Make it parametric: height, shoulder, glass tint, liquid colour, label image |
| **Watch** | Parametric template: case, bezel, crown, dial, hands, strap. The dial and strap take images or colours. Metal, sapphire glass and leather need good materials. Hands pose is selectable (10:10 is the convention) |
| **Jewellery** | Parametric ring (band, setting, gem). **Gemstones are hard**: faceted refraction, sparkle, dispersion. Needs a dedicated gem material, not the glass we have |

**The watch is a fan tribute.** You are a fan of a Ghanaian heritage watch brand (Caveman Watches) and have no relationship with them. Search confirms it is a real, established brand. A portfolio piece is a reasonable place for a tribute, but a brand's name, logo and product designs are theirs. So:

- Build a **parametric watch** with its own case, strap and hands. *Changed 2026-11-30 at the owner's request:* its dial now carries the maker's name and mark and the Ghana coat of arms, drawn by hand from product photographs, with a clear unofficial label and a note in the entry screen's "Privacy and credits" (RULES 6). Still do **not** copy their case design or packaging, and never use their files.
- Label it plainly with this credit line (decided): **"Unofficial fan tribute to Caveman Watches. Not affiliated with or endorsed by the brand."** Small, factual, shown with the watch.
- Keep it easy to remove: the brand reference lives in one place, so taking it down is a one-line change if the brand ever asks.
- Optionally, send the brand a short, friendly note with the portfolio link. This is a courtesy, not a requirement. Permission would also unlock their real artwork later.
- This is not legal advice. If the project ever becomes commercial, get proper advice on trademark use.

## Requirements

### Ingestion
- R1. Drag and drop a PNG (with or without transparency) onto the studio or use a file picker.
- R2. **Cut-out:** if the PNG has an alpha channel, use it. Otherwise offer simple tools: click-to-remove a flat background colour (flood fill with tolerance), and a manual brush to erase or restore edges. Never block on this step. No learned model for now.
- R3. **Classify and suggest:** analyse the silhouette. If it is rotationally symmetric within a tolerance, suggest Revolve; otherwise suggest Card. The user can override.
- R4. **Preview and tweak:** show the generated object next to the original; sliders for depth or thickness; toggle front-only versus wrapped texture.
- R5. **Material step:** pick a material class (Glass, Metal, Plastic, Matte, Paper, Fabric) per region or for the whole object. Defaults are guessed from colour and edges, never trusted.
- R6. **Scale:** user sets real height in cm; default from category.
- R7. **Placement:** product lands on the turntable, pivot at its base, collision proxy generated.

### Import
- R8. Import `.glb` or `.gltf` from the user's disk. Validate: size cap, triangle cap, texture sizes, missing textures, scale sanity. Report problems in plain words and offer fixes (decimate, downsize textures).
- R9. Everything is stored **locally** (browser storage, with export). There is no server to upload to.

### Library
- R10. A small, curated library of free-licence products and props, each with licence and source recorded (ADR-003).


### Presentation
- R12. All product types plug into the same turntable, reflection setup and shot system.
- R13. A product has a **category profile** (round, flat, tall, small) that sets sensible camera distances, lens and default lighting suggestions.

## Built so far (Phases 2 and 3, 2026-11-28)

| Requirement | State |
| --- | --- |
| Presets: Bottle, Watch, Jewellery | **Built**, procedural, at one real-world scale (ADR-006 "Phase 2 notes"). Bottle: height, shoulder, glass tint, liquid colour. Watch: case metal, dial colour, strap colour, hands at 10:10. Ring: metal and stone |
| Bottle "label image", watch dial and strap "images", selectable hands pose | **Not built** (not in Phase 3's scope either). The hands are fixed at 10:10 |
| The watch's credit and one-place brand mention | **Built** and tested |
| A dedicated gem material | **Built** from standard materials; an approximation, described in ADR-006 |
| R1 Drag and drop or pick a PNG | **Built (Phase 3):** PNG, also JPEG and WebP; dropped anywhere on the studio or picked. GIF and SVG are refused with a message |
| R2 Cut-out | **Built:** the picture's alpha when it has one; Remove background (flood fill from the border) and click-to-remove with a tolerance; an erase and restore brush; undo. Never blocks. No learned model |
| R3 Classify and suggest | **Built:** symmetric, upright, solid and standing on a curved base → Revolve, otherwise Card, with the reasons in plain words; the user can override. 23/24 on the test set, 16/18 on a fresh hold-out (ADR-006 "Phase 3 notes") |
| R4 Preview and tweak | **Built:** the 3D object beside the picture (drag to turn), card thickness, picture on the back or not. Not built: depth for Revolve (it has none to set) |
| R5 Material step | **Built for the whole object:** plastic, glass, metal, matte, paper, fabric. **Not per region.** The starting material comes from the rung, not from the pixels (ADR-006 §5) |
| R6 Scale | **Built:** real height in cm for imports (from the file when plausible) and for picture products (number and slider; starting value by category; capped to fit the turntable) |
| R7 Placement | **Built:** every product, picture products included, stands on the turntable with its pivot at its base and has a collision cylinder (as data; nothing collides yet) |
| R8 Import with validation | **Built** for size, triangles, parts, texture sizes, missing or outside resources and scale. Problems are reported in plain words. **Fixes offered:** oversized textures are reduced automatically; decimation is not offered |
| R9 Stored locally, with export | **Built** (IndexedDB): one import and one picture product at a time. **Export built for picture products** (a zip with the settings, the picture, the cut-out and a `.glb`). Not built: exporting an import, importing the zip back |
| R10 Library | Not started |
| R12 Same turntable, reflections and shots | **Built** |
| R13 Category profile | **Partly:** each product, picture products included, has a category and the shots are re-composed for its size and detail. Lighting suggestions per category are not built |
| Test set (Open questions) | **Built:** 24 studio-rendered pictures plus 16 + 18 hold-out pictures, with expected rungs; classified by `npm test`. Real photos are still to come |

## Success measures

- A round product PNG becomes a good-looking Revolve object on the first try in most cases (tested on 20 sample product photos).
- Users understand what they got: no one thinks a Card is a full 3D model.
- Import rejects broken or oversized files with a helpful message, and never freezes the page.
- Watch and Jewellery presets hold the frame budget (PRD-002).
- No network request carries a user's image or model (checked in the browser's network panel).

## Risks

- **Expectation gap** ("I uploaded a photo, why is it flat?"). Mitigation: always show the rung, explain it, offer the next rung.
- **Gemstones and watch glass look fake** without dedicated materials. Mitigation: invest in two special materials; accept stylised results first.
- **Background removal quality.** Simple tools struggle on busy photos. Mitigation: recommend transparent PNGs and plain backgrounds, show tips, and leave a learned model as a later option (ADR-006).
- **Uploaded images are personal or confidential.** Mitigation: everything stays on the device; there is no upload path at all.
- **Brand rights.** Mitigation: a design of its own apart from the dial, a clear unofficial label, the name and mark in one file, easy to remove (see the watch above). The owner chose in 2026-11-30 to show the name and mark; whether that is acceptable beyond this personal learning project is not established.

## Open questions

- Sharing: with no server, a shared setup can only carry the scene, not the user's product image (a link cannot hold a large image). Is "sharing a setup" enough, with products exported as a file to send separately?
- The test set: about 20 product images. **Decided:** start with renders captured from the studio itself, then add real photos later. *Built in Phase 3: 24 + 16 + 18 renders (ADR-006 "Phase 3 notes"); no real photos yet.*
- The flag is a national symbol, not a brand or a product backdrop. Product shots may show it in the wall behind in wide views, but products are never styled with the flag (RULES §1.5).
