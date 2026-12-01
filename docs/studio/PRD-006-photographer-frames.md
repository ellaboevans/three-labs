# PRD-006: Historical photographers' frames (built 2026-11-30 and 2026-12-01 at the owner's request; accepted by the owner 2026-12-01)

Status: **built and accepted by the owner (2026-12-01), and merged into `main`.** The owner asked for the frames to be built, and for a declaration in "Privacy and credits", on 2026-11-30; steps 2 to 5 below were done that day (see "Built" at the end, ADR-013 and PHASES "Phase 11"). *The rest of this paragraph is the plan as first written, when nothing was installed, downloaded or built.* Written 2026-11-30 from the owner's answers. Every licence below was read on 2026-11-30 from the Wikimedia Commons file page (the template and the stated source); **none has yet been checked against the museum or library that holds the original** (that is step 1). *Step 1 was done on 2026-11-30: see "Step 1 results" below. All four frames are downloaded from their holders and recorded.*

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

## Step 1 results (2026-11-30)

Full records, addresses and SHA-256 values are in `ASSETS.md` ("Gallery, PRD-006 step 1"). The files are in `gallery-originals/`, unchanged, kept locally and not committed (the owner's decision, 2026-12-01, for its 40 MB). Nothing is used by the studio.

| # | Result | What changed from the shortlist |
| --- | --- | --- |
| 1 Cameron, *Sir John Herschel* | **Downloaded** from the Metropolitan Museum of Art (1981.1229.18, carbon print, 2641 × 3303). The Met's record marks it public domain | **A different print of the same picture.** MoMA refuses automated requests and nothing read says it offers its image for reuse. Matched to the Commons copy by eye |
| 2 Muybridge, *The Horse in Motion* | **Downloaded** from the Library of Congress (LC-DIG-ppmsca-06607, master TIFF, 4352 × 2713). The catalogue record says "No known restrictions on publication" | The Library's scan is smaller than the Commons file (5694 × 3510), so that file is not this scan |
| 3 Hine, *Powerhouse Mechanic* | **Downloaded** from the J. Paul Getty Museum: *Mechanic and Steam Pump*, 1921, a period print in the familiar close crop (84.XM.967.13, 3331 × 4191). **CC0, stated in the image's own IIIF manifest** through the Getty's Open Content Program: the clearest rights statement of the four | **A different holder.** The Commons file is a scan of the George Eastman Museum's print (not the Brooklyn Museum's, as written above); both museums refuse automated requests. The Met marks its own two prints (*Steamfitter*) as not public domain, without a reason; that does not bind the Getty's print |
| 4 Lutterodt | **Downloaded:** *Five Men*, Lutterodt and Son Studio, ca. 1880–85, Ghana, from the Metropolitan Museum of Art (1999.184.1, 2084 × 3059). The Met's record marks it public domain | **Proposed in place of *King Taki II*,** for which no institutional record was found. Same studio, same Ghana tie, a holder's own rights statement, and three times the resolution |

**Frame 4: searched again for a Ghanaian photographer (the owner's request).** The Met's *Five Men*, by the Accra studio Lutterodt and Son, **is still the only work by a Ghanaian photographer found at a holder that states reuse terms and can be read.** The other leads, all in `ASSETS.md`: Frederick R. C. Lutterodt's Accra scenes at Museum Rietberg (no reuse terms published); a "C. L. Lutterodt" print in a Lisbon archive (taken in Angola, and the archive claims copyright); Neils Walwin Holm (no open holder found); *King Taki II* (still only a dealer's listing); NYPL, the Smithsonian's Elisofon Archives, the Basel Mission and the Wereldmuseum (unreachable, not open, or by permission). **Recommendation: *Five Men*, for the owner to confirm (open question 1).** What it loses against *King Taki II*: named sitters and the tie to Accra's king. The three fallbacks above are not needed.

**Frame 3 is settled** by the Getty's print, unless the owner prefers another Hine picture.

**Not established:** see `ASSETS.md`. In short: for frames 1, 2 and 4 the holders' own web pages could not be opened, so their rights statements come from catalogue records and the Met's API documentation (frame 3's comes from the Getty's manifest and programme page); a museum's "public domain" is a statement under United States law; the Lutterodts' death dates are still unknown.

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

## Built (2026-11-30, steps 2 to 5 in one pass at the owner's request)

The owner's instruction was to start the frames and add a declaration to the privacy and credits page, so the spike (step 2) was not reported separately: its questions are answered in ADR-013 with measurements.

| Step | What was built | Where |
| --- | --- | --- |
| 2 Spike | **Wall chosen: the front wall, centred, opposite the set.** **No re-bake needed:** the frames read the wall's own baked light, and a bake with them hung gave byte-identical lightmaps. Cost: 7 draw calls and 240 triangles when the wall is in view, about 23 MB of GPU memory once all four have been seen | ADR-013 |
| 3 Build | Four frames in date order with mats and engraved brass plaques (photographer, title, year); one list of works; pictures scaled down whole to WebP (258 kB in all) and loaded after the room; the declaration in "Privacy and credits" | `src/studio/gallery/`, `scripts/gallery-images.mjs`, `public/studio/gallery/`, `PrivacyNote.tsx` |
| 4 Interaction | A card for each work (click the picture in Studio view): the picture, what it shows, photographer, holder, accession number, licence as read, a link to the holder's page. The same four in a list in the Walk card, reachable by keyboard. A "Gallery" view. Flush to the wall: no collision proxy | `GalleryCard.tsx`, `StudioScene.tsx`, `shots.ts` |
| 5 Verify | 22 tests (sources, licences, checksums, size caps, placement, light, the view, one-file naming). Both moods, Low and Medium, walk coverage and the lap. ADR-013; PHASES, SPEC, README, RULES and ASSETS updated | `gallery.test.ts`, PHASES "Phase 11" |

**Different from the plan above.** (1) "Re-bake both moods" (step 3) was not needed and not done, for the reason in ADR-013 §6. (2) Frame 4 is the Met's *Five Men* (confirmed by the owner, 2026-12-01). (3) The pictures are not in `StaticBatch`'s merged meshes: each has its own texture and arrives after mount, so they are marked to stay out, as RULES 23b asks; the mouldings, mats and plaques are one mesh each. (4) Clicking a picture works in Studio view; while walking, the mouse is captured for looking, so the card is reached from the Walk card's list.

**Open questions, as they stand.** 1: *Five Men* is hung, and the owner confirmed it on 2026-12-01. 2: plaques carry the photographer, the title and the year; the Cameron title names its sitter. 3 (the owner's country) no longer bears on the choice, since the Lisk-Carew fallback is not used; it still bears on how a museum's United States public-domain statement applies, which the declaration says in general terms.

## The maker's portrait (added 2026-12-01 at the owner's request)

The owner asked for a fifth frame: themselves. They supplied a link to their own portrait and a longer biography to choose from, and asked for the picture to look old or to match the colours of the prints.

- **Hung:** last in the line, as "The Art of Becoming, 2020–present", with the owner's name on the plaque. 2020 is when the owner began exploring code (the owner's choice, 2026-12-01).
- **The picture:** shown whole, toned in sepia to match the prints beside it. The card and "Privacy and credits" say plainly that it is a present-day photograph, not a historical print, and that it was toned at the owner's request.
- **The card:** from the biography, a role line ("A linguist turned software engineer, and the maker of this studio"), five short rows (background, practice, interests, community, status) and one quotation. Left out: the curator's essay, the alternative title, the list of technologies and the place of origin, to keep the card the size of the others and to publish no more than the exhibit needs.
- **Rules:** this is an owner's exception to RULES 28h (a picture not from an institution, and toned) and to RULES 40 (the owner's own details, published by choice). Both rules now say so. Decision and safeguards: ADR-013 "Changed 2026-12-01".

**Answered by the owner, 2026-12-01.** (4) The portrait was commissioned and paid for by the owner; the studio's name is not remembered; "it's mine". The card says so, without a photographer's credit. (6) The plaque reads 2020–present, from when the owner began exploring code. (Also: `gallery-originals/` is not to be committed, for its size.)

(5) The selection from the biography is the one wanted, and every line of it is correct (the owner, 2026-12-01).

## The name: Sankofa (2026-12-01, the owner's choice)

The gallery is called **Sankofa**, with the line **"Looking back to see forward."** Sankofa is an Akan (Twi) word from Ghana, "go back and get it", from the proverb "it is not wrong to go back for that which you have forgotten". It names a wall that goes back to photography's early makers and ends with the person who built the studio. It shows on a brass title plate at the left end of the wall, as the Studio view's name, over the Walk card's list, and in "Privacy and credits". Sources (secondary) and the decision: ADR-013 "Named 2026-12-01".
