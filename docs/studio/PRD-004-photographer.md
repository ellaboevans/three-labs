# PRD-004 — The photographer (cameraman) character

Status: Proposed · Depends on: ADR-005, ADR-003, PRD-002 · Related: PRD-003 · **Stage A (first-person walk) built in Phase 5 (2026-11-29), awaiting acceptance**; see "Built so far". Stages B to D not started.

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
- R7. Budget: ≤ 15k triangles, ≤ 60 bones, one 1k texture set, ≤ 1 ms CPU per frame on the Medium tier.

## Asset questions

- Character source: commissioned, CC0 or marketplace. Licence must permit web distribution. **To verify before choosing** (we did not confirm licence terms for any specific library).
- Animation source: a stock library retargeted to our rig, or authored in Blender.
- Appearance: neutral, no real person's likeness, diverse options later.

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
