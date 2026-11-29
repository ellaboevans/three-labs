# ADR-010 — Play: briefs, the frame analyser and the Studio Journal

Status: **Proposed** (built in Phase 6, 2026-11-29, accepted).

## Context

PRD-003 asks for optional briefs, a deterministic frame analyser with explained scores, and a Studio Journal, with the sandbox untouched (README decision "Tone": relaxed sandbox with optional briefs). RULES 8 forbids failure states, punishing timers and locked core play; RULES 2 keeps everything on the device; RULES 9 keeps the mood fixed for the session; RULES 29 asks for determinism.

PRD-003 was written before the tone decision and still lists Credits, unlocks and gear gating (its "Progression" section and R6). Those contradict RULES 8 and the Phase 6 Definition of Done ("no locked core features"), so they were **not built**; see "Not built" below.

## Decision

### 1. Briefs are data, and cannot lock anything

- A brief is a JSON file in `src/studio/play/briefs/`, read by `parseBrief` (`briefs.ts`): id, kind (`brief` or `tutorial`), order, title, client, ask, product (or `any`), per-metric goals and weights, hints and, for the tutorial, steps.
- **Unknown fields anywhere are refused.** There is no field for a time limit, an unlock, a currency, a mood or the flag, so none can slip in.
- Starting a brief makes **one** change to the setup, if any: it puts the brief's product on the turntable (`setProduct`, one undo step). It never changes the mood, the lights or the camera, and leaving a brief leaves the setup as it is.
- Four ship: **First light** (the tutorial, any product, five steps), **Glass edge** (bottle), **Catalogue white** (any product) and **Warm gold** (ring).
- The tutorial's steps are recognised from what the player does, in any order (`tutorial.ts`): another lighting setup, a light moved, Camera view, another shot, a capture. Nothing is locked while a step is open.

### 2. The analyser scores the rendered frame, in plain TypeScript

- `analyse.ts` is pure functions on pixels: no React, three.js or DOM. It works on an area-downsampled copy of the captured viewfinder (512 px on its long side) plus two masks.
- **Masks come from an ID pass** (`masks.ts`), rendered once per reviewed capture from the capturing camera into a small off-screen target. It draws the scene black for depth with see-through glass hidden, then the label meshes white (front faces, depth-tested), then the whole product white.
  - It uses plain `MeshBasicMaterial` overrides and three.js layers 30 and 31, with no shader code (RULES 26).
  - Every renderer and scene setting is restored, and the target and materials are freed, before it returns.
  - Meshes declare their role with `userData` (`region: "label"`, `seeThrough: true`).
- **Eight metrics**, each 0–100 with at least one sentence and the number behind it: exposure, label, edge light, separation, composition, colour, technical (focus and noise), constraints. Brightness is sRGB luma as shown (0.2126 R + 0.7152 G + 0.0722 B).
- **Overall** is the average of the metrics weighted by the brief. **Stars** are 5 / 4 / 3 / 2 at 88 / 74 / 58 / 40 or more, and 1 below: never zero.
- **The review always shows the breakdown**, each metric's reasons and one tip. Score information is never colour-only (PRD-003 R7): stars are drawn and also written out as numbers.

### 3. Colour is judged from the setup's light, not the product's pixels (a deviation from PRD-003)

PRD-003's table says "Mean hue and temperature versus the brief". Measured on the reference images, the frame's mean hue is dominated by the product itself (the bottle's amber liquid reads "warm" under any light), so a picture-based judgement contradicted the setup.

The analyser therefore judges the **light's colour** from the lights in the scene document: a mired average weighted by power, against the brief's warm, neutral or cool band (4,300 K / 4,800–6,600 K / 7,000 K). It judges the **background's tone** from the picture. This keeps the metric honest (RULES 28b: never guess a material from the pixels) and deterministic.

### 4. Calibrated against a person's judgement, with a hold-out set

- 23 reference renders (`src/studio/play/reference/`, PNG plus masks, with `manifest.json` holding the setup facts) were captured with a fixed resolution by `scripts/play-references.mjs`.
- Each was judged by hand before tuning, in two sets:
  - **Calibration (16 images, 33 judgements):** thresholds were set on these. Final agreement 32 / 33. The miss is the Rembrandt bottle's separation, judged clear; the analyser finds 62% of the outline clear. Ambiguous on reflection.
  - **Hold-out (7 images, 13 judgements):** never used to set anything, and run once after tuning. Agreement 12 / 13. The miss is the Clamshell bottle in Daylight: judged readable, the analyser finds the label sharp but washed out (contrast 58 of 255, label score 59).
- Both misses are listed in `analyse.test.ts`, which fails if any other judgement disagrees.

### 5. Determinism

The same pixels always give the same review (tested). The studio's film grain differs every frame, so the same setup captured repeatedly differs slightly. Tested in two ways:
- With synthetic grain of the measured size (Gaussian, standard deviation 1; measured frame-to-frame difference: mean 0.39, max 5), the overall score moves by at most 2.
- In the browser: five captures of the same setup per brief, in both moods, spread by 0–1 point.

### 6. Progress and the Journal stay on the device

- **Progress** (`progress.ts`) is each brief's best score, stars and attempts, plus whether the tutorial was finished. It lives in `localStorage` under `three-lab.studio.play.v1` (16 KB limit), is read strictly and is dropped if wrong. It records only: it never locks or unlocks anything.
- **The Studio Journal** (`journal.ts`) keeps shots the player chooses to keep: the captured PNG, a 320 px JPEG preview, the exact scene document and, for a brief, the review's headline numbers.
  - It is stored in the existing IndexedDB database, version 3, store `journal`, keyed by the PNG's content hash, so saving the same capture twice keeps one.
  - At most 48 shots. A full Journal asks the player to delete one; it never deletes on its own.
  - Every record read back is validated (RULES 28): its shape, the setup through `validateDoc`, the sizes, and both pictures' file signatures. Damaged records are left out and counted.
  - Export downloads the stored PNG. "Use setup" opens the shot's scene document as one undo step, never changing the mood. Delete asks first.
  - Products the Journal's setups use are kept by the studio's tidy-up of stored products.
- **Sandbox shots are never scored.** "Save to Journal" in the sandbox keeps the picture and setup only.

### 7. A fix found on the way: frames that never drew (affects ADR-009)

While testing the tutorial, changes to lights did not always reach the picture. Reproduced on the previous commit with real clicks, so it predates Phase 6.

**Cause:** react-three-fiber invalidates a changed object only when no frame is pending (`internal.frames === 0`). QualityDirector's after-effect `invalidate()` left one frame pending with the loop stopped, so later prop changes asked for nothing.

**Fix:** that call now runs in a microtask (`qualityRuntime.tsx`), and captures for the review and the Journal ask for a fresh frame first.

**Verified:** a light toggle now changes the picture (mean difference 7.81, was 0.02), and the canvas still draws 0 frames when idle. Recorded in ADR-009 "Correction (Phase 6)".

## Consequences

- **Cost:** a reviewed capture adds one small ID pass and a readback, about 0.3–0.6 s from click to review on an Apple M3. GPU memory is unchanged afterwards (190.8 MB, 44 textures, before and after three reviews). Nothing runs per frame (PRD-002); the canvas stays on demand.
- **Product authors** must tag new products' label and glass meshes with the `userData` roles, or the label metric and glass handling will not apply (the product is still scored on the rest).
- **The analyser's thresholds are tuned on this studio's renders.** A big change to tone mapping, the grain or the products' materials can move scores; re-run `scripts/play-references.mjs` and the calibration tests after one.
- **Scores can feel wrong** in edge cases (the two known misses). The review always shows the numbers and reasons so a player can see why.
- **A brief can reward breaking its own rule.** On Glass edge, the constraint tip "switch a light off" lowered the score (96 → 89 Noir, 94 → 89 Daylight). Re-checked metric by metric: with any two of the Glass edge setup's three lights something is lost (the front octa off: label 100 → 50; a strip off instead: edge light 100 → 55–58), and the two-light rule weighs too little to outweigh it. **Fixed 2026-11-29.** Neither option offered here works, so the limit was dropped. Measured on the live studio in both moods: no two-light layout both lights the label and draws both edge lines (the two strips behind the sides leave the label's middle in shadow, label 50; a front light with one strip gives one edge, edge 47–55; a wide backlight with the front octabox gives edge 60; the studio has no white card). Weighing the rule more (weight 3) would have made two strips beat three lights (87.7 against 85.5) while the label is unreadable. So Glass edge now has no light limit (`maxLights: null`, the ask no longer says "two lights at most", the first hint says what the three lights are for). Its own setup scores 93 (Noir) and 90 (Daylight), up from 89 and 88, and switching a light off now lowers the score (85 with the front light off, 77 with a strip off). The constraints metric still checks the product.

## Not built (asked for in PRD-003, outside the Phase 6 Definition of Done or contrary to RULES 8)

- Credits, unlocks, gear gating, mastery badges and the "room grows" story (PRD-003 "Progression", R6): **contrary to RULES 8** and the DoD. Not built; PRD-003 is annotated.
- Export and import of progress as a file (part of R4): not built; progress is local only.
- The shareable result card (R5): not built.
- A dev panel to tune weights (PRD-003 "Risks"): not built; weights are in the brief files.

## Alternatives considered

- **A learned model for the label or subject.** Rejected: unnecessary (we own the scene, so the ID pass is exact), and it would need a model licence and download.
- **Mean hue from the picture for colour.** Rejected after measuring (§3).
- **Running analysis per frame for a live meter.** Rejected: against PRD-002 and RULES 22; the analysis runs once per capture.
- **A separate IndexedDB database for the Journal.** Rejected: one database with a version bump keeps the stored-product tidy-up in one place.

## Open questions

- Should the Journal export a caption or a portfolio page as well as the PNG (PRD-003 open question)? Only the PNG for now.
- Should players be able to write their own briefs? The loader would accept them; there is no UI.
