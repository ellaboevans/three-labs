# PRD-003 — The game layer

Status: Proposed · Depends on: ADR-004, PRD-002 · Related: PRD-004 · Briefs, the analyser and the Journal built in Phase 6 (2026-11-29, accepted); see "Built so far". Progression not built.

## Problem

The studio is a toy: you move lights and press capture, and nothing tells you whether the picture is good. A game layer turns taste into feedback. It should teach real lighting craft and give people a reason to come back, without becoming a chore.

## Tone (decided): relaxed sandbox with optional briefs

The user left this to us. Our pick is **a sandbox first, with optional briefs and soft progression and no failure states.** Reasons:

- It is a **portfolio piece and exploration**. Visitors should enjoy it in two minutes, not manage a business.
- Products are **arbitrary uploads** (PRD-005). Hard, stakes-based scoring against unknown products is unfair and technically fragile; gentle feedback is not.
- Desktop-only and craft-focused: the satisfying part is lighting well, not grinding.

So: no money that can run out, no timers that punish, no game over. Briefs are invitations. Progress unlocks *more tools and rooms*, never locks core play. A "Studio Journal" collects the user's best shots, which doubles as portfolio output.

Uploaded products are scored with the same frame metrics; any brief-specific metric that needs product knowledge (for example "label legible") applies only to presets that define a label region.

## Principles

1. **Teach real craft.** Feedback should be something a working photographer would say.
2. **Explain every score.** No opaque numbers. "Your key is clipping the label" beats "72/100".
3. **Sandbox always available.** The game is opt-in. Free play never gets locked.
4. **Respect the player.** No manipulative loops, timers that punish, or pay-to-win. Currency is in-game only.

## Core loop

**Brief** (a client asks for something) → **Build** (choose product, backdrop, lights, props) → **Shoot** (frame it, capture) → **Review** (score with reasons) → **Reward** (unlocks, new briefs) → repeat.

## Modes

| Mode | Description |
| --- | --- |
| Sandbox | Today's studio. No score |
| Briefs | A campaign of authored briefs of rising difficulty |
| Daily | One seeded brief per day, same for everyone, share the result card |
| Studio | Upgrade gear and the room between briefs |

## A brief

A brief is data (ADR-004): product, mood words, hard constraints, soft goals, available gear, optional time limit.

Example: *"Dark glass with bright edge lines. The label must be readable. Black background. Two lights maximum."*

## Scoring from the rendered frame

The captured frame is analysed. All metrics are deterministic, computed on a downsampled copy (about 512 px), and each maps to a plain-language tip.

| Metric | How | Feedback example |
| --- | --- | --- |
| Exposure | Histogram; share of clipped highlights and crushed blacks in the subject mask | "Highlights on the shoulder are clipping" |
| Label legibility | Local contrast and edge sharpness inside the label region | "Label is soft and low contrast" |
| Edge light | Bright, thin, vertical features near the bottle silhouette | "No edge lines on the right side" |
| Separation | Luminance difference between subject and background | "Bottle blends into the backdrop" |
| Composition | Subject centroid and size against thirds and margins | "Bottle is too close to the top edge" |
| Colour | Mean hue and temperature versus the brief | "Too warm for a cool, clinical brief" |
| Technical | Focus (sharpness at the label), noise | "Focus is on the cap, not the label" |
| Constraints | Light count, gear used, time | "Used 3 lights; brief allowed 2" |

A subject mask comes from rendering an ID pass, which is cheap and exact (we own the scene). We do not need machine learning for any of this.

Final score is a weighted sum set per brief. Stars are shown; the breakdown is always visible.

## Progression

> **Not built, and superseded by the tone decision (2026-11-29, Phase 6).** Credits, unlocks, gear gating and badges contradict RULES 8 (sandbox first, core play never locked) and the Phase 6 Definition of Done. What Phase 6 built instead: each brief's best score and attempts, recorded locally, gating nothing (ADR-010 §6). Kept below for the record; it needs the owner's decision before anything here is built.

- **Currency:** "Credits" earned from briefs. No real money.
- **Unlocks:** strips, octa, grids, snoots, bigger softboxes, new lenses, new backdrops, new products, room upgrades (bigger cyc, grid rigging).
- **Mastery:** per-lighting-pattern badges (Rembrandt, clamshell, glass-edge) earned by hitting metric thresholds.
- **Not gated:** the Ghana flag and the studio's identity are never unlocks; they are always there.
- **Story hook:** the studio grows from a corner to a full hall. This links to PRD-001 (the room is the reward).

## Requirements

- R1. Brief schema and a loader; briefs live as JSON files (ADR-004).
- R2. Frame analyser module with unit tests on fixed reference images.
- R3. Review screen with the capture, breakdown, tips, and a "try again" shortcut that restores the exact setup.
- R4. Save and load of progress in local storage; export and import as a file. No accounts at first.
- R5. Share result card as an image plus a setup URL.
- R6. ~~Gear gating: UI shows locked items with how to unlock them.~~ Not built: contrary to RULES 8 (see Progression).
- R7. Accessibility: score information is never colour-only; all controls keyboard-reachable.
- R8. Tutorial brief that teaches the controls in under 3 minutes.

## Built so far (Phase 6, 2026-11-29; ADR-010, Proposed)

- **R1 built.** Briefs as JSON in `src/studio/play/briefs/`, read strictly by `parseBrief` (unknown fields refused, so no time limit, unlock, mood or flag field can exist). Four ship: First light (tutorial), Glass edge, Catalogue white, Warm gold.
- **R2 built.** `src/studio/play/analyse.ts`, eight metrics, unit-tested on 23 fixed reference renders with masks (`src/studio/play/reference/`). Agreement with hand judgements: calibration 32 / 33, hold-out 12 / 13 (both misses listed in ADR-010 §4). **Deviation:** colour judges the light's colour temperature from the setup, not the frame's mean hue (ADR-010 §3).
- **R3 built.** The review shows the capture, overall score and stars, every metric's score, reasons and a tip. "Try again" closes the review with the setup exactly as it was captured, ready to adjust.
- **R4 partly built.** Progress (best score, stars, attempts, tutorial done) is kept in local storage and read strictly. Export and import as a file: **not built**.
- **R5 not built.** The share result card.
- **R6 not built** (see Progression).
- **R7 built for the play UI.** Stars always have a number and a text label beside them. Every control is a button or link reachable by keyboard. Dialogs close with Escape.
- **R8 built.** The tutorial's five steps are recognised from what the player does, in any order. A scripted run took 6 actions and 5.4 s. A person's time was not measured (see PHASES Phase 6).
- **The Studio Journal** (Tone): shots kept in IndexedDB on this device, exported as PNG, "Use setup" as one undo step, delete with confirmation, damaged records left out (ADR-010 §6).
- **Success measures:**
  - Scores are stable within ±2: five captures per brief, both moods, spread 0–1.
  - Following a tip improves a score, tested on three briefs (Noir / Daylight): Catalogue white 66 → 99 / 73 → 98, Warm gold 65 → 80 / 89 → 99. Glass edge 89 → 96 → 89 (Noir) and 88 → 94 → 89 (Daylight): the first tip helped; the second ("switch a light off", for the two-light rule) **lowered** the score. Re-checked metric by metric: with any two of the Glass edge setup's three lights, something is lost (front octa off: label 100 → 50; a strip off instead: edge light 100 → 55–58), so **this brief scored higher when its own rule was broken** (95–96 with three lights, 85–89 with two). **Fixed 2026-11-29** by dropping the two-light limit from this brief (ADR-010 "Consequences"): no two-light layout can light the label and draw both edge lines.
  - "A new player can say why their score was what it was" needs a person and was not tested.

## Non-goals

- Multiplayer or leaderboards at launch (Daily share cards are enough).
- Monetisation.
- Realistic business simulation (rent, staff).

## Success measures

- A new player finishes the tutorial brief and can say why their score was what it was.
- Scores are stable: the same setup scores within ±2 on repeat.
- A player can improve a score by following a tip (tested on three briefs).

## Risks

- **Scores that feel wrong.** Mitigation: calibrate against hand-judged frames, show reasoning, let players dispute by tuning weights in a dev panel.
- **Gating frustrates explorers.** Mitigation: sandbox has everything unlocked.
- **Frame analysis cost.** One readback per capture is fine; never per frame.

## Open questions

- Career with stakes, or relaxed craft practice? (README question 5.)
- Should briefs be hand-authored only, or can some be generated from templates?
- Should a shot in the Journal be exportable as a portfolio page or a PNG with a caption only?
