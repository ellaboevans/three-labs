# ADR-013 — The gallery: framed historical photographs on the front wall

Status: **Accepted** (built 2026-11-30 and 2026-12-01 at the owner's request; accepted by the owner on 2026-12-01, when they asked for "the accepted work" to be merged into `main`)

## Context

The owner asked for pictures by historical photographers, framed, on the studio's walls, with captions that give the photographers' names (PRD-006). Step 1 found four scans at the institutions that hold the prints and recorded them in `ASSETS.md`. On 2026-11-30 the owner asked for the frames to be built and for a declaration in "Privacy and credits".

These are the studio's first third-party pictures. Everything else in the room is drawn in code (RULES 3), so the questions are new: where they hang, how they are lit when the room's light is baked, what they cost, and how they are credited and, if ever needed, taken down.

## Decision

1. **Four works, in one list.** `src/studio/gallery/works.ts` is the only file that names the photographers, the pictures, their holders, licences and checksums. Emptying its list removes the frames, the plaques, the list in the Walk card and the section in "Privacy and credits". A test fails if another source file names them.
2. **The wall: the front wall, centred, opposite the set.** Measured against the candidates in PRD-006: the piers between the left wall's windows are 0.8 m wide, too narrow for a landscape picture and crowded by the road cases and a stand; the right wall's free bay holds the US flag. The front wall is 24 m of bare brick with clear floor in front, sits under a work light in Noir, is never behind a product in Camera view (the shooting camera always looks away from it), and is more than 10 m from both flags, so nothing hangs beside, over or in front of either (ADR-007 §8, ADR-008). The back wall's composition is untouched (SPEC §3).
3. **Hung in date order on one centre line** at 1.6 m, 0.34 m apart: Cameron 1867, Muybridge 1878, Lutterodt and Son ca. 1880–85, Hine 1921. Pictures are 0.62 to 0.70 m high: exhibition size, larger than the prints, and said so wherever they are credited.
4. **The pictures are the holders' files scaled down whole.** No crop, no retouching, no recolouring (`scripts/gallery-images.mjs`). WebP, at most 1536 px on the long side and 200 kB each (a test enforces both). They are fetched after the room is on screen; until one arrives its frame shows the mat's paper.
5. **Frames, mats and plaques are built in code:** a dark wooden moulding, a paper mat, and under each frame a brass plate engraved with the photographer's name over the picture's title and year. No glass, no transmission, no light of its own, nothing per frame. The plates share one small canvas texture and use the browser's serif face (no font file).
6. **Light is borrowed from the wall, not baked.** Every part of a frame reads the front wall's lightmap at the spot it hangs over (its second UV set is the wall's own). The frames are therefore lit exactly as the brick behind them in both moods, with no new chart in the atlas and no new light (RULES 25b). Their materials are marked `borrowsLight`, and the room bake leaves marked materials out as surfaces and as shadow casters. **The bake is the same with or without the gallery** (checked: see below), so hanging, moving or removing a frame needs no re-bake, and RULES 25a does not apply to it.
7. **Borrowed light has no direction**, so a moulding would be one flat colour. Each face of a moulding is given a fixed shade by the way it looks (front, top, sides, underside). It is a drawn shade, not computed light, and is the same in both moods.
8. **No collision proxy.** The deepest part stands 3.5 cm off the brick, inside the 0.25 m band the walls' proxies already cover and under the 10 cm step (RULES 25c).
9. **A "Gallery" view** is added to the Studio views: standing 4.8 m back (6.0 m for the fifth frame, then 7.2 m for the title plate, both 2026-12-01), facing the wall. Since 2026-12-01 it carries the gallery's name, "Sankofa"; its key stays `gallery`. No other named view sees the front wall. The view stays if the list is ever emptied, so a saved setup that names it still opens.
10. **Credit in three places.** The plaque (name, title, year). A card, opened by clicking a picture in Studio view or from a keyboard-reachable list in the Walk card: the picture with a description of what it shows, the photographer, holder, accession number, licence as the holder states it and where that was read, and a link to the holder's own page. And a section in the entry screen's "Privacy and credits" listing all four, with the declaration: reproductions, scaled and not otherwise changed, shown larger than the prints, not connected to or endorsed by the holders, and that a museum's public-domain statement is made under United States law.
11. **Not in the scene document, a share link, a Render or the analyser.** The gallery is part of the room. Nothing in `src/studio/render/` reaches it (RULES 28g; tested), and the shooting camera never sees the front wall.

## How the "no re-bake" claim was checked

`npm run bake` was run with the gallery hung (2026-11-30, Apple M3, 2048², 1024 samples, 15 s). Both lightmaps came out **byte for byte the same** as the committed ones (SHA-256 `cac4f4d7…` for Noir, `82738045…` for Daylight), with 135 shadow casters and 4,014 baked triangles, and `bakeMeta.ts` did not change. Report: `perf/gallery-2026-11-30-apple-m3/bake-report-with-gallery.json`.

## Cost (measured 2026-11-30, Apple M3, Medium, bottle, Noir; development build)

Same session, the gallery hung against the list emptied; the counters are exact. Files in `perf/gallery-2026-11-30-apple-m3/`.

| Scene | Draw calls | Triangles | GPU memory (allocation ledger) |
| --- | --- | --- | --- |
| Walk | 175 → 178 | 84,751 → 84,983 | 146.0 → 149.0 MB |
| Set | 158 → 158 | 76,131 → 76,131 | 147.0 → 150.0 MB |
| Shoot | 104 → 104 | 93,914 → 93,914 | 237.5 → 240.5 MB |
| Gallery (new scene: facing the wall) | 34 → 41 | 24,097 → 24,337 | 173.8 → 196.4 MB |

- Seven draw calls and 240 triangles when the wall is in view: one for the mouldings, one for the mats, one for the plates, four for the pictures. The Walk scene stands 0.7 m from the front wall, inside the frames' bounding sphere, so it draws the three merged meshes (3 calls) though it looks the other way.
- Memory: about 3 MB for the plates' texture once the frames have been drawn, and about 23 MB in all once all four pictures have been seen (they are sent to the GPU only when looked at). Inside the Medium budget (200 calls, 400k triangles, 300 MB). Transfer: 258 kB for the four files.
- Frame time: p50 16.7 ms and p99 16.8 ms in the Gallery scene, as in the others; vsync-limited, so it shows only that nothing got slower than a frame.
- Walk coverage: 0 uncovered of 419,531 points, and the scripted lap finished 37 of 37 steps with 0 overlapping frames, in both moods.

## Consequences

- The studio now ships four third-party pictures (and, since 2026-12-01, the owner's portrait). Their originals are kept on the machine that makes the served files and are not committed (the owner's decision, 2026-12-01: 40 MB); `gallery.test.ts` checks them where they are present and skips that check in a checkout without them. Their rights statements are the holders', read on 2026-11-30 from the holders' own records (`ASSETS.md`), and must be re-read if a picture is replaced.
- A new static thing that is deliberately outside the bake. If the frames ever get lights of their own (picture lights, as the flags have), that is a change to the bake and to this ADR.
- Up close the lettering on the plates depends on the system's serif face, so it differs a little between machines (RULES 29 is kept for geometry and light, not for that typeface; the equipment's lettering already does the same).
- The perf harness has a fifth scene, `gallery`. A default run takes one scene longer.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Give each frame its own chart in the lightmap and re-bake | A 3.5 cm frame's shadow is smaller than two lightmap texels (2 cm each), so the result would look the same; it would add a bake to every change of the list, and removing the gallery would need another |
| Light the frames with the mood's fill light, like other props | They would not follow the wall's light: bright frames on a dark wall in Noir |
| Picture lights over each frame | New baked light on a wall that has none; a re-bake; not asked for |
| The piers between the windows | 0.8 m wide: three portraits would fit small, the landscape card would not |
| Above the sofa in the lounge | Cannot be walked up to; plaques could not be read |
| One atlas texture for the four pictures | Saves three draw calls, but all four would load and stay in memory together, and one work could no longer be dropped by removing its entry |
| Glass over the pictures | Transmission in Studio view is what Phase 1 removed; reflections would need the room |

## Not checked

High and Cinema tiers; a production build; a screen smaller than 1280 × 800; the card with a screen reader (its roles, labels and focus were checked by reading them back, not by listening); the plates' lettering on Windows or Linux; colour against the holders' own web views; frame time beyond vsync (no uncapped pass was run).

## Open questions for the owner

1. ~~Is *Five Men* accepted as the fourth frame?~~ **Yes** (the owner, 2026-12-01).
2. Plaques carry the photographer, title and year. The title of the Cameron print names its sitter. *Not answered separately; accepted as built with the rest of the work on 2026-12-01.*

## Changed 2026-12-01: the maker's portrait (the owner's request)

The owner asked to be on the wall: their own portrait, a short biography to choose from, and the picture made to look old or to match the prints' colours.

1. **A fifth frame, last in the line** (dated 2020–present, from when the owner began exploring code, so date order puts it at the right-hand end; first written as 2026, the year it was hung, and changed at the owner's word the same day). The plaque reads the owner's name over "The Art of Becoming, 2020–present". The gallery is now 5.69 m wide; the Gallery view stands 6.0 m back so all five show in a 5:4 window.
2. **Two kinds of entry in the one list.** `kind: "historical"` carries a holder, an accession number, a licence as read and the holder's addresses. `kind: "maker"` carries none of those: it has a role line, the maker's own words, a quotation, a statement of what was done to the picture, and what is not known about it. The card and "Privacy and credits" are drawn from whichever the entry is.
3. **The portrait is toned, and says so.** Rule 28h forbids recolouring a historical picture, because that would misstate someone else's work. This is the owner's own picture and the owner asked for it, so it is the one exception, written into 28h. The safeguard is honesty: the medium reads "Photograph, toned in sepia"; the card and the declaration say "a present-day photograph, not a historical print" and that it was toned at the owner's request; the description for people who cannot see it says so too. Tests fail if any of those go, if a second picture is toned, or if the portrait claims a holder or a licence.
4. **The toning** (in `scripts/gallery-images.mjs`): grey, mid-tones lifted, a gentle contrast curve, mapped between a shadow brown and a paper cream sampled from the prints beside it, a soft vignette, seeded grain. Not cropped. A first version without the mid-tone lift left the face too dark in Noir at that end of the wall; it was looked at in both moods and lifted.
5. **Personal details.** The owner's name, face and chosen biography are now published by the studio: the owner's exception to RULES 40. They live in `works.ts` only. The address the picture came from carries account identifiers and is recorded nowhere.
6. **Credit:** a commissioned portrait the owner paid for; the studio's name is not remembered, so no photographer is credited (the owner's statement, `ASSETS.md`). The owner confirmed every line of the card on 2026-12-01.

**Cost with five frames** (2026-12-01, same machine and settings; `perf/gallery-2026-11-30-apple-m3/perf-gallery-five-frames*.json`). The Gallery scene is of a new picture, since the view moved back, so it was measured emptied and hung from the new place, minutes apart: **37 → 45 draw calls, 24,421 → 24,721 triangles, 145.8 → 174.5 MB** once all five pictures have been seen. The fifth frame itself is one draw call, 60 triangles and about 6 MB. Walk 178 calls and 85,041 triangles; Set 158 and 76,131; Shoot 104 and 93,914: unchanged except Walk's 58 triangles. Inside the Medium budget. Walk coverage: 0 uncovered of 420,586 points (Noir). The lightmaps were not re-baked and did not need to be: the frame uses the same borrowed light (the test that every gallery material is marked still passes).

**Not checked for this change:** Daylight's walk coverage and the scripted lap in either mood (no proxy or depth changed); High and Cinema; the card with a screen reader; a production build.

## Named 2026-12-01: Sankofa (the owner's choice)

The owner asked for a name for the gallery, "sensible, meaningful and rich", that says what it stands for. Four were offered (Sankofa, First Light, The Long Exposure, Lineage); the owner accepted the recommendation.

**The name: Sankofa. Its line: "Looking back to see forward."**

- **What the word means.** Sankofa is an Akan (Twi) word from Ghana, "go back and get it" (*san*, return; *ko*, go; *fa*, fetch). It comes from the proverb "Se wo were fi na wosankofa a yenkyi", usually given as "it is not wrong to go back for that which you have forgotten". Its Adinkra symbol is a bird whose feet face forward while its head turns back, carrying an egg.
  - **Sources, and how strong they are (RULES 38).** Read on 2026-12-01: [Wikipedia, "Sankofa"](https://en.wikipedia.org/wiki/Sankofa), and the [Africa Social Work and Development Network's glossary](https://africasocialwork.net/glossary/sankofa/). Both are secondary. They agree on the meaning, the proverb and the symbol; one gives "taboo" where the other gives "wrong", and the proverb's spelling varies between sources. Wikipedia cites W. Bruce Willis, *The Adinkra Dictionary* (1998), which was **not read**.
- **Why it fits.** The wall goes back to photography's early makers (Cameron, Muybridge, Lutterodt and Son of Accra, Hine) and ends with the owner's own frame, "The Art of Becoming, 2020–present": looking back to go forward is what the line of pictures does. It carries the studio's Ghana thread, beside the flag and the Accra studio, as an idea rather than another national symbol.
- **The word only, not the symbol.** No Adinkra symbol is drawn. If one is wanted, it is a sourced drawing recorded in `ASSETS.md`, like the coat of arms.
- **Not unique.** The name is widely used (films, schools, organisations). For a non-commercial studio that is fine; it does not make a brand.

**Where it shows.** All from one constant, `GALLERY_NAME` in `works.ts` (a test fails if another source file writes the name):

1. **A brass title plate at the left end of the line**, where a visitor starts: 48 × 12 cm on the pictures' centre line, 42 cm from the first frame, "SANKOFA" over "Looking back to see forward." It has the plaques' 4:1 proportion and is the first row of their shared texture, so it is part of the plaques' one mesh: **no new draw call, 2 more triangles, about 0.75 MB more texture** (one more 768 × 192 row with mipmaps). It borrows the wall's light like every gallery part; no re-bake.
2. **The Studio view's name** in the Walk card ("Sankofa" in place of "Gallery"; the key stays `gallery`, so saved setups and share links still open it). The line is 0.9 m wider with the plate, so the view stands 7.2 m back (z = 5.8) to keep everything in a 5:4 window (tested).
3. **Over the list in the Walk card**: "Sankofa · on the front wall", the line, and one sentence of meaning.
4. **In "Privacy and credits"**: the section is headed "Sankofa: the pictures on the wall" and opens with what the word means and why the wall carries it.

The whole line, title plate included, stays centred on the wall and more than 10 m from both flags (tested). Removing the works removes the plate with them.

**Measured** (2026-12-01, Apple M3, Medium, bottle, Noir, the four scenes; `perf/gallery-2026-11-30-apple-m3/perf-sankofa.json`): Walk 178 calls, 85,043 triangles, 150.5 MB; Set 158, 76,131, 151.5 MB; Shoot 104, 93,914, 242.0 MB; Gallery (from 7.2 m) 45 calls, 24,723 triangles, 203.2 MB. Against the five-frame run: the same draw calls everywhere, +2 triangles, +0.75 MB. Walk coverage 0 uncovered of 420,628 points. Looked at in both moods: the view, the plate close up, the plate beside the first frame, the Walk card, "Privacy and credits". 0 console errors; every request went to this site.

**Not checked:** Daylight's walk coverage and the scripted lap (no proxy or depth changed); High and Cinema; a screen reader reading "Sankofa" (it is a Twi word; screen readers will say it as English).
