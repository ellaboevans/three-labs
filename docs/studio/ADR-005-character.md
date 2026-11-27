# ADR-005 — Character: skinned glTF, a small state machine, grid navigation, targeted IK

Status: **Proposed**

## Context

PRD-004 adds a photographer. The pieces we need are standard in three.js: a skinned mesh, an `AnimationMixer`, actions with `crossFadeTo`, and drei's `useAnimations`. Multiple instances of one skinned model need `SkeletonUtils.clone` so each gets its own skeleton and mixer. Our searches found plenty on clips and crossfades, and **very little on IK or retargeting between different rigs**, so those are the real risks. A state machine for animation is not built in; we write a small one.

## Decision

1. **Model:** one skinned glTF character (≤ 15k triangles, ≤ 60 bones, 1k textures), loaded through the ADR-003 pipeline. One shared skeleton for any future second character.
2. **Animation source:** a **ready-made clip set on a matching rig** rather than retargeting, to avoid the weakest area. Clip list: idle, walk, turn-left, turn-right, crouch-reach, stand-reach-high, camera-raise, shutter, react-good, react-bad, check-screen. Licence verification before choosing a source.
3. **Animation control:** a hand-written finite state machine (idle ↔ walk ↔ action) over `AnimationMixer` actions with timed crossfades. One mixer per character. No third-party animation runtime.
4. **Navigation:** a 2D grid (0.25 m cells) built from prop collision proxies (`_COL` nodes, ADR-003) with A* and path smoothing. Cables and tape are not obstacles. Re-plan when a prop moves. Move speed and turn rate are capped to prevent foot sliding; stride speed is matched to the walk clip.
5. **IK, kept minimal:**
   - **Look-at** for head and eyes (constraint with clamped angles).
   - **Two-bone IK** for arms to reach `grip_*` points. Legs use no IK; feet follow the clip.
   - If hand placement is not convincing, fall back to authored reach clips aimed at standard heights.
6. **Commands:** the character receives commands from the scene document (ADR-004). It walks to `stand_here`, plays a reach clip, and the change is applied at the contact moment. A skip flag applies the change immediately. The document remains the source of truth.
7. **Collision for the player's first-person walk (PRD-004 stage A):** capsule controller on Rapier, already a dependency. The same collision proxies serve navigation.
8. **Budget:** ≤ 1 ms CPU per frame on the Medium tier. Update animation at a reduced rate when the character is far from the camera or off-screen.
9. **Reduced-motion mode:** teleport to the target and play no walk.

## Consequences

- Clear, buildable stages, from walking without a body to a working photographer.
- Assets must follow the rig conventions; a poor choice here is costly to change later, so pick the rig first.
- Grid navigation is simple and predictable but not natural for tight clutter; acceptable for one room.
- IK stays small and may look stiff at awkward grip heights; the clip fallback exists.
- More code paths mean more tests: path-planning tests, state machine tests, and a "skip yields the same document" test.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Retarget stock animations to a custom rig | Weakest area in our research; high effort |
| Full-body IK or procedural walking | Large effort for little visible gain in one room |
| Third-party animation runtime | Another dependency for what a small state machine can do |
| 3D navmesh library | Heavy for a flat floor; revisit if rooms get stairs |
| No character, only the first-person walk | Valid as a stopping point, and is stage A anyway |

## Open questions

- Which rig and which animation set, and under what licence?
- Does the character cast a real shadow (cost) or a blob shadow (cheap) on the Medium tier?
- Do we show the character in the camera view, or hide them as the flags are hidden?
