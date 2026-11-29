# ADR-007 — Identity: the Ghana flag on the studio wall

Status: **Accepted by the project owner** (requested directly); implementation details Proposed.

## Context

The studio is a portfolio piece by a Ghanaian builder, and the owner wants **the Ghana flag on the studio wall** as part of its identity. It is the one decorative element that is not negotiable. It is a national symbol, so it needs to be drawn correctly and shown respectfully, and it should cost almost nothing to render.

Facts from research (secondary sources; the vexillology site we found says it located **no legal document** that specifies the flag, so there is no official hex set):

- Proportion **2:3**.
- Three equal horizontal bands: **red on top, gold (yellow) in the middle, green at the bottom**.
- A **black five-pointed star** centred in the gold band, described by one source as touching the edges of the neighbouring bands.
- Published colour values differ between references. Two examples: `#CF0921 / #FCD20F / #006B3D` (a construction-sheet set) and `#EF3340 / #FFD100 / #009739`. Neither is "the" standard.

## Decision

1. **Always present.** The flag is part of the room, in both Noir and Daylight moods. It is not an unlockable, not gated, and not removable in v1. (Easy to revisit: it is one scene-document flag, see below.)
2. **Placement:** back wall, left of the cyc, as the counterpart to the studio sign on the right. Width 3.0 m, height 2.0 m (exactly 2:3), centre height 4.3 m, bottom edge 3.3 m so it clears the V-flats and stands. Coordinates in SPEC §3.
3. **Representation:** a hanging cloth banner: a subdivided plane with **static, hand-shaped folds** (a few sine drapes from the top rod; no cloth simulation, no animation) so it reads as fabric and not a sticker. Hung from a dark wooden rod with two end finials and a pair of cords. A slim picture light above it, modelled as geometry with an emissive strip, **not** a real light.
4. **Texture:** drawn **procedurally as vector shapes on a canvas** at 2048 × 1365 px, not a downloaded raster. Bands are exact thirds; the star is a true regular pentagram. This keeps the file size at zero, the edges crisp at any zoom, and the construction checkable by a unit test. A subtle woven-cloth normal or bump map is overlaid, plus fine hem stitching drawn at the edges.
5. **Colours:** one constants module (`GHANA_FLAG`), values chosen once and documented as *one reference's choice*. We use the construction-sheet set: red `#CF0921`, gold `#FCD20F`, green `#006B3D`, black `#000000`. If you prefer a different published set, change one file. Tone mapping and lighting must not push the colours into other hues: the flag is checked in both moods (acceptance in SPEC §11).
6. **Star geometry:** regular five-pointed star, one point up, centred on the middle of the gold band, **vertical extent equal to the gold band's height** (so the top point and the two lower points touch the band edges). Pivot and centre are exact.
7. **Lighting:** lit by the room and the picture light only. It is **never** lit by the set's softboxes in a way that makes it glare; the set lights are aimed away and the flag is excluded from the key light's shadow and specular budget. In Noir it must remain legible, not lost in the dark.
8. **Respect rules** (also in RULES.md): correct colours and order always; star upright; never mirrored, tilted, recoloured, stretched or overlaid with text or logos; nothing is drawn over or in front of it by default; never on the floor or used as a rug or prop surface; not used as a product backdrop or decoration on products; shown at the correct proportion even if the wall layout changes.
9. **Cost:** one mesh, one material, one 2048 px texture, roughly 2k triangles, plus a few small meshes for the rod and light. Budget set in PRD-002 (at most 4 draw calls). No per-frame work.
10. **Accessibility:** the flag has an accessible description in the UI ("Flag of Ghana: red, gold and green horizontal stripes with a black star") where the scene is described.

## Scene document

```ts
identity: { flag: { country: "GH"; visible: true } }  // visible is always true in v1
```

Keeping it in the document means the flag survives mood changes and shared setups, and a later "show or hide" setting is a one-line change.

## Consequences

- A distinct, personal touch that also appears in Journal captures where the wall is in frame.
- A small unit-test surface: band boundaries, star points, colour constants, aspect ratio.
- A fixed wall slot; wide-view compositions and the sign on the right are balanced around it.
- Choosing one hex set is a judgement call; documented so it can be changed.
- Respect rules limit some creative uses (no flag-coloured product recolours, no flag as a backdrop colour); the backdrop swatch list must not include an exact flag-colour trio as a "theme".

## Alternatives considered

| Option | Why not |
| --- | --- |
| A downloaded PNG or SVG of the flag | Adds an asset to source and license-check; the procedural version is exact and free |
| A waving, simulated flag | Wrong for an indoor wall hanging; costs CPU every frame |
| Flag as a floor, rug or backdrop colour | Disrespectful placement; excluded by the rules |
| Flag on the cyc | The cyc is the working backdrop and changes colour; the flag must stay constant |
| Optional or hideable by default | The owner wants it as identity; revisit only if the owner changes their mind |

## Implementation notes (Phase 0b, 2026-11-28)

Built in `src/studio/identity.ts`, `flagGeometry.ts` and `flag.tsx`, tested by `flag.test.ts` (`npm test`). Where the build differs from the text above, and why:

- **Cloth is 48 × 20 quads (1,920 triangles), not about 48 × 32.** 48 × 32 is 3,072 triangles, over the 2k budget in decision 9 and PRD-002. The folds run vertically, so the rows were reduced.
- **The weave bump is a second, small texture** (128 px, tiling). Decision 4 asks for a bump overlay; folding it into the 2048 colour texture would have put bump edges on the band boundaries.
- **The star's centre.** "Centred in the gold band" is read as its bounding box being centred, which is what decision 6 requires (top point and lower points touching the band edges). The star's circumcentre therefore sits slightly above the band's midline, as on the real flag.
- **Lighting.** The flag is lit by the room's hemisphere and point lights. The picture light is emissive geometry only, as decided. Cloth roughness is 0.9; across all six presets the flag's colours change by at most 11/255 and nothing nears white (checked from pixels).
- **Tone mapping shifts gold.** Under ACES the gold renders at hue 40–42° against 49° for `#FCD20F`, about 8° toward amber. Red (355° vs 353°) and green (147° vs 154°) stay close. It reads as gold; recheck in Daylight (Phase 4).
- **The Wide view does not show the flag** (see open questions).

## Phase 4 (2026-11-28): the flag's light is baked

Proposed until the owner accepts it; decided with ADR-002's Phase 4 notes.

- **Changed, with reason.** Until Phase 4 the flag was lit by the room's live hemisphere and point lights, and the picture light was emissive geometry only. Those live lights no longer exist (ADR-002), and the spike showed the flags going dark without them. Now the cloth is a baked surface: the room's light **and the picture light's** are in the room's lightmap, which the cloth reads through a second UV set. The picture light is still not a live light.
- **Shadows.** Nothing shadows the flag: its rod, cords and lamp are left out of the baked shadows, and nothing else static is near it. The cloth is shaded by its own folds and leaves a soft shadow on the wall behind it. It is still never in the set lights' shadow pass.
- **Checked in both moods under all six presets** (straight-on screenshots, pixels measured; `perf/phase4-2026-11-28-apple-m3/flags-*.json`):

| | Red | Gold | Green | Star | Specified hue |
| --- | --- | --- | --- | --- | --- |
| Noir | (168, 0, 11), hue 356° | (205, 168, 31), 47° | (0, 53, 17), 139° | (6, 5, 1) | 353° / 49° / 154° |
| Daylight | (223, 0, 32), 351° | (233, 218, 94), 54° | (0, 123, 63), 151° | (8, 7, 2) | |

  No pixel on the cloth reaches white in any preset in either mood. Across the six presets the colours change by at most 6 levels (Noir) and 3 (Daylight): the set lights do not make it glare.
- **Noir's green is dark and 15° toward yellow**, because the work lights are warm. It was the same before Phase 4 (hue 140° in the Wide view then, 139° now; 7% brighter now). Daylight is within 3–5° of the specified hues.
- **Still open:** the Wide view shows only the flag's edge (the question below).

## Wide view reframed (2026-11-29, by the owner's instruction)

The owner decided the first open question below: **the Wide view is reframed so the whole flag is in it.** The flag itself was not moved, resized or recoloured.

- **The view.** Camera at (1.25, 3.3, 12.3), against the front wall a little right of centre, looking at (−3.5, 1.25, 1.6). The flag sits in the upper left of the picture, to the right of the control panel, with the key light, turntable and props to its right. At 1280 × 800 the cloth is 145 px wide and the star 38 px tall; the flag starts 92 px to the right of the open panel.
- **Colours in this view** (measured from the Wide view under all six presets, `wide-presets.json`): Noir hues 356° / 47° / 140°, Daylight 351–352° / 53° / 151°, the same as straight on. Both flags were also re-measured straight on in both moods (`flags-*.json`): unchanged from Phase 4, no clipped pixels.
- **Checked.** By test: `flag.test.ts` projects the flag with its rod, finials, cords and lamp through the view's camera and requires all of it inside the picture and at least 24 px clear of the open panel, at ten window sizes from 1100 × 700 to 3440 × 1440. By screenshot of the app on a fresh load, in Noir and Daylight, at 1100 × 700, 1280 × 800, 1440 × 900 and 1920 × 1080, and at 3× zoom: the whole flag is visible, the star is legible, and nothing crosses the cloth, rod, finials or lamp (the lighting grid's pipes and the duct pass above and to the right). Files in `perf/pass-2026-11-29-apple-m3/shots/`.
- **What it cost.** The Wide view no longer shows the studio sign, the US flag or the tether desk. This is geometry, not preference: with the panel open, the picture to the right of the panel spans about 51° at 16:10, and from anywhere in the room the Ghana flag and the sign (or the US flag) are further apart than that. No named view now shows the sign or the US flag whole (the Tether view shows the lower part of the US flag); they are seen by orbiting or walking. Whether another view should show them is open for the owner (ADR-008).
- **Limits.** In a window narrower than about 1100 px the open panel covers the flag's left edge (at 1024 × 768, its left 28 px); hiding the panel shows it. A softbox raised and moved between this camera and the flag would cover it, as it would from any view; in all six lighting presets, in both moods, nothing does (`shots/wide-six-presets-both-moods.jpg`). In the Butterfly and Clamshell presets the key light stands between this camera and the turntable and hides the product; the flag is unaffected.
- **A side effect fixed.** The notice shown when a shared link is opened sat at the top centre of the window, where it would have lain over the flag in the new Wide view (RULES 5: no text over the flag). It is now at the bottom.
- **The perf harness's Walk scene** starts from the Wide view, so it now draws a different picture; its numbers were re-recorded (PRD-002 "Performance and framing pass").

## Open questions

- ~~**Wide view framing (raised 2026-11-28).**~~ *Decided by the owner 2026-11-29: reframed, above.* Original text: At the SPEC position, the Wide view as currently framed shows only a sliver of the flag's right edge, and the control panel covers that. The Set view shows its lower two-thirds. Either the Wide view is reframed (which changes the Phase 0 Walk scene and needs its baseline re-measured) or the acceptance test moves to another view. Owner to decide.
- Add a second small flag (a desk flag at the tether station)? Not planned; one hero flag is cleaner. (A second *national* flag, the US flag on the right wall, was added on 2026-11-28 by owner request: ADR-008.)
- **Wide view, update 2026-11-28.** With the US flag on the right wall, the Wide view now shows it in full while this flag remains a sliver at the left edge. That makes the reframing question above more pressing.
- Should the flag appear in "Studio wide" saved shots by default? Probably yes, via the Wide view framing.
