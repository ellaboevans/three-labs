# PRD-004 — The photographer (cameraman) character

Status: Proposed · Depends on: ADR-005, ADR-003, PRD-002 · Related: PRD-003 · Stage A (first-person walk) built in Phase 5 (2026-11-29, accepted). **Phase 7 (2026-11-29, accepted):** the character (stage B, partly) and one directed action, "move a light" (stage C, partly); see "Built so far". Stage D not started. **2026-12-01: "Photographer v2" (a human-looking photographer) requested by the owner and written up below; its spike was approved and run, and **the owner's decision was no-go (2026-12-01)** (ADR-005 "Photographer v2 spike: results", PHASES "Phase 12"). **2026-12-02: the owner reworked the character and asked for it: v2 is the photographer, v1 behind `?crew=v1`; accepted by the owner on 2026-12-02, when they asked for the accepted changes to be merged into `main`** (see "Photographer v2 adopted" at the end; ADR-005 "Photographer v2 adopted").**

## Problem

The studio is empty. A character gives it scale, life and a story, and can become the player's hands: "move the key light left" and watch it happen. It is also the most expensive thing we could add, so it needs a staged plan where each stage is useful on its own.

## Vision

A photographer who works the room. They walk between the tether desk, the lights and the camera, adjust things, look through the viewfinder and take the shot. The player either walks as them (first person) or directs them (third person).

## Stages (each ships alone)

| Stage | What | Needs a character mesh? |
| --- | --- | --- |
| **A. Walk** | First-person walk with collision (capsule), eye height 1.6 m, WASD plus mouse | No |
| **B. Presence** | A character mesh with idle, walk and turn, visible in third person and in the lounge or tether desk as ambient life | Yes |
| **C. Directed** | Player gives commands (move light, change modifier, swap backdrop); the character walks over, plays a reach animation, and the change applies | Yes, plus interaction points on props |
| **D. Working** | Character looks through the camera, takes the shot with recoil and flash, reacts to the score | Yes, plus a few more clips |
| **E. Crew** | An assistant character handles stands and flags | Optional, later |

Stage A has real value on its own and costs very little. It also validates collision and navigation before we spend on art.

### Built so far (Phase 5, 2026-11-29)

Stage A as specified: first person, eye at 1.6 m, W A S D (or the arrow keys) plus the mouse, a capsule that collides with the walls, cyc, turntable, props, stands, softboxes, the camera's tripod and the furniture (ADR-005 "Item 7 as built"). Cables, tape and the rug are stepped over. Not in the scene document: a setup does not remember where you stood. The collision proxies the walk uses are the ones R1's navigation would start from (they are already upright footprints on the floor plan).

### Built so far (Phase 7, 2026-11-29; ADR-005 "Phase 7 as built", Proposed)

- **The character (stage B, partly).**
  - Made in code, no third-party asset (`ASSETS.md`): 22 bones, 2,226 triangles, no texture, one draw call.
  - Idle, walk and turn on the spot are built. At rest the photographer stands behind the shooting camera, facing the set, and walks to the new place when the camera moves.
  - Hidden in Camera view and while you walk in first person.
- **One directed action (stage C, partly): move a light.**
  - The panel's Photographer section asks them to move the selected light to the camera's left or right (15° round the subject), or closer or further (0.5 m).
  - They walk over by grid navigation, take hold of the stand, carry it, let go and walk back. The change is one ordinary `moveLight` command, one undo step, applied when they let go.
  - **Skip** applies it at once; the document ends the same either way (tested).
- **R1 built** (grid and A* from the walker's collision proxies; re-plans when the setup changes). **R2 built differently:** six procedural "clips" crossfaded by a hand-written state machine, not 8–12 recorded clips (ADR-005). **R3 built:** two-bone IK on the gripping arm, and look-at.
  - Not R3's "crouch to adjust a low light": the grip height is clamped to 0.8–1.08 m instead.
- **R5 built:** asynchronous, interruptible, the document is the source of truth, Skip applies the change. **R6 built:** "Reduce motion" (from the system setting at first) makes the photographer appear, never walk.
- **R7:** triangles, bones and texture are within budget. CPU is within 1 ms for typical frames (p99 1.0–1.5 ms) but not for every frame; see PRD-002 "Phase 7 results". **R4** (distance LOD) not built: there is one character.
- **Success measures:**
  - No foot sliding: 0.000 mm measured on the drawn skeleton, and looked at on video.
  - Skipping yields the same document: tested for every light and direction in two setups, and in the browser.
  - **"Command to applied change under 6 s on average": not met.** Mean 11.0 s in the default setup (6.7–15.7 s). The walk from behind the camera to a light, and round the set, is 2–13 m at a brisk 1.4 m/s. Options for the owner: a resting place nearer the set, or accept the walk (Skip exists).
- **Not built:** crouch, check the tether screen, raise the camera and shoot, reactions, other directed actions, interaction points in glTF.

## Behaviours (stage B to D)

- Idle (breathing, weight shift), Walk, Turn in place, Stop at target.
- Look at target (head and eyes follow the subject or the player's cursor).
- Reach: hands to a light-stand grip, flag or camera.
- Crouch to adjust a low light; lift to adjust a high one.
- Raise camera to eye, hold, shutter flinch.
- Check tether screen.
- React: nod, thumbs up, shrug, depending on the score.

## Interaction points

Each prop declares points in its glTF: `grip`, `handle`, `mount`, `stand_here`. The character reads them to know where to stand and where to put hands. This is the same data the game layer uses for "gear" (ADR-003, ADR-004).

## Requirements

- R1. Navigation on a grid or simple navmesh generated from prop collision proxies. Path follows around stands and cables.
- R2. Motion: clip library of 8–12 clips, crossfaded by a small state machine (ADR-005).
- R3. Reach targets via two-bone IK on the arms and look-at on the head (ADR-005).
- R4. One character visible at a time at full detail; distance LOD.
- R5. Commands are asynchronous and interruptible; the scene document is the source of truth and the character is a visualiser of changes (ADR-004). Skipping the animation applies the change immediately.
- R6. Reduced motion option: character teleports, no walking.
- R7. Budget: ≤ 15k triangles, ≤ 60 bones, one 1k texture set, ≤ 1 ms CPU per frame on the Medium tier. **Replaced for v2 by R13 (2026-12-02, with the owner's adoption of v2): ≤ 35k triangles, ≤ 90 bones, ≤ 5 draw calls, ≤ 30 MB GPU memory, ≤ 1 ms CPU at p95.** R7 still describes v1, kept behind `?crew=v1`.

## Asset questions

- Character source: commissioned, CC0 or marketplace. Licence must permit web distribution. **To verify before choosing** (we did not confirm licence terms for any specific library). *Answered 2026-12-01 (v2): MPFB2 / MakeHuman, CC0, read at the source; Rocketbox (MIT) as the fallback; commissioning as the top route. Most libraries forbid a downloadable file and are ruled out (ADR-005 "Photographer v2").*
- Animation source: a stock library retargeted to our rig, or authored in Blender. *Answered 2026-12-01 (v2): Quaternius UAL 1 and 2 (CC0) for the base; the photographer's own motions captured from the owner; retargeted before shipping.*
- Appearance: neutral, no real person's likeness, diverse options later. *Still open for v2: the owner has not said how he should look.*

## Non-goals

- Cloth or hair simulation.
- Speech or dialogue systems.
- Free-form character customisation.
- Crowd.

## Success measures

- Stage A: walk the room at the target frame rate with no clipping through props.
- Stage C: from command to applied change takes under 6 seconds on average and never blocks the UI.
- No obvious foot sliding at walking speed (checked on video).
- Skipping the animation always yields the same final scene state.

## Risks

- **Retargeting and IK are the hard parts.** Our searches found tutorials on clips, mixers and crossfades but little on IK or retargeting between rigs. Mitigation: start with pre-authored clips and a simple two-bone solver; choose a rig whose animations come ready-made.
- **Uncanny valley.** Mitigation: stylised but proportionate; never close-up faces.
- **Scope.** Mitigation: ship Stage A, then decide.

## Photographer v2: looks and moves like a person (2026-12-01; Proposed, spike approved)

### Problem

The Phase 7 photographer does his job (walks, plans a path, grips a stand, never slides a foot), but he does not look like a person. He has no face, his body is boxes and cylinders, and his upper body is posed by a few procedural layers. The owner: he reads as "some kind of component that has been put together", where he should look like a person "in everything that it does".

### The target (the owner, 2026-12-01)

**A good game character**: a believable, stylised-realistic man, seen from about 1 to 15 m, with a face, hands, clothes and hair, who moves like a person. The reference is the way GTA characters are built (a real body, a real face, motion from real movement), **at the quality a browser can carry**. That means a good game character of the PS3-to-early-PS4 era, **not GTA V's close-ups**. Not a cartoon, and not toon-shaded: he must answer the studio's lights as the products do.

### What "like a person" means here

- **At rest:** he breathes, shifts his weight now and then, blinks, and his eyes move before his head does. He stands still when nothing is happening near the camera, and stops entirely when he is off screen.
- **Moving:** he starts and stops walking with weight, turns the way people turn (feet first for a large turn), and slows into a stand. Planted feet never slide (kept from v1).
- **Working:**
  - takes a light stand by its column and carries it (v1's job, now with a human body);
  - raises the camera to his eye, holds, presses the shutter and lowers it;
  - looks at the tether screen;
  - small reactions: a nod, a shrug.
- **Face:** alive but quiet. Blinks, eye movement, a little brow and mouth. He does not talk.

### Requirements (v2)

- **R8. Looks.**
  - A human body with a face, eyes that blink and look, hands with fingers, clothes with folds, and hair.
  - Stylised-realistic: proportions slightly simplified, never cartoon or toon. No real person's likeness, **except the studio's maker, who asked for the photographer to be modelled on them and consented (2026-12-02)**. Nobody else's.
  - Seen from 1 m he must not look uncanny, and **he must look good** (the owner, 2026-12-01): fit, well-groomed, neatly dressed. Judged by the owner.
- **R9. Moves.**
  - Motion from real or carefully hand-made human movement, layered over the v1 system: the footstep planner still places the feet, arm IK still finds the grip, and look-at still aims the head.
  - The behaviours above, in stages (below). Deterministic, as now (RULES 29).
- **R10. The face** uses about 10 shapes (blinks, brows, smile, jaw, lip press, squint) and eye bones, on a seeded schedule. No speech.
- **R11. Sources.**
  - Every model, texture and clip comes from a source whose licence allows a public `.glb` (CC0 or MIT preferred, read at the source).
  - Each is recorded in `ASSETS.md` before use (RULES 28f, 39). No Mixamo, MetaHuman or other "embedded only" assets.
  - Motion captured from the owner is the owner's.
- **R12. Idle cost.**
  - While only the idle plays, he asks for at most about 12 frames a second, and only when on screen and within about 12 m. Otherwise nothing renders (RULES 23).
  - "Reduce motion" turns idle motion off.
- **R13. Budget (replaces R7 for v2 since 2026-12-02; Proposed):**
  - ≤ 35,000 triangles, ≤ 90 bones, ≤ 5 draw calls (plus his shadow), ≤ 30 MB GPU memory, ≤ 1 ms CPU per frame at p95 on Medium.
  - Download measured and reported.
- **R14. Light.** He picks up the room's baked light where he stands (a light probe from the bake) and has a contact shadow, so he does not look pasted on. Exposure matched to the room.
- **R15. Unchanged from v1:**
  - hidden in Camera view, in first person, in the Render and from the analyser;
  - not in the scene document;
  - Skip still yields the same document;
  - the directed action still applies one command.

### Stages (each is judged before the next)

| Stage | What | Who | Ships? |
| --- | --- | --- | --- |
| **V1. Spike** *(run 2026-12-01; **the owner's decision: no-go.** V2 to V4 do not start: ADR-005 "Photographer v2 spike: results")* | An MPFB character (CC0) with the base idle and walk from Quaternius UAL (CC0), in the studio behind a development switch; measured and judged | Body: the owner, in Blender on their machine (`briefs/photographer-v2-blender.md`). Clips, code and measurement: here | No: a go/no-go |
| **V2. Alive** | The face (blink, eyes, brows), breathing and weight shifts, the light probe and contact shadow, the idle policy | Here | After acceptance |
| **V3. His own motions** | Camera to eye and shutter; grip and carry a stand; look at the screen; turns. Captured from the owner on a phone, finished by hand | The owner acts; here cleans up and retargets | After acceptance |
| **V4. Replace v1** | v2 becomes the photographer; v1's procedural body is retired | Here | After acceptance |

If the spike says no, the fallbacks are Rocketbox (MIT, dated look) or a commissioned character, both within the same plan.

### Non-goals (v2)

Unchanged: no cloth or hair simulation, no speech or dialogue, no free-form customisation, no crowd. Also: no close-up cinematic quality, no subsurface-scattered skin, no toon shading.

### Success measures (v2)

- **The owner's judgement**, in both moods at 1, 5 and 12 m, beside v1: he reads as a person, not a mannequin.
- **No foot sliding:** 0 mm on planted feet, as v1.
- **Budget:** R13 measured on the real GPU.
- **Idle:** about 12 frames a second at most while he idles in view; 0 off screen; 0 with reduce motion.
- **Licences:** every asset in `ASSETS.md` with its licence as read, before use.

### Open questions for the owner

1. ~~**His appearance.**~~ **Answered by the owner, 2026-12-01: "He should look good."** So the default stands, and looking good is part of what the spike is judged on: an adult man of about 1.77 m, fit and well-proportioned, with good posture and a pleasant, ordinary face (nobody in particular). Dark skin (the CC0 `mindfront_skin_male_african_middleage`), short neat hair, and a dark polo shirt or T-shirt with plain dark trousers. The brief asks for up to three variations of the face, and the owner picks.
2. **Capture for V3:** which phone capture tool. Most need a paid month for commercial rights.
3. **Commission later** if the spike's body or clothes are the weak point?

### The spike, in short (2026-12-01)

Run with `?crew=v2` in development. **From 5 m and beyond, and walking, he reads as a person; at about 1 m he does not yet "look good"** (R8): the face is angular and dark, skin shows through the shirt when he moves, the hair is a cap, and nothing moves at rest. Planted feet do not slide (0.0005 mm as drawn), he costs 0.2 ms a frame, and he is inside the proposed budget except for draw calls (8 against 5). The hand does not reach the light stand, which was already true of v1 and now shows. My recommendation was to go after a second Blender pass on the head, clothes, hair and materials. **The owner decided no-go on 2026-12-01:** v1 stays, R7's budget stands (R13 does not replace it), and the requirements R8 to R15 above stay Proposed and unbuilt. The owner did not say what should happen instead. Details, numbers and pictures: ADR-005 "Photographer v2 spike: results".

### Photographer v2 adopted (2026-12-02)

The owner reworked the character on their machine (modelled on themselves, by their choice; their own idle; the UAL walk tuned) and asked for it on the `studio-big-studio` branch: **v2 is the photographer**, with v1 behind `?crew=v1` and standing in while v2 loads or if it cannot. Where each requirement stands (numbers and method: ADR-005 "Photographer v2 adopted"):

| | Status |
| --- | --- |
| R8 Looks | The owner's own character; accepted by the owner on 2026-12-02. Hands with fingers, clothes, hair, beard, glasses |
| R9 Moves | Built: the owner's idle and the tuned walk over the v1 planner; feet 0.00025 mm at most; the hand reaches the stand by leaning when it must (up to 55 mm off when even the full lean is short, v1 224 mm). Jobs stay deterministic; the idle's phase at rest follows the time he has been seen |
| R10 Face | Blinks built (seeded schedule, eyes open with "Reduce motion"). Brows, smile, jaw, squint and press shapes are served but not driven yet; no eye bones |
| R11 Sources | ASSETS.md "Photographer v2: the photographer" |
| R12 Idle cost | Built: 12 frames a second only when drawn, in view, within 12 m, no job, the tab in front, and not with "Reduce motion"; 0 otherwise (measured) |
| R13 Budget | Met: 22,016 triangles, 53 bones, 1 draw call, +26.3 MB, 0.2 ms at p95, 1.46 MB |
| R14 Light | Not built: the mood's fill light and v1's contact shadow, as v1 |
| R15 | Unchanged |

Stages: V1 done, **V2 "Alive" partly** (blinks and idle; not the eyes, brows or light probe), V3 not started (his own captured motions), **V4 partly** (v2 is the photographer; v1's code is kept, not retired).

