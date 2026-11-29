# ADR-005 — Character: skinned glTF, a small state machine, grid navigation, targeted IK

Status: **Proposed**. Item 7 (the player's first-person walk) **built in Phase 5 (2026-11-29), awaiting acceptance**; see "Item 7 as built". Nothing else in this ADR is built.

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

## Item 7 as built (Phase 5, 2026-11-29)

Built in `src/studio/walk/` (`proxies.ts`, `walker.ts`, `lap.ts`, `WalkMode.tsx`; tests in `walk.test.ts`). Proposed until the owner accepts it.

- **Rapier, used directly.** `@dimforge/rapier3d-compat` 0.19.2, the exact version `@react-three/rapier` already depends on (so nothing new is downloaded), now declared in `package.json` because the studio imports it. Licence: Apache-2.0 according to its `package.json`; the npm package ships no licence file and the upstream repository was not checked online. The React wrapper's `<Physics>` is not used: the walker needs no simulation step, and the plain library runs unchanged in the Node tests. Rapier's WebAssembly is inlined in its module (nothing is fetched), and the module is loaded only the first time the user walks. Its `init()` logs one upstream console warning ("using deprecated parameters for the initialization function"); it is not an error and is not ours to fix.
- **The capsule.** Radius 0.3 m, 1.82 m tall standing on the floor, eye at 1.6 m (PRD-004), moved by Rapier's kinematic character controller with a 2 cm skin. The floor is flat everywhere, so the walker moves in x and z only: no gravity, no climbing, no steps. Walking 1.4 m/s, Shift 3 m/s, a tenth of a second to start and stop; `dt` clamped to 0.1 s.
- **Collision proxies are written in code, not `_COL` nodes.** The props are procedural (RULES 3), so there are no glTF nodes to read. Each prop's proxy is built from the same placement numbers the prop is drawn from (`src/studio/layout.ts`, new; `room.tsx` and `set.tsx` now read their placements from it, with identical values, so the bake is unchanged). The lights, the camera's tripod, the black cards and the props switch follow the scene document. `_COL` nodes remain the plan for authored GLB props (ADR-003).
- **Every proxy is an upright column** from the floor to at least 2 m (or dropped if wholly above head height). Found while building: a tilted proxy (a softbox angled at the subject) let the controller slide the capsule vertically, and flattening that slide pushed it into the box. With only vertical faces to touch, the walker slides level and cannot be pushed into anything; and you cannot duck under a softbox or a C-stand's arm, which is right. Each step is also checked: a step that would end overlapping anything is halved or refused (wedged into a sharp corner, the controller could otherwise creep in by a fraction of a millimetre).
- **What counts as an obstacle.** Everything drawn between 10 cm and 1.87 m inside the room must be inside a proxy. Below 10 cm you step over things: cables (which bow up to 8 cm between a stand and its power box), gaffer tape, the rug, the foot of the cyc's curve. Above 1.87 m nothing can come within 0.27 m of the eye, so the camera's 0.15 m near plane never cuts into it. A development check (`window.__walk.coverage()`) samples every drawn triangle in that band every 10 cm or so and tests each point against the proxies: **0 uncovered points of about 330,000, in each of seven setups** (the default and all six presets, with different shots, so the tripod and lights move), in both moods.
- **Proxies and the turntable.** One cylinder the turntable's radius, floor to ceiling, holds any product (the widest an import can be is inside it).
- **Not done:** reduced-motion (item 9 is for the character), a walker marker on the floor plan, head bob (left out for comfort), crouching.
