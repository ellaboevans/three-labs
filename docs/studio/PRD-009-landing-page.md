# PRD-009: The landing page (design of the sections)

Status: **Proposed.** Designed 2026-12-03 at the owner's request, after the rules in `LANDING.md` and the placeholder at `/` (commit `005a4ae`). Nothing in this file is built. **Decided by the owner on 2026-12-03:** the name on the page is **Big Studio**, and the preview goes with **option A** (a still plus a recorded clip; the embedded copy stays a later, measured spike). The copy is a draft for the owner to approve or rewrite; every line names the document that backs it, and a line with no source does not go on the page (LANDING L2).

## What the page is for

It introduces the studio and sends the visitor to `/studio`. It does not sell (LANDING D3): no pricing, testimonials, logo wall or countdown. One primary action, "Open the studio", with the same label and target everywhere. The reference (Hushio) gave the structure: plain nav, hero with one button, a product visual, anchor tabs into feature blocks, a privacy block, an honest FAQ, a closing bar.

## The sections, top to bottom

Every section is a server component with no client JavaScript, except the live preview (section 2), which loads on request (LANDING P1).

| # | Section | Draft copy | Backed by | Visual |
| --- | --- | --- | --- | --- |
| 1 | **Nav and hero** (the placeholder, kept) | "A photo studio in your browser." / "Light a product, move the camera, and take the picture." / small print: no account, nothing uploaded, desktop only | RULES 2 and README 1a (no accounts, desktop only) | none of its own |
| 2 | **The preview** | "Try it here." / button "Start the preview" / a line saying it opens the same studio on this computer | decision of 2026-12-03; see "The live preview" below | a still image of the studio holds the box (no layout shift) until the button is pressed |
| 3 | **Anchor tabs** (links, not scripts): Product, Light, Camera, Video, Look around | the tab names only | n/a | none |
| 4a | **Product** | "Bring a product. Or use ours." / A bottle, a watch and a ring are ready. Bring a cut-out PNG or your own 3D model. | `PRD-005` (presets; Card, Revolve, Relief, Import); presets named in `catalog.ts` | the three presets, shot in the studio |
| 4b | **Light** | "Place the light. See where it falls." / Softboxes and a spotlight you move by hand, in a dark or a bright room. | `README` 1a (Noir and Daylight; lighting) | the same product in Noir and in Daylight |
| 4c | **Camera** | "Pick the shot. Press the shutter." / Six shots, depth of field and a viewfinder; take a PNG when it looks right. | `src/studio/shots.ts` (Hero 3/4, Front, Low hero, High 45°, Label macro, Overhead); `README` 2 | one frame per shot, or the viewfinder |
| 4d | **Video** | "Turn it. Cut it." / Record a turntable, camera moves or your own moves, then trim, add music and titles. Every frame is drawn on your computer. | `PRD-007`, `PRD-008`, `ADR-014`, `ADR-015` | the editor window, and one clip |
| 4e | **Look around** | "Walk in. Take your time." / Walk the studio in first person, try optional briefs with no way to fail, and see four framed historical photographs. | `PRD-003` (no failure states), `ADR-005`, `PRD-006` and `ADR-013` (Sankofa) | the gallery wall with its plaques |
| 5 | **Privacy** | "No account. Nothing uploaded." / What stays on the device, and what a share link carries (the setup, never pictures or models). | RULES 2; `ADR-004` "Share links as built" | none (text) |
| 6 | **What it does not do** | "The honest limits." Desktop only; a recording has no sound until the editor adds music; one picture cannot become a full 3D object (Relief holds to about 25° off-axis); no model is generated from a picture. | `PRD-005` (ladder, "Generated: not planned"); `PRD-007` (no sound); README 1a | none |
| 7 | **FAQ** (native `<details>`, no script, no animation) | about eight questions, see below | each answer cites its document | none |
| 8 | **Closing bar and footer** | "Open the studio" repeated once; a footer with "Privacy and credits" | `ASSETS.md` for the credits | none |

### FAQ drafts (each answer needs its source before it is written)

1. Does it upload my pictures? No. (RULES 2.)
2. Does it work on a phone? No; desktop only. (README 1a.)
3. Which browsers? **Not yet answerable.** The studio is tested in Chrome on an Apple M3; Safari and Firefox were never checked (`PHASES.md`, `ADR-015` "Not checked"). The answer says exactly that, or waits for a check.
4. Can I use my own product? Yes: a cut-out PNG (flat or round things work best) or a 3D model; it stays on this computer. (`PRD-005`.)
5. How long does a video take? Only a measured, dated figure goes here: a 12 s, 1080p turntable took 9.2 s on an Apple M3 (`PRD-007` "Built"). Other computers are unmeasured, and the answer says so.
6. Is the watch a real brand's? A fan tribute, unofficial, not affiliated (README 1a, "Watch credit").
7. Where do the photographs come from? Each from the institution that holds the print, credited (`PRD-006`, `ASSETS.md`).
8. Is it free? **Unknown. Needs the owner's answer.** It is a portfolio piece (README 1a); the page says nothing about price until decided.

## The live preview (the owner chose a live preview, 2026-12-03)

The studio is mounted in `/studio`'s layout as a full-screen app with its own dock and state (`StudioShell`, `ADR-015`). A second copy inside the landing page would carry the whole 3D cost (the Medium tier uses about 140 to 250 MB of GPU memory, `README` 2) and would clash with the real studio when the visitor then opens it. So the preview is a **spike first**, in the project's usual way:

| Option | What it is | Cost | Risk |
| --- | --- | --- | --- |
| A. Stage 1 (recommended): a still plus a recorded clip | A still image holds the box; a short MP4 made by the studio's own recorder plays on request. | Small. No 3D on the page. | Not live. |
| B. A bounded copy of the scene, no dock | A new "embed" mode of the scene on the turntable, orbit only, started by a button. | Medium to large: a new mode in a 2,300-line `StudioScene.tsx`, plus a memory and load measurement on a real GPU. | Memory, a second WebGL context, and two copies at once if the visitor opens the studio. |
| C. The button leads into the real studio | "Start the preview" is the same as "Open the studio". | None. | It is not a preview. |

Decided (2026-12-03): ship A with the sections, and run B as a measured spike before deciding. If B's numbers fit LANDING P1/P2, replace the clip with it. This keeps the page honest and light while the decision waits for numbers.

## Pictures and clips to capture (all made by the studio itself, LANDING L3)

Each is captured on the real GPU, recorded in `ASSETS.md`, and has fixed width and height in the page (S1). Nothing comes from the reference site.

1. Hero still: the bottle on the turntable, Noir, Hero 3/4 shot.
2. The three presets, one each.
3. The same product in Noir and in Daylight, same shot.
4. The six camera shots, or a contact sheet of them.
5. The video editor with a clip on the timeline (a screenshot of the real page).
6. A short turntable clip (6 to 8 s, 1080p, looped), for option A.
7. The gallery wall with its plaques, from the Sankofa shot.

Stills as WebP or AVIF with a JPEG fallback only if a browser needs it; clips as H.264 MP4 with a poster; neither autoplays for visitors with reduced motion.

## Brand name: decided, Big Studio (2026-12-03)

The page and `LANDING.md` say "Big Studio", the project's working name in the docs. The studio's own sign reads **"SMALL GOD'S STUDIO"** (owner's decision, 2026-11-28, README 1a), and the bottle label brand is "AURÉ" (made up). The owner chose **Big Studio** for the landing page, the page title and the favicon. The sign in the 3D room and the bottle's label are unchanged (they belong to the scene, not the site). The studio route's title still reads "Photo studio · Three Lab" and is to be renamed in step 1.

## Build steps (each ends with the gates in `LANDING.md` section 4)

1. **Name, tokens and the section shell.** Decide the name; add the section layout (1220 px column, 20 px gutter), the anchor tabs and the closing bar, with the existing copy. Gates.
2. **Capture the pictures and clips** (list above) with a capture script, record them in `ASSETS.md`.
3. **Sections 4a to 4e** with their stills, one section per change. Gates after each.
4. **Privacy, limits and FAQ**, with each answer's source cited in a table in the change. Break-it gate with worst-case text lengths and 200% zoom.
5. **The preview, stage 1** (still plus clip). Then the **embed spike** (option B) measured on a real GPU; decide on its numbers.
6. **A "Privacy and credits" page or section**, taken from `ASSETS.md`.
7. **Real-phone check** (M6) and a production build measurement, once the dev server is stopped.

One short prompt per step, in the form: "Landing step N. Read `docs/studio/LANDING.md` and `PRD-009`. Do only that step. Report done and verified, done but not verified, and not done. Do not commit."

## Open questions for the owner

1. ~~The name~~ Decided: Big Studio.
2. ~~The preview~~ Decided: option A now; B stays a later spike.
3. **Is it free**, and may the page say so? Until answered, it says nothing about price.
4. ~~Light or dark~~ Decided (2026-12-03): the redesigned page stays as built, Noir by default and Daylight when the system asks for a light page. The owner accepted it ("What we have is okay") after asking for a more modern, sleek, lively look; the redesign is recorded in `LANDING.md`.
5. **Which browsers** may the page name? Only Chrome on one Apple M3 has been tested.
