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

## Open questions

- Add a second small flag (a desk flag at the tether station)? Not planned; one hero flag is cleaner.
- Should the flag appear in "Studio wide" saved shots by default? Probably yes, via the Wide view framing.
