# ADR-005 — Character: skinned glTF, a small state machine, grid navigation, targeted IK

Status: **Proposed**. Item 7 (the player's first-person walk) built in Phase 5 (2026-11-29, accepted); see "Item 7 as built". **Phase 7 (2026-11-29, awaiting acceptance):** the character, grid navigation, the animation state machine and one directed action are built, **with three deviations from this decision** (a procedural character instead of a skinned glTF, procedural clips instead of `AnimationMixer` actions, and planted feet with leg IK instead of "feet follow the clip"); see "Phase 7 as built". Also Proposed.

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

## Phase 7 as built (2026-11-29)

Built in `src/studio/crew/` (`rig.ts`, `nav.ts`, `fsm.ts`, `body.ts`, `director.ts`, `PhotographerModel.tsx`; tests in `crew.test.ts`). Proposed until the owner accepts it.

**Source and licence (asked before building).** The character and all its motion are written in this repository. No third-party model, clip, texture, font or runtime; nothing is downloaded. Recorded in `ASSETS.md` as the project's own work. This follows RULES 3 (procedural first) and the README decision "Everything procedural for now".

### Deviations from the decision above, and why

1. **§1 Model: procedural, not a skinned glTF.** One `SkinnedMesh` built in code from simple shapes with vertex colours: 22 bones, 2,226 triangles, no texture, one draw call, plus one for a soft contact shadow. It is marked to cast a shadow from the key light; whether that adds a draw in the shadow pass depends on where it stands, and the measured scenes showed none. There is no glTF to load through the ADR-003 pipeline. Stylised, no face.
2. **§2–3 Animation: procedural clips crossfaded by a hand-written state machine, not `AnimationMixer` actions.** Without a ready-made clip set there are no clips for a mixer to play. The state machine (`fsm.ts`) has six states (idle, turn, walk, reach, carry, release), a transition table, and a timed crossfade on every change. Each state is an upper-body "clip" given by four layer weights: arm swing, grip, look and lean.
3. **§5 Legs: planted feet with two-bone leg IK, not "feet follow the clip".**
   - A footstep planner keeps each foot fixed on the floor until it is due to step. It then swings the foot to where the body will be when it lands, re-aimed on every step.
   - Two-bone IK puts the legs on the feet, and the pelvis drops as far as the legs need.
   - Clips played by speed-matching slide on curves and when speeding up; a planted foot cannot slide, whatever the body does. The ADR listed "procedural walking" as too much effort; without authored clips it was the only way to meet "no foot sliding".
   - Arms keep the decision as written: two-bone IK to the light stand's grip, and look-at on the neck and head.

### As decided, with details

- **Navigation (§4).**
  - The grid has 0.25 m cells. The obstacles are the walker's own collision proxies (`walk/proxies.ts`), measured through a 0.1 m distance field so the body's 0.3 m clearance is exact. Planning uses A* with no corner cutting, then string pulling.
  - A goal it cannot reach gives a path to the nearest reachable spot, never a failure.
  - When the setup changes during a walk, it plans again once the change has settled for 250 ms.
  - Costs (Node, Apple M3): about 2 ms to build the field, which is cached per setup, and about 0.8 ms to plan a path.
- **One directed action (§6): "move a light".**
  - The panel's Photographer section has Camera left, Camera right, Closer and Further for the selected light: 15° round the subject, or 0.5 m in or out, with a drag's limits.
  - The command is computed when it is asked for. The photographer walks to the stand and stands in the gap beside its rear leg. They take the column, carry the light (drawn as a drag preview, not in the document), and let go, which applies the command as one undo step. Then they go back to their place.
  - **Skip** applies the same command at once. Anything that conflicts with a light still in hand finishes the job the same way first: a preset, another move of that light (including dragging it), undo, redo, or a new setup. Other changes go ahead around the work.
  - Taking a picture, and starting to walk in first person, finish the job first.
- **Where the photographer rests.** Just behind the shooting camera, facing the subject: a function of the scene document. The same document still draws the same picture (RULES 29). When the camera moves they walk to the new place; when hidden, or with reduced motion, they appear there.
  - Changed during the phase: the tether desk was tried first. It is about 12 m of path from the key light, so the command-to-change time was about 18 s.
- **Reduced motion (§9).** A "Reduce motion" checkbox. It starts from the system's `prefers-reduced-motion` and is kept in this device's preferences, read strictly. With it on, the change applies at once and the photographer appears beside the moved light, holding it, for one second, then appears back in their place. They take no steps at all (tested).
- **Visibility.** Hidden in Camera view, so captures, the review's analyser and its ID pass never see them. Hidden while walking in first person. The coverage check skips hidden meshes, so `__walk.coverage()` is unaffected.
- **Rendering on demand (RULES 23).** Frames are asked for only while the photographer moves or settles. At rest nothing runs.
- **Determinism (RULES 29).** Everything runs on a fixed 1/120 s step. The same request from the same state plays out identically: tested on the whole path.

### Measured (details in PRD-002 "Phase 7 results" and `perf/phase7-2026-11-29-apple-m3/`)

- **Foot slip:** 0.000 mm for planted feet. Measured in Node on the solved skeleton (every light and direction in two setups, a circle, a turn on the spot), and in Chrome on three.js's own bones as drawn.
- **CPU per frame at Medium (Chrome, Apple M3):** posing the photographer costs p50 0.2 ms, p95 0.5–0.6 ms, p99 1.0–1.5 ms. A few single frames per job take 2–7 ms, at the moments a path is planned. In one of five recorded jobs, one frame after the job had ended took 15.8 ms; its cause was not found. The ≤ 1 ms budget holds for typical frames, not for every frame.
- **Request to change:** 6.7–15.7 s in the default setup (mean 11.0 s over 12 requests). PRD-004's "under 6 seconds on average" is **not met**. The limit is distance: 2–13 m of path at a brisk 1.4 m/s, round the set.

### Not built

- PRD-004's other behaviours: crouch for low lights, check the tether screen, raise the camera and shoot, react to the score.
- Interaction points declared in glTF (`grip`, `stand_here`): the stand's grip and standing place are computed from the same numbers `softbox.tsx` draws it from.
- Distance LOD (R4): there is one character.
- Re-planning the carry itself around obstacles: the light is carried in a straight line, as a drag would move it.
