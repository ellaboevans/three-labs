# Gallery evidence, 2026-11-30, Apple M3

For PHASES "Phase 11" and ADR-013. Development build (`next dev`), Chrome on the real GPU (ANGLE Metal, Apple M3). Nothing here is from software rendering.

| File | What it is |
| --- | --- |
| `perf-gallery-hung.json` | `npm run perf -- --scenes walk,set,shoot,gallery --pass vsync --no-ablations --tier medium --idle --headless --duration 5000`, with the gallery hung |
| `perf-gallery-emptied.json` | The same run with `GALLERY` in `gallery/works.ts` emptied for the run (then put back) |
| `perf-idle-pristine-ce15983.json` | `--scenes walk --idle` on the commit before this work, with the changes stashed: the idle reading in Studio view is not the gallery's |
| `bake-report-with-gallery.json` | `npm run bake` with the gallery hung: both lightmaps came out byte-identical to the committed ones |
| `shots/before-walls-*.jpg` | The candidate walls before anything was hung: left wall, front wall by the lounge, front wall centre, right wall by the side door |
| `shots/*-gallery-view.jpg` | The Gallery view, Noir and Daylight, Medium |
| `shots/noir-close-*.jpg`, `daylight-close-*.jpg`, `daylight-plaque.jpg`, `noir-oblique.jpg`, `daylight-eye-height.jpg` | Close views, a plaque, the wall from the side, a picture from 0.8 m at eye height |
| `shots/noir-low-tier.jpg` | The Gallery view on Low |
| `shots/card-from-click.jpg`, `card-from-list.jpg`, `walk-card-list.jpg` | The card after clicking a picture; after choosing a work in the Walk card; the Walk card's list |
| `shots/noir-gallery-view-after-card.jpg` | The studio after the card is closed with Escape |
| `shots/privacy-gallery-section.jpg` | "Privacy and credits" on the entry screen, at the gallery's section |
| `shots/flags-both-moods.jpg` | Both flags, straight on, in both moods, after the change (the lightmaps did not change) |

Screenshots are 1280 × 800 at pixel ratio 1, saved as JPEG.

## Added 2026-12-01: the fifth frame (the maker's portrait)

| File | What it is |
| --- | --- |
| `perf-gallery-five-frames.json` | The four scenes with five frames hung |
| `perf-gallery-emptied-new-view.json`, `perf-gallery-five-frames-alone.json` | The Gallery scene alone from its new place (6 m back), list emptied and hung, minutes apart |
| `shots/five-noir-gallery-view.jpg`, `five-noir-close-maker.jpg`, `five-noir-maker-plaque.jpg`, `five-noir-low-tier.jpg` | The five frames in Noir with the final toning: the view, the portrait beside the Hine, its plaque, Low tier |
| `shots/five-daylight-gallery-view.jpg`, `five-daylight-close-maker.jpg` | The same in Daylight, final toning |
| `shots/five-maker-card.jpg`, `five-privacy-maker-paragraph.jpg` | The portrait's card (clicked on the wall); its paragraph in "Privacy and credits" |

## Added 2026-12-01: dialog motion, and the plaque's new date

| File | What it is |
| --- | --- |
| `dialog-motion-frames.json` | Every dialog (Privacy and credits twice, Briefs, Journal, the gallery card, the picture editor, Render, Review), sampled every frame from the click to settled and from closing to gone; and Briefs with the studio's "Reduce motion" on, Privacy and credits with the system's reduced motion |
| `shots/dialog-motion-render-open-settled-closing.jpg` | The Render dialog 90 ms into opening, settled, and 90 ms into closing |
| `shots/five-daylight-maker-plaque-2020.jpg` | The portrait's plaque with "2020–present" |

## Added 2026-12-01: the name, Sankofa

| File | What it is |
| --- | --- |
| `perf-sankofa.json` | The four scenes with the title plate hung and the view at 7.2 m |
| `shots/sankofa-noir-view.jpg`, `sankofa-daylight-view.jpg` | The Sankofa view in both moods: the title plate, then the five frames |
| `shots/sankofa-daylight-title-plate.jpg`, `sankofa-noir-title-and-first-frame.jpg` | The title plate close up; the plate beside the Cameron |
| `shots/sankofa-walk-card.jpg`, `sankofa-privacy-section.jpg` | The Walk card's list under the name; the section in "Privacy and credits" |
