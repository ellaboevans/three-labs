# Landing page and the studio as the main app: rules

Status: **Rules proposed, nothing built.** Asked for by the owner on 2026-12-03. The owner's answers that day: the studio becomes the main application; the older 3D experiments are removed from the site; the landing page only introduces the studio and does not sell it; the "Toasts and type" work (ADR-017) is accepted and committed first (it is: commit `3295523`).

This file holds the rules every landing-page change is judged against. They come from three places: the owner's brief, the reference site's structure, and the polish skills the owner pointed to. The owner will add a skill of their own; where it differs from this file, the owner's skill wins and this file is updated.

## 1. Decisions

| # | Decision | Source |
| --- | --- | --- |
| D1 | The studio is the main application. `/` becomes the studio's landing page; the studio stays at `/studio`, the editor at `/studio/edit`. | Owner, 2026-12-03 |
| D2 | `/data-viz`, `/physical-ui`, `/shader-lab`, `/viewer` and the current `/` are removed from the site, with the code only they use. | Owner, 2026-12-03 |
| D3 | The landing page introduces; it does not sell. No pricing, no testimonials, no logo wall, no countdowns. One call to action: open the studio. | Owner, 2026-12-03 |
| D4 | Everything the existing rules say still holds: Geist and Geist Mono only (RULES 16c), Phosphor icons only through `src/components/ui/icons.ts` (16a), shadcn/ui first and no CSS modules (16b), everything stays on the device (RULES 2), no invented numbers. | RULES |

## 2. What we take from the reference site (Hushio)

Read on 2026-12-03 from its public page and CSS. **What was not seen:** no screenshot, so nothing about how it looks in motion or how the illustrations are drawn; and its type scale and spacing scale were not extracted.

**Take (structure and method):**

- Section order: skip link, plain nav (a few text links and one primary button), hero (one headline, one subhead line, one primary button, a small line under it), a product screenshot, a row of anchor tabs for the features, feature blocks, a privacy block, an honest FAQ, a three-column footer, a closing bar that repeats the one call to action.
- Copy voice: short, two-beat statements ending in a full stop ("Press play. Everything else stays out of the way."). Then one plain sentence and three short bullets. Nothing vague.
- Product visuals are real states of the product, with concrete figures, not abstract shapes. For us that means real studio renders, the real editor, real measured numbers.
- Honest FAQ, including limits. Privacy stated as a fact ("No account. Your music stays on your device." becomes our own statement of what stays on the device).
- A single primary action repeated in the nav, the hero and the closing bar.
- Motion tokens: a strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)` as the default curve, a drawer curve `cubic-bezier(0.32, 0.72, 0, 1)`, and 160 to 360 ms transitions on `transform` and `opacity` only. (These match the polish skills, so we use them.)
- Content column about 1220 px wide with at least a 20 px side gutter.

**Do not take:** its fonts (Instrument Sans, Inter, Manrope: RULES 16c says Geist only), its colours (warm paper and an ember accent: the studio uses its own theme in `theme.ts`), its illustrations, its name, its copy. The page is inspired by it, never a copy.

## 3. The rules

Each rule is checkable. "Checked how" says what counts as proof.

### Layout and content

| # | Rule | Checked how |
| --- | --- | --- |
| L1 | One page, one job: introduce the studio and send the visitor to `/studio`. One primary button, the same label and target everywhere. | Read the page; count primary buttons per viewport. |
| L2 | Every claim has a source in this repository: a measured number in `docs/studio/perf/` or an ADR. No figure is typed from memory. If it is not measured, the page does not say it. | Each number on the page maps to a file path in a table in the PR. |
| L3 | Every screenshot and clip on the page is made by the studio itself, from our own scenes and our own licensed assets (RULES 38/39). Nothing from the reference site. | `ASSETS.md` lists every image used. |
| L4 | The page says what it does not do (no account, nothing uploaded, no sound in recordings, needs a desktop browser with WebGL2) in the same size and tone as what it does. | Read the FAQ. |
| L5 | A skip link is the first focusable element. One `h1`. Headings in order. | Keyboard pass and an outline check. |

### Layout stability (from the "fix layout shift" skill)

| # | Rule | Checked how |
| --- | --- | --- |
| S1 | The final size of every element is known before its content arrives: images and video have width and height or an aspect ratio; the studio preview has a reserved box. | Load with the cache off and the network throttled; no element moves. |
| S2 | Fonts are loaded through `next/font` with a size-matched fallback, so the swap moves nothing. Numbers that change use `tabular-nums`. | The same throttled load, with the layout-shift regions overlay on. |
| S3 | No fix hides, fades or delays content to mask a shift. A fade on content that moves is a slower jump. | Review of the diff. |
| S4 | Checked at 390 px and 1440 px wide, throttled, cache off, and after interaction (opening the FAQ, switching a feature tab), not only on load. | A written pass, with the result for each width. |

### Worst-case data (from the "break UI" skill)

| # | Rule | Checked how |
| --- | --- | --- |
| B1 | Every text container survives the longest realistic string, a missing optional field, and zero or one item. Flex children that hold text have `min-width: 0`; fixed-size boxes have `flex-shrink: 0`; counts use `Intl.PluralRules` and `Intl.NumberFormat`. | A dev-only "Demo data / Worst case" switch on the components that render data (the FAQ list, feature tabs, the footer). It is never shipped. |
| B2 | Checked at 320 px, at the widest layout, with the browser zoom at 200%, and in both themes. | A written pass. |
| B3 | Truncated text can be read in full somewhere. Numbers and dates are never truncated. | Review. |

### Phones and touch (from the "mobile native" skill)

| # | Rule | Checked how |
| --- | --- | --- |
| M1 | Every `:hover` style sits inside `@media (hover: hover) and (pointer: fine)`. Touch gets its feedback from `:active`. | Search the CSS for ungated hover. |
| M2 | `html { -webkit-tap-highlight-color: transparent }`, `touch-action: manipulation` on buttons and links, and `user-select: none` on controls only, never on `body`. | Search. |
| M3 | Heights use `dvh` for the shell and `svh` for the hero, never `100vh`. Inputs are at least 16 px. Zoom is never disabled. | Search and a phone check. |
| M4 | `viewport-fit=cover` with `env(safe-area-inset-*)` on anything fixed to an edge. `theme-color` for light and dark, through Next's `viewport` export. | Read the layout file. |
| M5 | The studio itself is a desktop tool (the landing page says so, rather than hiding it). A visitor on a phone sees the same page, with the call to action explaining that the studio needs a desktop browser. | Read the page at phone width. |
| M6 | Nothing is declared fixed for phones from browser emulation. A fix checked only in emulation is listed as "needs a real phone". | The report states which were verified on a real device. |

### Motion (from the "review animations" and "design engineering" skills)

| # | Rule | Checked how |
| --- | --- | --- |
| A1 | Every animation answers "why does this animate?": feedback, state change, spatial continuity, explanation, or preventing a jarring change. "It looks good" is not enough. | Each animation has a one-line reason in the review. |
| A2 | Nothing animates when a keyboard shortcut triggers it, or on something used many times a day. | Review. |
| A3 | Easing is `cubic-bezier(0.23, 1, 0.32, 1)` (UI), `cubic-bezier(0.77, 0, 0.175, 1)` (movement across the screen) or `cubic-bezier(0.32, 0.72, 0, 1)` (drawers). Never `ease-in` on UI. | Search the CSS. |
| A4 | Durations: press 100 to 160 ms, tooltip 125 to 200 ms, dropdown 150 to 250 ms, dialog or drawer 200 to 500 ms. Other UI stays under 300 ms. Exits are faster than entrances. | Search. |
| A5 | Never `scale(0)`: start from `scale(0.95)` with `opacity: 0`. Popovers grow from their trigger; dialogs stay centred. Buttons press to `scale(0.97)`. | Review. |
| A6 | Only `transform` and `opacity` are animated, with `clip-path` and a measured-height accordion as the exceptions. Never `transition: all`. | Search. |
| A7 | Repeated or interruptible things use transitions, not keyframes. Group entrances stagger by 30 to 80 ms, non-uniformly, and never block interaction. | Review. |
| A8 | `prefers-reduced-motion` keeps fades and removes movement. The landing page's studio preview does not autoplay anything heavy for those visitors. | Toggle the setting and look. |
| A9 | The tooltip rule: a short delay before the first tooltip, none for the next one while one is open. | Hover pass. |
| A10 | Motion matches the studio's mood: crisp and calm, not playful. A bounce is used only for a drag. | Review. |

### Studio-specific limits

| # | Rule | Checked how |
| --- | --- | --- |
| P1 | The landing page loads no three.js, no depth model, no encoder (RULES 23, 28i). The live studio preview (decided by the owner on 2026-12-03) loads only after the visitor presses a button on it, never on first load, and never for a visitor without WebGL2 or with reduced motion unless they ask. Until then a still image of the same shot holds its reserved box (S1). | Network panel on first load; bundle size noted. |
| P2 | At rest the page draws nothing continuously (the studio rule that an idle scene costs no frames also applies to the page). | Performance trace at rest. |
| P3 | Real GPU only for any performance claim made on the page (RULES). | The claim cites a file in `perf/`. |

## 4. Process: every page change goes through these gates, in this order

1. **Break it** (B1 to B3): worst-case data and widths.
2. **Layout shift** (S1 to S4): throttled, cold, two widths, and after interaction.
3. **Phones** (M1 to M6): code checks, then a real phone.
4. **Animations** (A1 to A10): a Before, After, Why table, ending in Approve or Block.
5. **Design engineering** pass: press states, tooltip timing, alignment.
6. The owner's own skill, when added.

The result of each gate is written down as verified, done but not verified, or not done, as for every other phase.

## 4a. Gate results

### Placeholder page (`/`), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Break it (B1 to B3) | Verified after one fix | No data to stress. At 195 px wide (a 390 px phone at 200% zoom) the page was 12 px too wide: the headline's last word and the button row overflowed. Fixed (smaller headline on narrow screens, anywhere-breaking, less button padding). No horizontal overflow at 195, 320, 390 or 1440 px. The wordmark truncates to an ellipsis at 195 px by design; the full name is in the footer. |
| Layout shift (S1 to S4) | Verified, with limits | Slow 4G, cache off, 4x CPU slowdown on phone widths, Layout Instability API: CLS 0, no shifts, at 1440, 390, 320 and 195 px. Dev server, not a production build. No interaction on the page to shift. No videos (the skill's script needs `playwright-core`, not installed). |
| Phones (M1 to M6) | Code and screenshots only | Hover is inside `@media (hover: hover)`; no inputs; `svh`, not `100vh`; `viewport-fit=cover`; light and dark `theme-color`; zoom on. Not tried on a real phone (M6 open). Safe-area padding is in the code and not seen on a notch. |
| Animations (A1 to A10) | Approve | The only motion is the button press: named properties, 150 ms, `cubic-bezier(0.23, 1, 0.32, 1)`, scale 0.97, left out for reduced motion. |
| Design engineering | Done by reading | Press state added. |

### Product section (PRD-009 4a), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Break it | Verified | No horizontal overflow at 195, 320, 390 or 1440 px (the swipe row scrolls by design). The Watch's credit line is three lines long and wraps inside its card. One bug found and fixed from a screenshot: on a phone the first card sat flush with the screen edge instead of the 20 px gutter (snap alignment ignored the row's padding; fixed with scroll padding). |
| Layout shift | Verified, with limits | Slow 4G, cache off, 4x CPU on phone widths, scrolling through the page so the lazy images load: CLS 0, no shifts, 3 of 3 images loaded, at all four widths. Every image has its width and height. Dev server, not a production build. |
| Phones | Code and screenshots only | Hover is Button's, gated. The swipe row uses native scrolling with snap, `overscroll-x-contain`. Not tried on a real phone (M6 open). |
| Keyboard | Fixed, not tested by hand | The swipe row had nothing focusable in it, so a keyboard could not scroll it; it now takes focus and has a name. A real keyboard pass was not done. |
| Animations | Approve | None added. |
| Content | Sourced | Presets, ways to bring a product, and Relief's "asks before downloading" come from PRD-005 and the product catalogue. The Watch's credit is the studio's own `WATCH_TRIBUTE_CREDIT`, imported, not retyped. A test checks that the page's picture list matches the capture manifest and that no landing component names the watch's maker. |

**Product descriptions (owner's request, 2026-12-03):** the Bottle and the Jewellery now have a line under them, as the Watch has its credit. Bottle: "A glass bottle with a made-up label. Change its height, shoulder, liquid and glass tint." Jewellery: "A ring in gold, platinum or rose metal, with a diamond, ruby, emerald or sapphire." Sources: the studio's Product card, `catalog.ts` (`RING_METALS`, `GEMS`, the bottle parameters) and README 1a (the label is made up).

### Light section (PRD-009 4b), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Content | Sourced | Six setups, the key, fill and rim lights with shape, power, colour temperature, size and height, and "ask the photographer to move the key light (one undo step)" are read from the studio's own Lighting card; the two moods from README 1a and ADR-002. The two pictures are Studio view in each mood (`room-noir`, `room-daylight`). |
| Break it | Verified | No new overflow at 195, 320, 390 or 1440 px. |
| Layout shift | Verified, with limits | Slow 4G, cache off, 4x CPU on phone widths, scrolling through: CLS 0, 5 of 5 images loaded, at all four widths. Dev server, not a production build. |
| Animations | Approve | None added. |
| Phones | Code and screenshots only | Two pictures stack on a phone and sit side by side from 768 px. Not tried on a real phone (M6 open). |

### Camera section (PRD-009 4c), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Content | Sourced | The six shots from `src/studio/shots.ts`; exposure, focal length and aperture, the four frame shapes and the quality names from the Camera card; "Capture PNG saves a PNG". One draft line was reworded after a check: "Cinema takes longer and looks best" had no source for stills; ADR-009 supports "the highest setting", so that is what it says. The Render (path traced) button is left out on purpose: its limits are not yet summed up in a line the page can stand behind. |
| Break it | Verified | No new overflow at 195, 320, 390 or 1440 px. The six shots are a 2-column grid on a phone and 3 columns from 640 px, so nothing needs a swipe. |
| Layout shift | Verified, with limits | Slow 4G, cache off, 4x CPU on phone widths, scrolling through: CLS 0, 11 of 11 images loaded, at all four widths. Dev server, not a production build. |
| Animations | Approve | None added. |
| Looked at | Yes | Desktop (light) and phone (dark) screenshots of the section; the six pictures are distinct and match their captions. |

### Video section (PRD-009 4d), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Content | Sourced, with one limit | Three ways to record (Turntable, Camera move, My moves), the sizes, frame rates, MP4 with no sound, "every frame drawn, none dropped, may take longer than it lasts": the Video dialog, PRD-007, ADR-014. The editor line (trim, split, reorder, titles, transitions, effects, filters, a song with fades, MP4 export): PRD-008, ADR-015. **1440p is offered but was never recorded end to end (PRD-007 "Built"); 4K was recorded once at 6 s; 60 fps only at 1080p.** The page says "where your browser can make it" and promises nothing more. |
| The clip | Verified | A native `<video>` with `preload="none"`, a poster, controls, no autoplay. Measured in Chrome: **0 requests for the clip on load and after scrolling to it**; after `play()` with a user gesture, one request (`bytes=0-`), 1920 x 1080 H.264 decodes, time advances and it loops past 6 s. A test checks the file, hash, 1920 x 1080, H.264, no audio and 6 s against the capture manifest. **Not confirmed: that a synthetic mouse click on the player starts it** (headless Chrome did not toggle play from one); it needs a hand check in a normal browser. Safari and Firefox were never tried. |
| Break it | Verified | No new overflow at 195, 320, 390 or 1440 px. The clip and the editor picture are side by side from 1024 px and stacked below. |
| Layout shift | Verified, with limits | Slow 4G, cache off, 4x CPU on phone widths, scrolling through: CLS 0, 12 of 12 images loaded, at all four widths. The video's box is reserved (`aspect-video`, width and height set). Dev server, not a production build. |
| Animations | Approve | None added; no autoplay (A8). |
| Looked at | Yes | Desktop (dark) and phone (light) screenshots of the section. The editor picture is small enough that its labels cannot be read on the page; it shows the editor's shape, and the line under it says what it is. |

### The video player (owner's request), 2026-12-03

The native `<video controls>` in the Video section is replaced by the page's own player, opened in a dialog. **Built:** `VideoDialog.tsx` (the poster in its frame, a play button and the length; pressing it opens a shadcn Dialog), `MediaPlayer.tsx` (the player) and `playback.ts` (time formatting, keys and speeds, tested in `src/studio/landing/playback.test.ts`). Controls: play and pause (also a click on the picture), a scrubber that shows how much has loaded and the time under the pointer, the time, "No sound" in place of a volume control because the clip has none (L4; a clip with sound gets mute and a volume slider), speed (0.25× to 2×), loop, picture in picture where the browser has it, full screen (also a double-click), frame by frame when paused (`,` and `.`, at the clip's 30 fps), YouTube's keys, a list of the keys, and loading and error states with a retry. The controls fade while the clip plays and the pointer rests; they come back on movement, a key or keyboard focus.

**Rules kept:** P1, because the player and its `<video>` mount only while the dialog is open, and closing it empties the element, which stops the download and frees the decoder. P2, because the playhead, the loaded bar and the time are written to the DOM from one `requestAnimationFrame` loop that runs only while playing (no React render per frame). A8, because it plays only when opened. A3 to A6 (easing, durations, scale from 0.95, transform and opacity only, reduced motion keeps the fades). 16a (four Speaker icons and Repeat added to `icons.ts`) and 16b (Dialog, DropdownMenu, Popover, Tooltip, Slider and Button from `src/components/ui`). The scrubber is a hand-built `role="slider"`, as the editor's timeline is, because shadcn's Slider re-renders to move and shows no loaded range. `DialogContent` gained an `overlayClassName` prop, used here for a darker backdrop.

**Two Chrome findings, worked around:** a `<video>` without `controls` reports `tabIndex` 0 but cannot take focus, so the dialog's focus trap wrapped Tab to it and got stuck (fixed with `tabIndex={-1}`). Also, the trap pulls focus back to the dialog when a node inside it is removed while focus is between two controls, which tooltips opening and closing did. So the player's tooltips go in a layer outside the dialog (inside the player in full screen) and open on hover only.

| Check | Result | How |
| --- | --- | --- |
| Interactions, with real input | Verified | Chrome (installed, headless), development server: 0 requests for the clip before opening and 1 after. It plays on opening and the player has focus. K pauses; Home then `.` `.` lands at 0.083 s (2.5 frames) and `,` at 0.05 s; 5 jumps to 3 s; `>` sets 1.5×; the menu sets 0.5×; a mouse drag on the scrubber from 25% to 75% lands at 4.5 s; with loop off it ends and offers Play again, which replays; F enters and leaves full screen with the dialog still open. Escape closes the dialog (after any open layer), the `<video>` is gone and focus is back on the trigger. It reopens and plays. Tab cycles through all controls 40 times with no drop. Controls hide after 2.5 s at rest while playing. No console errors or warnings, in dark and light. |
| Not done | Open | Safari and Firefox (fastSeek, webkit full screen, no picture in picture in Firefox); a real screen reader; a production build; the size the player adds to the page's script (it loads with the page, not on demand); a real phone. |

### Privacy and "What it won't do" sections (PRD-009 5 and 6), 2026-12-03

| Gate | Result | What it rests on |
| --- | --- | --- |
| Content | Sourced | Privacy: RULES 2; the Product card's own words ("Pictures and models you bring stay on this device"); ADR-004 (autosave on this device; the share link's fragment, which a browser does not send to any server, never a picture or a model); PRD-007 V6; and Relief's own prompt ("from this studio's own server… Your picture is not sent anywhere"). Limits: desktop only (README 1a, RULES 5); Card, Revolve and Relief and "about 25° off-axis, no back" (PRD-005, the catalogue); no automatic cut-out (README 1a, ADR-006); the editor takes studio recordings (RULES 28j, PRD-008 E2); where it was tested (PHASES, ADR-015 "Not checked"). |
| The privacy claim, measured | Verified, with limits | In Chrome, with the cache off, on the development server: the landing page made 35 requests and the studio (opened, in Camera view, one "Capture PNG") 65, **every one to the page's own origin and none other than GET**. Not measured: a production build, the Relief download, a video recording, a share link being made, other browsers. The page tells the visitor to check the network panel themselves, which is RULES 2's own words. |
| A test failed and was right | Fixed | The brand test (`workstation.test.ts`) rejected "MacBook" in my copy and in a comment: only `brands.ts` may name real equipment (RULES 10), though "Apple M3" for a measured machine is allowed. The copy now says "Apple M3 laptop". |
| Break it | Verified | No new overflow at 195, 320, 390 or 1440 px. Two columns from 640 px, one below. |
| Layout shift | Verified, with limits | CLS 0 at all four widths, 12 of 12 images, throttled and cold; dev server. These sections are text only. |
| Animations | Approve | None added. |
| Looked at | Yes | Desktop (dark) and phone (light) screenshots of both sections. |

### The redesign (the owner asked for a more modern, sleek, minimal and livelier page), 2026-12-03

Research (generic searches, nothing about the project sent): bento grids for feature sections, restrained scroll reveals that clarify rather than decorate, screenshot-led product pages, one hero object with deliberate lighting on a minimal ground, and the cautions against parallax and autoplaying video. The owner then shared a reference hero (a third-party company's design): centred and symmetric, a very large tightly tracked headline, soft pill buttons, one floating object, small tracked-caps labels. Only layout ideas were taken (the centred hero, the pill buttons with a soft shadow, the eyebrow labels); none of its art, wordmark or words, and not its logo strip (D3: no logo wall).

**What changed:** the page's own tokens (`.landing` in `globals.css`): two moods, Noir (default) and Daylight (when the system asks for light), with the colours read off the studio's pictures and every text pair at least 4.5:1 in both (computed). Brass marks things the way a viewfinder does and is never a fill. **Signature:** every picture is framed like a viewfinder (corner marks, and a readout that prints the lens and aperture the studio gives that shot, read from `shots.ts`, with a test). A floating sticky nav; a centred hero whose frame plays the studio's own turntable in place when the button is pressed (nothing is fetched before; muted, loops, has a pause button, never starts by itself); a Noir/Daylight comparison slider (a native range input laid over the picture, so mouse, touch and arrow keys all work); a bento for the six shots; cards for the points; a sober hairline list for the limits; a closing call to action; a footer. Copy and sources are unchanged.

| Gate | Result | What it rests on |
| --- | --- | --- |
| Interactions, with real input | Verified | Hero: 0 requests for the clip before the press, 1 after; it plays at 1920 wide; Pause and Play work and the clip fades in. Slider: a mouse drag moved it to 25% and two ArrowRight presses to 27%; it takes focus and shows a focus ring. Nav: "Camera" lands the section 18 px below the sticky pill. |
| Motion | Verified, with limits | Page-load sequence (70 ms apart) and scrubbed reveals, transform and opacity only, none under `prefers-reduced-motion`, and without scroll-driven animation support the content stays visible. At five scroll stops in Chrome every element in view had finished revealing (opacity 1). Not tried in Safari or Firefox. |
| Break it | Verified, with one limit | No horizontal overflow at 195, 320, 390 or 1440 px. At 195 px (a phone at 200% zoom) the wordmark truncates to nothing in the nav; the full name is in the footer. |
| Layout shift | Verified, with limits | Slow 4G, cache off, 4x CPU on phone widths, scrolling through: CLS 0, 13 of 13 images, at all four widths. Dev server, not a production build. |
| Contrast | Verified | Computed for both moods: text, muted text and brass on the page, surface and raised surface all at least 4.5:1 (the light-mood brass was darkened to pass). |
| Looked at | Yes | Desktop dark and light, phone dark, and live-scroll frames. Fixes made from what was seen: the readout and the play button covered the corner marks; the six-shot bento left empty cells; cards in a row were unequal heights; the closing line broke badly; the play button covered the bottle on a phone. |
| Not done | Open | A real phone (touch on the slider, the swipe row, the hero button); Safari and Firefox (`backdrop-filter`, `color-mix`, `:has`, scroll-driven animation); a hands-on keyboard pass; a production build; the first-paint (LCP) of the hero, which now sits inside a 700 ms fade. |

### Feature cards with artwork and Motion reveals (owner's request after sharing a product page's bento cards, 2026-12-03)

The owner shared screenshots of a product page whose cards pair an icon, a title and a short description (key phrase brighter) with a line drawing cropped by the card's edge, in wide and small sizes, and asked for the same on this page, with motion.dev for the reveals. **What was built:** `FeatureCard` (icon and title, description with the key phrase in the text colour, and on the larger cards a drawing); fifteen line drawings in code (`Artwork.tsx`, no picture files); bento layouts for the Product ways, Light, Camera, Video and Privacy cards (wide cards with drawings beside small text cards); `Reveal.tsx`, which lifts a cell the first time it scrolls into view with Motion's `inView` and the small `motion/mini` `animate` (the browser's own animation engine; opacity and transform only), then draws the card's artwork in piece by piece, 50 ms apart. The CSS scroll-driven reveal was removed. Copy and sources are unchanged (the key phrase in each description is marked, nothing was reworded).

**The drawings say nothing that is not the studio's:** the K, F and R lights; the apertures its shots use (f/2.8, 4, 5.6, 8) with the Hero 3/4's f/4 picked out; its four frame shapes; Low, Medium, High, Cinema and Auto; its own file-name pattern (`studio-3x2-50mm-f4.0.png`); the Video dialog's three modes, sizes and rates; the editor's own tracks (Text, Overlay, Video, Music); the catalogue's Card, Revolve, Relief and Import; a share link's `#` (ADR-004); and Relief's own prompt wording.

| Gate | Result | What it rests on |
| --- | --- | --- |
| Reveals, with real scrolling | Verified | Motion enabled: all 44 cells and 49 artwork parts start hidden and, after scrolling through, every one is revealed (0 hidden); the final style is committed (`opacity: 1`). **Reduced motion:** every cell is visible at load and nothing animates. **No script:** every cell is visible (the `<noscript>` rule). |
| A bug found by looking | Fixed | SVG presentation attributes (`fill="var(--fl)"`) do not resolve CSS variables, so the first render drew the Light card's lights as black shapes. `globals.css` now matches those attributes and applies the variable. A second: the PNG drawing's deliberately faded rows were flattened to full opacity by the reveal; the fade now sits on an inner element. Drawings that were cut off by "slice" cropping now fit their cards (only the waveform runs past the edge). |
| A project guard, widened on purpose | Changed | A test limited `motion` to `ui/toast.tsx`. It now also allows `landing/Reveal.tsx` and nothing else; Sileo and Sonner stay behind the toast wrapper. `ASSETS.md` records the second use. |
| Break it, layout shift | Verified, with limits | No new overflow at 195, 320, 390 or 1440 px; CLS 0 at all four, throttled and cold; dev server only. |
| Looked at | Yes | Desktop dark and light, phone dark; the cards stack on a phone and the drawings fit. |
| Not done | Open | The size Motion adds to the page in a production build (the prebuilt full library is 46 KB gzipped, an upper bound; only `inView` and the mini `animate` are imported, and that was not measured); a real phone; Safari and Firefox; a hands-on keyboard pass; hover lift not photographed. |

### Background pattern and smooth scrolling (owner's request, 2026-12-03)

**Pattern:** decorative CSS behind everything (`.lp-bg` in `globals.css`; `aria-hidden`; no picture files, no script): a fine grid in the hairline colour down the whole page, like the studio's own ceiling grid; behind the hero a dot field that is brightest around the headline and gone by the edges, and a faint brass glow (the key light falling on the page), weaker in Daylight because brass on a light page turns muddy. Only the hero-height layer is masked, so the page-long layer costs no mask memory (GPU memory was not measured). **Smooth scrolling:** in-page links glide, on the landing page only (`html:has(.landing)`) and only when the visitor has not asked for reduced motion. `data-scroll-behavior="smooth"` on `<html>` is Next 16's documented switch for keeping route changes instant (read in `node_modules/next/dist/docs/.../version-16.md`; from 16 the router no longer overrides `scroll-behavior` by itself).

| Gate | Result | What it rests on |
| --- | --- | --- |
| Smooth scroll, with real clicks | Verified | Clicking Camera, Privacy and Product in the nav, sampled every frame: with motion allowed, 58 to 81 frames of movement over about 1.0 to 1.4 s, ending with the section 80 px below the top (clear of the sticky nav) and the hash set; with reduced motion, one jump to the same place. Not tried: a route change from the landing page with a scrolled position (that Next keeps it instant is from the docs, not observed). |
| Pattern, by eye | Verified | Looked at full size, Noir and Daylight, desktop and phone, and mid-page behind the cards. The text stays clear over the dots and the grid; the grid is only seen in the gutters. |
| A stale-CSS trap, again | Noted | The dev server served an older stylesheet until a real content change forced a rebuild (the page showed no pattern at all); and the minifier writes `::before` as `:before`, so a search for the rule must allow both. |
| Break it, layout shift, reveals | Verified, with limits | No new overflow at 195, 320, 390 or 1440 px; CLS 0 at all four, throttled and cold; the Motion reveals still end with all 44 cells and 49 parts revealed. Dev server only. |
| Not done | Open | GPU memory and paint cost of the page-long background layer; Safari and Firefox (`:has`, `color-mix`, `mask-image`); a real phone. |

### Accessibility and hierarchy audit (owner's request, 2026-12-03)

**How:** my own checks, with no third-party code: the DOM, Chrome's accessibility tree (over the DevTools protocol), contrast computed from the rendered colours (canvas-normalised, with the real stacking of backgrounds), a real Tab-key pass, and screenshots. **axe-core was tried and the permission system blocked it** (it was a downloaded script injected into the page); it was not run and nothing was done to get round that, so there is **no axe result**. It can be run if the owner allows it.

| Area | Result | Basis |
| --- | --- | --- |
| Structure | Good | One `h1`, then `h2` per section and `h3` per card: no skipped level. Landmarks: one `header`, two labelled `nav`s (Sections, Footer), one `main`, one `footer`; every `section` is named by its heading. No duplicate ids, no positive `tabindex`, no broken `aria-labelledby`. `lang`, a real title, a description, a viewport that allows zoom. |
| Names | Good | All 13 pictures have real alt text; the drawings are `aria-hidden`; the video and the slider are named; the accessibility tree lists 25 interactive items, none unnamed. The "Bring your own" cards are now a labelled group. |
| Contrast | Good, both moods | 190 text nodes each in Noir and in Daylight, none under its threshold; the lowest is 4.66:1 (a viewfinder readout over the worst case, a white picture). |
| Keyboard | Good | A real Tab pass: 24 stops in a sensible order (skip link, nav, the hero's two buttons, the card row, the slider, the video, the closing button, the footer), each scrolled into view. The slider also takes arrows, Home, End and Page keys. |
| Focus rings (computed) | Good | 10.7:1 against the page in Noir on the nav, buttons and card row; 5.5:1 in Daylight on the skip link; the slider shows a ring around the whole picture; the Play button's white ring sits on the dark picture (a script that measures against the page reads it as 1:1, which is wrong; checked by eye in Daylight). |
| Touch targets | Fixed | The brand link and the footer links were 18 to 20 px tall; they are now at least 34 px. The only target under 24 px is the skip link while it is hidden. |
| Hierarchy | Strengthened | Type scale (px): hero 108, section titles 56, lede 18, card titles 16 (was 15.2), card text 15 (was 14), eyebrows 12, readouts 12 (was 11). Card titles are now a step above their text as well as heavier. |
| Robustness | Fixed | Cells were hidden by the server until script ran, so a failed script would have left them invisible. They are now visible in the page the server sends; script hides only a cell that is below the fold, then lifts it. With reduced motion or no script, nothing is hidden or animated (measured: 0 hidden). The `<noscript>` rule and the CSS fallback that the old way needed are gone. |
| Found by looking, fixed | Fixed | The corner marks on pictures used the dark Daylight brass and vanished on a dark picture; they are now always the light brass with a dark halo, and the slider handle too. The skip link and the native video relied on the browser's default ring (2.1:1 in Daylight); both have a brass ring now. At 195 px (a phone at 200% zoom) the nav wordmark disappeared and the hero's readout and button overflowed; the nav now wraps, the readout truncates with an ellipsis, and the Play button shows only its icon below 240 px. |
| Reduced transparency | Added | With `prefers-reduced-transparency` the frosted nav is a solid pill. |
| Layout shift and overflow | Verified | CLS 0 at 195, 320, 390 and 1440 px, throttled and cold; no sideways scroll; dev server only. |
| **Not covered** | Open | **A real screen reader** (VoiceOver, NVDA, JAWS): in particular the slider's `aria-valuetext` ("50% Noir, 50% Daylight") is set in the page, but Chrome's protocol view of the tree did not change when it was set or removed, so how it is read is unconfirmed. Forced-colors mode (the corner marks and readout pills are backgrounds). Safari and Firefox. A real phone with touch, and voice control. Text under 12 px remains only in the decorative drawings (`aria-hidden`). At 320 px the hero's readout is truncated with an ellipsis (its words are repeated in the picture's alt text). |

### Look around and the FAQ (owner's request, 2026-12-03)

**Look around** (`LookAroundSection.tsx`): "Walk in. Take your time." Two cards, built from the studio's own data and not retyped: **Walk the room** (the named views read from `VIEWS`, plus the tour and first-person walking; the Walk card) and **Briefs, with no way to fail** (the studio's four briefs from `BRIEFS`, in order: the tutorial, "about three minutes", then Glass edge, Catalogue white and Warm gold; briefs are optional, can start in any order, and the validator refuses a time limit or anything that locks). Then the gallery, **Sankofa** (its line and meaning from `GALLERY_NAME`): the four historical photographs as the studio serves them, **shown whole** (the frame never crops them) and unretouched, each with its plaque lines and holder, and under them a **Credits** block with every credit line (`creditOf`) and the studio's own disclaimer and respect notes (`GALLERY_DISCLAIMER`, `GALLERY_RESPECT`), which is the footer's Credits link's target. `works.ts` stays the only file that names the people (a test enforces it, and it passed). **The studio maker's own portrait is left out** until the owner says it may appear on a public page; no new picture was captured. The nav and footer gained Look around, FAQ and Credits.

**FAQ** (`FaqSection.tsx`): nine questions as native disclosure elements, each its own card (the owner asked for backgrounds), opening warms the card (a brass-tinted edge and a faint corner glow, weaker in Daylight), and the answers run the card's full width (the owner asked, to remove the empty space; at a wide screen the lines are long). Sources: uploads and sound (RULES 2, PRD-007), phones (README 1a), your own product (the catalogue and the studio's drop message), how long a video takes (measured: read from `captures.json`, not typed; the 12 s figure is PRD-007's), the watch (the studio's own credit), the photographs (the sentences of the gallery disclaimer). **Two answers are the owner's to confirm:** *Which browsers* says only that it was tested in Chrome on an Apple M3 laptop and that nothing else was checked (never what is supported); *Does it cost anything?* says only what the product does ("nothing in it takes payment; a portfolio project"), not a price.

| Gate | Result | What it rests on |
| --- | --- | --- |
| Keyboard | Verified | On the FAQ: Enter and Space each toggle a question, and Tab moves to the next one; all nine answers are in the page. (A first run showed Enter as broken; that was the test not sending the character event, not the page.) |
| Audit, both moods | Verified | 262 text nodes in Noir and in Daylight, none under its threshold (lowest 4.66:1); 17 pictures, all with alt text; 30 interactive items, none unnamed; no skipped heading level; the only target under 24 px is the hidden skip link. |
| Reveals | Verified | 63 cells and 60 artwork parts: all revealed after scrolling through. |
| Overflow, layout shift | Verified, with limits | No sideways scroll at 195, 320, 390, 768 or 1440 px (the hero's readout truncates with an ellipsis at the narrowest, by design); CLS 0 at four widths, throttled and cold; dev server only. |
| A stale-CSS trap, a third time | Noted | The new FAQ card rules did not appear until a real content change forced a rebuild. |
| Not done | Open | A real screen reader on the disclosure elements; Safari and Firefox; a real phone; the maker's portrait; the owner's confirmation of the two answers above. |

**A mistake in the capture, found at this gate, and its fix.** The capture script saved a wrong `room-daylight.webp`: it showed the gallery wall. When the gallery step was added, the studio's saved view (it keeps its setup and view on the device) was restored on the next page load, so the Daylight room picture was taken from the gallery view. It was caught only when the section was looked at, because the picture list's test checks sizes and hashes, not what a picture shows. The script now clears the studio's storage before every page load, and all 14 stills were looked at again after the re-run. **Rule from this: after every re-run of the capture, look at every output; a size and a hash do not say what a picture shows.**

Open from this pass: `transition-all` remains in the shared `components/ui/button.tsx` (every studio and editor button; changing it is the owner's call); the studio and the editor were not looked at after the global CSS and viewport changes (they return 200); no production build was measured.

## 5. The skills this came from

Five skills by Emil Kowalski, published under the MIT licence (copyright 2026 Emil Kowalski) in `github.com/emilkowalski/skills`: `break-ui`, `fix-layout-shift`, `mobile-native`, `review-animations`, `emil-design-eng`. They were read from that repository on 2026-12-03. The rules above are written in our own words and adapted to the studio's rules; they are not a copy. The owner approved installing them on 2026-12-03. They are in `.claude/skills/` (source and commit in `.claude/skills/SOURCE.txt`, licence kept beside them). The official installer (`npx skills@latest add`) needs Node 22.20 or newer and this machine has Node 20, so the folders were copied by hand from the repository instead. Skills they refer to but that were not asked for (`choreograph`, `animate`, `apple-design`) are not installed. The `fix-layout-shift` skill's Playwright script (`scripts/shifts.cjs`) was read: it only works locally, and deletes only its own output folder. It has not been run. It needs `playwright-core`, which is not a dependency yet; adding it is a separate decision.

`aiforui.dev/polish` is only a workflow page that chains the five skills. `onepromptdesign.com` is a paid library of Figma sections and image prompts; it publishes no rules and its layouts are not used.

## 6. Open items

- What is in the removed pages that other code imports (shared components, assets, `ASSETS.md` entries, tests, routes in docs)? To be checked before deleting anything.
- The live preview was chosen over recorded clips. Open: which scene it shows, whether it is the real `/studio` canvas or a smaller one, and its memory cost (to be measured on a real GPU, P3).
- The studio's own colours and type scale, to be read from `theme.ts` and `globals.css` before any design is drawn.
- Whether `src/app/page.tsx` is replaced in place, or the landing page lives in a route group so the studio keeps its own layout.

## Share card (Open Graph and Twitter), 2026-12-03

- One 1200×630 picture, `src/components/landing/shareCard.tsx`, served by `src/app/opengraph-image.tsx` and `twitter-image.tsx`. Drawn like the page's cards: Noir ground, brass line art (a top-down light plan: two softboxes, the product on its turntable, the camera), viewfinder corner marks. No photograph and no image file; the readout is read from `SHOTS[0]` with `shotReadout`. Geist Regular only, from `public/fonts`.
- Cached (`"use cache"`, `cacheLife("max")`), so a production build prerenders both as static files.
- `layout.tsx` sets `metadataBase` (Vercel production domain for production builds, the deployment address for previews, localhost here), plus `openGraph` and `twitter` (`summary_large_image`).
- Checked: the picture was viewed; `tsc` and `eslint` clean; `next build` lists both as static; `next start` served the tags and the PNG (200, image/png). Not checked: how Slack, X, WhatsApp, LinkedIn or iMessage actually render it (needs a public URL); the Daylight mood is not offered as a card.

## Logo and favicon, 2026-12-03

- The mark: the studio's viewfinder corner marks round a brass dot, on a Noir tile. Brass `#d9be75` on `#0e0d0d`, the page's own colours; no typeface in it, so it holds at 16 px.
- `src/app/icon.svg` (the tab icon, scales), `src/app/favicon.ico` (16, 32 and 48 px, for older browsers), `src/app/apple-icon.tsx` (180 px home-screen icon). The old placeholder `favicon.ico` was replaced.
- Checked: `next build` lists the icons as static; the built page links all three; the 48 px and 180 px renders were viewed. Not checked: the tab in Safari or Firefox, or on a phone's home screen.

- The mark is also in the nav (22 px, decorative, beside the wordmark; the link is still named "Big Studio") and on the share card (a 44 px tile at the head of the readout line). Viewed on desktop (light) and phone; 561 tests pass.

## Always dark, one column on a phone, wide credits (owner's request, 2026-12-03, after testing on an iPhone)

- **Always dark.** The page no longer follows the visitor's light or dark setting: the Daylight tokens and glow under `prefers-color-scheme: light` are removed from `globals.css`; `html:has(.landing)` takes the Noir ground and `color-scheme: dark`; `app/page.tsx` exports its own `viewport` (dark colour scheme and theme colour) so the status bar is dark too. The studio's routes keep the root layout's viewport and are unchanged. The studio's Daylight mood still appears in pictures (the room, the compare slider).
- **No swiping row.** The three presets are a grid: 1 column under 640 px, 2 from 640 px, 3 from 1024 px. The Sankofa pictures: 1, 2 (from 640 px) and 4 (from 1024 px). On a tablet the third preset sits alone on the second row.
- **Credits** use the full width of the column (the 78-character limit is gone).
- Checked with the system set to light, at 390, 820 and 1440 px: ground `rgb(14,13,13)`, `color-scheme: dark`, grid columns 1/1, 2/2 and 3/4 as above, no scrolling row, no sideways overflow; the screenshots were viewed. 561 tests pass. Not checked: a real iPhone, the page in Safari.

## "Built with" (2026-12-04, owner's request)

A portfolio note before the FAQ: `StackSection.tsx` lists the tools in five groups (the site, the room in 3D, the interface, on your device, made outside the code). Each entry is a package in `package.json`, a tool recorded in ADR-005 or `ASSETS.md`, or the host. Each tool is named and, where Simple Icons (CC0) has its mark, shown with it as attribution (the owner's decision, 2026-12-04, recorded in RULES 10 and 16a and `ASSETS.md` "Tool logos"); the others stay words. It has no nav link (the nav already wraps near 820 px).
