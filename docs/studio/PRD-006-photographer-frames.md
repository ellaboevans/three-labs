# PRD-006: Historical photographers' frames (Proposed, not approved, nothing built)

Status: **plan only.** Written 2026-11-30 from the owner's answers. Nothing here is installed, downloaded or built. Every licence below was read on 2026-11-30 from the Wikimedia Commons file page (the template and the stated source); **none has yet been checked against the museum or library that holds the original** (that is step 1).

## What the owner asked for

- Pictures of historical photographers' work, framed, on the studio's walls.
- The themes: 19th-century pioneers, documentary photography, African photographers.
- About four frames or fewer.
- Captions that inscribe the photographers' names.
- The scans to be found for the owner (from Wikimedia, where the file allows).

## Rules that bear on it

RULES 10 (respect brand and copyright), 38 (cite sources; do not call a licence safe without reading it), 39 (record every third-party asset in `ASSETS.md` before use), 40 (no private personal details), 25 and 25a (the room's light is baked: re-bake after changing anything static), 28g (the Render never includes the room, so frames are never in it), 33 (never fabricate numbers), and the back wall's composition (SPEC §3: flag left, sign right, cyc between).

## The shortlist

Licence tags are as shown on each Commons page. "Original upload" is the size on Commons.

| # | Frame | Commons file | Licence tag | Source named on the page | Original upload | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Julia Margaret Cameron, *Sir John Herschel*, 1867 (pioneer) | `Portrait of Sir John Herschel by Julia Margaret Cameron, 1867.jpg` | `PD-old-70-expired` (she died 1879) | MoMA, collection work 56628 | 1549 × 2000 | Strong |
| 2 | Eadweard Muybridge, *The Horse in Motion*, 1878 (pioneer, motion) | `The Horse in Motion high res.jpg` | `PD-old-100-expired` | Library of Congress Prints and Photographs Division | 5694 × 3510 | Strong |
| 3 | Lewis Hine, *Powerhouse Mechanic*, 1920 (documentary) | `Lewis W. Hine - Powerhouse mechanic - Google Art Project.jpg` | `PD-Art` with `PD-1923` | Google Art Project scan of a museum print; the Brooklyn Museum's own page for the print says "No known copyright restrictions" | 3767 × 4684 | Strong |
| 4 | Lutterodt and Son, *King Taki II, the king of Accra, with some of his servants*, 1891 (African, with a Ghana tie to the flag) | `King Taki II, the king of Accra, with some of his servants 1891.jpg` | `PD-old-70-1923` | luminous-lint.com (a photography dealer's site) | 950 × 601 | **Weak** |

**Frame 4 is open.** The Lutterodt family's death dates are not stated in anything read, and the named source is a dealer listing. Before use: find the Met's Lutterodt prints (the Met holds some) or another institutional record. Fallbacks, if it cannot be settled:

- **Augustus Washington**, *John Brown*, 1846–47 (`PD-Art`, `PD-old-100-1923`, National Portrait Gallery): strong licence, but he was a Black American daguerreotypist who later worked in Liberia, and this portrait is American, not African.
- **Lisk-Carew Brothers**, *Madam Hamonyah, chief of Kennema*, 1905–07: tagged `PD-US-expired` and `PD-old-70`, but Alphonso Lisk-Carew died in 1969, so the life-plus-70 tag looks wrong. Only the US "published before 1929" basis holds. Whether it is safe depends on the owner's country.
- **Walwin Holm**, *Prince Oyekan*, 1894: its Commons source is a Facebook image URL. Not recommended.

**Left out on purpose:** Gardner's *A Harvest of Death* (it shows the dead); Seydou Keïta and Malick Sidibé (still in copyright).

## Plan

1. **Rights.** Download each original from its museum or library (not only Commons), record SHA-256, licence read, source and date in `ASSETS.md`, and settle frame 4. **Stop and report.**
2. **Spike.** Hang one frame with a name plaque and measure draw calls, texture memory and whether the room needs a re-bake. Choose the wall for all four (candidates: the piers between the left-wall windows, the front wall, the right-wall bay; the back wall's composition stays). **Stop and report.**
3. **Build.** A procedural frame, mat and brass plaque that engraves the photographer's name and year; no glass transmission; batched with the room's other static props. A single gallery data file (photographer, title, year, source, licence, SHA-256, wall position). Pictures downscaled to `.webp` under `public/studio/gallery/`, loaded after the room appears. A credits note on the entry screen, like the equipment note, so the whole feature comes down by emptying one list. Re-bake both moods.
4. **Interaction and accessibility.** A card on click with the full credit and licence; a keyboard-reachable list of the same works in the dock, with alt text; flush to the wall, so no collision in Walk mode.
5. **Verify and document.** G1–G8; Noir and Daylight; Walk mode; the Low and Medium tiers; a test that every entry has a licence, source and checksum and stays under an image-size cap. An ADR, and updates to `PHASES.md`, `SPEC.md` and `ASSETS.md`.

## Not measured

The free wall area and the current texture-memory headroom. Four frames at a few hundred KB each is an estimate, not a measured fit. The images have not been looked at, so how they read at frame size is unknown.

## Open questions for the owner

1. Frame 4: Lutterodt (Ghana tie, weaker rights evidence) or a stronger-licence fallback?
2. Plaques: the photographer's name and year only, or the sitter's name as well?
3. Which country is the owner in? A US-only licence basis would change the advice on the Lisk-Carew option.

## Prompts to start each step

**Step 1 (rights)**
```
Start the gallery, step 1 only. Download the four shortlisted scans from their museum/library sources (not just Commons), verify them, record each in ASSETS.md with SHA-256, licence read and date. Settle frame 4. Then stop and report.
```
**Step 2 (spike)**
```
Gallery step 2: hang one frame with a name plaque, measure draw calls, texture memory and re-bake need, propose the wall for all four. Stop and report.
```
**Steps 3 and 4 (build)**
```
Gallery steps 3-4: build the four frames, plaques, credits note and the click card and dock list, as in PRD-006.
```
**Step 5 (finish)**
```
Gallery step 5: run the gates, check both moods, Walk mode and quality tiers, write the docs, and report item by item.
```
