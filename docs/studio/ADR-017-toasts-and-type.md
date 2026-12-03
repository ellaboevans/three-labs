# ADR-017: Toasts are Sileo; the whole app is set in Geist

Status: **Proposed** (2026-12-03). Asked for by the owner: "I want us to also improve our toasts. I have this toast package … I like everything about it, so I want you to explore it and know which of the variants to use … and I want us to also stick with [Geist] or various better fonts … and probably also adjust the fonts that we're using on our UI."

Evidence: `perf/editor-2026-12-03-toasts-type/`.

## Context

- **Toasts.** The editor's messages were shadcn/ui's Sonner (ADR-015 "shadcn/ui in the editor"): one plain line each, some of them two sentences long. Only the editor has toasts; the studio's own notes are part of its panels and dialogs and stay there.
- **Type.** The editor was set in Geist. Everything else (the entry screen, the dock, every card and dialog of the studio) was set in Arial: `globals.css` still had `--font-sans: Arial, Helvetica, sans-serif` from the project's template, although Geist and Geist Mono have been loaded by `app/layout.tsx` since the app was created.

## Decision 1: the toasts are Sileo

Sileo (`sileo` 0.1.6, by Aaryan; https://sileo.aaryan.design, https://github.com/hiaaryan/sileo; read 2026-12-03) draws a toast as a pill that opens into a card, with a spring. Its docs, its source and its published build were read before it was used.

- **One file owns it:** `src/components/ui/toast.tsx` (`toast.show`, `toast.dismiss`, `toast.clear`, `Toaster`). Nothing else imports `sileo` or `motion` (tested).
- **This replaces Sonner, which is removed.** RULES 16b says a control shadcn/ui has is taken from shadcn/ui; toasts are now the owner's exception to it.

### Which variant says what

| Variant | Used for | Stays |
| --- | --- | --- |
| `loading` | Work in hand: reading a picture or a song, saving or opening a project. A pill with a spinner, no card | Until the work is done |
| `success` | It was done: copied, cut, project saved, project opened, video saved | 6 s (a saved video: 12 s) |
| `info` | Something to know, nothing wrong: nothing to copy or paste, export cancelled | 6 s (export cancelled: 5 s) |
| `warning` | It was not done, and why: the project is full, a file of the wrong kind was dropped, full screen refused, notes on arrival | 9 s |
| `error` | It failed: a picture, song or project that cannot be used; a project that could not be saved; an export that failed | Until dismissed |
| `action` | The toast is there for its button: an export running (Cancel), a video made but not yet saved (Download) | Running: until it ends. Ready: 20 s |

- **A message is a title of a few words and a detail.** The title is the pill and is never wrapped, so the sentences the editor used to show whole are now split (tested: every title is at most 36 characters and has no full stop).
- **The export's toast is shown once while it runs.** Its card holds a line that redraws alone (frame count, per cent, a bar), so the toast is not changed once a frame. It opens for 5 s, then rests as the pill "Exporting"; it opens again under the pointer.
- **Where:** at the top, in the middle, under the top bar, opening downwards; in the editor's floating layer.
- **Look:** Sileo's own, on the editor's raised dark ground, with the tones in the editor's colours (`edit/theme.ts`: Sileo's `--sileo-state-*` variables) and the app's type.

### What Sileo 0.1.6 does not do, and what is done about it

1. **No `id` in its typed options**, though its code reads one (`merged.id ?? "sileo-default"`). Without an id every toast replaces the one before. The wrapper passes it; the package is pinned to 0.1.6 and a test checks that line is still in its build.
2. **No callback when a toast goes.** The editor no longer needs one: a notice is an object, so saying the same thing twice shows it twice.
3. **A `loading` toast cannot open**, so it cannot carry a button. An export that can be cancelled is an `action` toast with the spinner as its icon.
4. **A toast that never goes (`duration: null`) never opens by itself**, so its detail would show only under the pointer. "Until dismissed" is a day, opened for the whole of it.
5. **It cannot be closed with a click**, only dragged away. A toast that stays gets a "Dismiss" button unless it has a button of its own.
6. **It capitalises every word of a title.** Titles are left as written.
7. **Its own icons** (drawn in the style of another set) are never used: the wrapper passes one of the app's for every tone (RULES 16a, tested).
8. **It keeps moving when less motion is asked for.** Its stylesheet has a rule for `prefers-reduced-motion`, but its other rules outrank it, and its springs (Motion) do not look at the setting. Measured before: the same 550 ms of movement either way. The wrapper switches the transitions off and skips the springs (`MotionConfig skipAnimations`); measured after: the pill and the card appear in steps, with no easing.

### What it costs

- **Size.** The editor's chunk is 178.1 KB gzipped (141.8 KB before): Sileo brings Motion (`motion` 12.43.0), and Sonner's removal gives a little back. It is in the editor's chunk only; the studio does not load it (checked in the production build).
- **Frames.** 4K 60 fps clips playing, three runs each way, alternated: with no toast, p50 16.7 ms, p99 16.8 ms, no frame over 34 ms; with toasts arriving, opening and changing over the picture, p50 16.7 ms, p99 33.3 ms, 0 to 2 frames over 34 ms in about 238 (worst 50 ms). So a toast can cost a few frames of the preview while it moves; an export is not affected.
- **The page does not move** when a toast shows with the pointer resting on a control (the page's top, scroll and height the same over 97 frames; ADR-015 "The shake").
- **Nothing leaves the device.** Sileo's build has no `fetch`, `XMLHttpRequest`, `sendBeacon` or storage call; it adds its stylesheet to the page itself. No request left the site in development or production.

### The licence, as read

- `sileo` declares `"license": "MIT"` in its `package.json`. **There is no licence text**: no LICENSE file in the npm package or in the repository, and GitHub reports no licence for the repository. The terms therefore rest on the author's one-line declaration (`ASSETS.md`). This is a weaker footing than a published licence text and is the owner's to accept; asking the author to add the file would settle it.
- `motion`: MIT, licence text read in the package (`ASSETS.md`).

## Decision 2: one typeface, Geist, across the whole app

- `--font-sans` is Geist (with the system's sans-serif behind it) and `--font-mono` is Geist Mono, both built into the site by `next/font` (`app/layout.tsx`); the browser fetches no font from anywhere else (tested). The studio's entry screen, dock, cards and dialogs change from Arial to Geist; the editor already used it. Numbers that change (sliders' values, time codes, sizes) stay in Geist Mono, as before.
- **No new font is added**, so there is nothing new to license (Geist Mono's licence, which had not been recorded, was read and is now in `ASSETS.md`).
- **Not changed:** words drawn into the room itself (the bottle's label, the door's sign, the desk's screens, the gallery's plaques). They are the objects' own lettering, some of it in the bake, and are not the UI.

### What else was looked at

Inter, DM Sans, IBM Plex Sans and Manrope were tried on the same screens, in a test browser only (`typefaces-geist-inter-dmsans-plex-manrope.jpg`, in that order). None was added to the app.

- **Inter** is the nearest in quality, but wider: in the Lighting card a line wraps that does not in Geist, and the card grows taller.
- **DM Sans** and **Manrope** are rounder; to my eye they are softer at 11 to 12 px, where most of this UI is set (a judgement, not a measurement).
- **IBM Plex Sans** reads as more technical, with more character in its letters than a quiet UI wants (also a judgement).
- **Geist** is the most compact, is clear at small sizes, has a mono companion already used for numbers, and is already loaded and recorded.

### Checked

- Entry screen, the studio in both views and every dock card, in Geist and (for comparison) in Arial: 16 views each, no word cut off or past its card in either.
- In the production build the entry screen, the studio and the editor are all set in Geist, and the font files come from the site itself.

## Consequences

- RULES 16b gains the owner's exception for toasts; RULES 16c (one typeface) is new. Both Proposed with this ADR.
- A change of Sileo's version starts at `ui/toast.tsx`: the id it reads, the reduce-motion rule and the eight points above are all tied to 0.1.6.
- A new message in the editor is a `say(tone, title, detail)`; a test fails on a bare sentence.

## Not checked

- Safari and Firefox (Sileo's spring easing uses CSS `linear()`, and its shape an SVG filter; both are in current versions of each, but neither browser was run).
- The owner's own browser and hand.
- The studio's dialogs (Render, Video, the picture editor, the gallery's cards) and the Daylight mood in Geist: only the entry screen and the dock's cards were checked for fit.
- A screen reader. Sileo's region is `aria-live="polite"`, and each toast's shape carries the title "sileo notification", which a screen reader may read before the message.

## Sources (read 2026-12-03)

1. Sileo, docs: https://sileo.aaryan.design/docs (and the API, Toaster and Styling pages, read as their sources in the repository).
2. Sileo, repository and source (`packages/sileo/src`): https://github.com/hiaaryan/sileo
3. Sileo on npm, 0.1.6: https://registry.npmjs.org/sileo
4. Motion, `MotionConfig` and `skipAnimations`: read in `node_modules/framer-motion/dist/index.d.ts` (12.43.0).
5. Geist Mono's licence: https://github.com/google/fonts/tree/main/ofl/geistmono
