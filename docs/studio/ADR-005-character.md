# ADR-005 — Character: skinned glTF, a small state machine, grid navigation, targeted IK

Status: **Proposed**. **2026-12-01: "Photographer v2" (a human-looking character) proposed, and its spike approved by the owner and then run; see "Photographer v2" and "Photographer v2 spike: results" at the end. **The owner's decision: no-go (2026-12-01). v1 stays the photographer; the spike is kept behind its development switch as a record.** **2026-12-02: reversed by the owner with a reworked character: v2 is the photographer, and v1 stays one switch away (`?crew=v1`); see "Photographer v2 adopted" at the end. That section is accepted by the owner on 2026-12-02, when they asked for the accepted changes to be merged into `main`.** Item 7 (the player's first-person walk) built in Phase 5 (2026-11-29, accepted); see "Item 7 as built". **Phase 7 (2026-11-29, accepted):** the character, grid navigation, the animation state machine and one directed action are built, **with three deviations from this decision** (a procedural character instead of a skinned glTF, procedural clips instead of `AnimationMixer` actions, and planted feet with leg IK instead of "feet follow the clip"); see "Phase 7 as built". Also Proposed.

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

## Photographer v2: a human-looking character (2026-12-01; Proposed, spike approved)

### Context

The owner finds the Phase 7 photographer unconvincing: no face, blocky parts, "some kind of component that has been put together". The request is a photographer who looks and moves like a person in everything he does, in the spirit of how GTA characters are built. A research pass on 2026-12-01 covered where such a character and its motion can come from, under what licences, and what the browser can carry (sources at the end of this section).

**The owner's decisions (2026-12-01):**

1. **Target:** "a good game character" is acceptable. That means a believable stylised-realistic human seen from 1 to 15 m, roughly the quality of a good game character of the PS3-to-early-PS4 era. It is **not** GTA V close-up quality: no browser demo at that level was found, and its skin, hair and cloth techniques are out of reach here.
2. **A spike first**, approved. **Blender is not installed on this machine.** The owner runs Blender on another machine, possibly through an MCP server that lets an assistant drive it, and shares the results. The steps are written for that in `briefs/photographer-v2-blender.md`.
3. **Write it into PRD-004 and this ADR now**, before the spike.

### What the research found

**The one hard constraint is licensing.** The studio is a static site, so the character's `.glb` is a public file anyone can download. Most character and motion libraries allow use "in a game" but forbid making the file itself available.

| For | Ruled out (licence) | Usable |
| --- | --- | --- |
| The body | Mixamo characters; MetaHuman (Epic's terms read as forbidding distribution "in source format"; not resolved); Daz (content must be "not available to end users in their native formats"); Renderpeople; Fab; Reallusion (likely); Ready Player Me (reported shut down 2026-01-31, and non-commercial) | **MPFB2 / MakeHuman: CC0** (read: "All core assets are shared under Creative Commons, CC0 … you are free to do as you see fit"). **Microsoft Rocketbox: MIT** (read). Commissioning, with full rights assigned in writing |
| The motion | Mixamo animations (Adobe's own forum lists "any type of free distribution of character or animation raw files" as not allowed); Rokoko's library; ActorCore; Mocap Online; LAFAN1, AMASS, Bandai Namco (non-commercial) | **Quaternius Universal Animation Library 1 and 2: CC0** (read on the pack pages, 120+ and 130+ clips, hand-animated, glTF). CMU mocap (free, rough; may be used in a product, not resold). Motion captured from the owner on a phone |

- **No ready-made "photographer" motion exists anywhere searched.** Raising a camera to the eye, pressing the shutter and lowering it, and gripping and carrying a light stand, must be captured or animated by hand.
- **Phone capture** (Rokoko Vision, DeepMotion, Uthana and others) exists. Free tiers are small (seconds a month), commercial rights usually need a paid tier, and none capture fingers. All of this is from the research pass; none was tried.
- **The browser is not the limit.** In three.js r187 as installed (files read):
  - skinning uses a bone texture with no fixed bone cap (`src/objects/Skeleton.js`);
  - morph targets are packed in one texture with no 8-target limit (`src/renderers/webgl/WebGLMorphtargets.js`);
  - `AnimationMixer` has crossfades and additive blending (`src/animation/AnimationUtils.js`, `makeClipAdditive`);
  - `SkeletonUtils.retargetClip` exists (`examples/jsm/utils/SkeletonUtils.js`);
  - light-probe grids exist (`examples/jsm/lighting/LightProbeGrid.js`, `LightProbeGridWebGL.js`);
  - `GLTFLoader` reads KTX2 textures and meshopt compression (`examples/jsm/loaders/GLTFLoader.js`), and the Basis transcoder ships in the package (`examples/jsm/libs/basis/`, 527 kB of WebAssembly).
- **What the browser does not have:**
  - real skin subsurface scattering on WebGL2 (the node-material version is experimental, direct lights only);
  - shadows from `RectAreaLight` (`src/lights/RectAreaLight.js`: "There is no shadow support"), the softboxes' light type;
  - per-bone animation masks and root motion (done by filtering tracks and by the existing planner).
- **Toon shading was considered and rejected.** A toon material ignores the environment and the softboxes, so the character would stop answering the lights the user moves. In a lighting studio that is a functional loss. Half-toon looks are also the least appealing (McDonnell et al., 2012).

### Decision (Proposed; the spike decides)

1. **The body: MPFB2 (CC0), built once in Blender on the owner's machine.**
   - Use only packs whose page says CC0 (checked on 2026-12-01): MakeHuman system assets (body, eyes, low-poly proxies), Skins 02 (`mindfront_skin_male_african_middleage`), Shirts 01, Pants 01, Shoes 01, Hair 01, Eyebrows 01, Eyelashes 01, Faceunits 01. Never a CC-BY pack without the owner's say and a credit line.
   - MPFB's **GameEngine** rig and **GameEngine** skin type (both documented by MPFB as the choice for export), and its **Export copy** step (bakes modelling shapes, applies masks, deletes helper geometry, adds the 54 ARKit face shapes).
   - **Fallback:** Rocketbox (MIT), already rigged and light but dated in look. **Top route:** commission, with MPFB as the placeholder.
2. **No real person's likeness** (PRD-004). An adult man of about 1.77 m, the current photographer's height. **Appearance (the owner, 2026-12-01): "He should look good"**: fit and well-proportioned, well-groomed, neatly dressed, a pleasant ordinary face; dark skin, short hair (PRD-004 open question 1).
3. **Motion:**
   - Quaternius UAL 1 and 2 (CC0) for the base: idle, walk, crouch, pick-up, push, sit, nod.
   - The signature motions are captured from the owner later and finished by hand: camera to eye, grip and carry a stand, look at the tether screen, idle weight shifts, turns.
   - No Mixamo, MetaHuman, Rokoko-library or other "embedded only" motion.
4. **Retargeting happens before shipping, never in the browser at run time.**
   - The spike tries a build-time Node script on this machine with three.js's own `SkeletonUtils.retargetClip`. It writes one clips-only `.glb` for the character's skeleton.
   - If that is not good enough, a second Blender brief does it on the owner's machine (constraints, then bake).
5. **Runtime: the existing system keeps authority, and clips add the human part.**
   - In-place clips play through `AnimationMixer` and drive the pelvis, spine, arms and head.
   - The footstep planner and two-bone leg IK still place the feet (keeping 0 mm slip on planted feet), with the clip's step phase tied to the planner.
   - Arm IK blends in by weight over reach clips, so the hand lands on the real grip. Head look-at stays. Breathing is an additive layer.
   - The fixed 1/120 s step and determinism stay (RULES 29).
   - No motion matching (no maintained JavaScript implementation; far too much for one character in one room). No CCD IK (`CCDIKSolver` has no pole vector; the analytic two-bone solver stays).
6. **Face: alive, not talking.**
   - A separate head mesh carries about 10 of the ARKit shapes: blink left and right, brow up and down, smile, jaw, lip press, squint. Eye and jaw bones as well.
   - A seeded (`mulberry32`) scheduler for blinks and eye movements.
   - No speech, visemes or teeth work: the mouth stays closed.
7. **Materials without new GLSL** (RULES 26): `MeshPhysicalMaterial` with sheen on cloth and clearcoat on the eyes, lowered skin specular, no transmission or subsurface scattering, opaque hair (no sorting).
8. **Budget, proposed in place of PRD-004 R7:**
   - **≤ 35,000 triangles, ≤ 90 bones** (with fingers, eyes and jaw), **≤ 5 draw calls** (twice that with its shadow), **≤ 30 MB of GPU memory**, **≤ 1 ms CPU per frame at p95**.
   - The old budget (15k triangles, 60 bones, one 1k texture set) is the size of a mobile avatar, too small for a believable face and hands at 1 m.
   - Headroom in the widest view: 178 of 200 draw calls today, less the current photographer's 2.
   - **Textures:** with no KTX2 encoder in the project (ADR-003), a 2k albedo + normal + ORM set is about 64 MB uncompressed, over the 30 MB limit. So the spike uses 1k maps (about 16 MB for a set) and measures. Adopting KTX2 (about 4× smaller on the GPU) needs an encoder (KTX-Software), a separate go-ahead.
9. **Idle: a person who breathes and blinks, without breaking "nothing renders at rest"** (RULES 23).
   - While only the idle plays, frames are asked for at a throttled rate (about 12 a second) and only while the character is on screen and within about 12 m. Otherwise he holds still and nothing renders.
   - "Reduce motion" means no idle motion at all.
   - If adopted this is a change to RULES 23 and gets its own note there.
10. **Lighting: he must not look pasted on.** The room's light is baked, and the character is not.
    - Fill from a spherical-harmonics light probe sampled from the baked room at his position (r187's `LightProbeGrid`, or one `LightProbe` interpolated on the CPU).
    - A cheap contact shadow under the feet (not a second depth pass).
    - Exposure matched to the room.
    - Decided by the spike; it touches RULES 25b ("no live room lights"), since a light probe is not a light but changes how the character is lit.
11. **Pipeline:** Blender exports `.glb` with WebP textures. Then `gltf-transform` (MIT): dedup, prune, resample, meshopt. Reduce triangles in Blender, never in `gltf-transform`, which can break shape keys (its issue #822 is open). Every file is recorded in `ASSETS.md` (source, author, licence as read, date, SHA-256) before it is used (RULES 28f, 39). The `.blend` stays on the owner's machine.
12. **Hidden where he is hidden today:** Camera view, first-person walking, the Render, the analyser. Not in the scene document.

### Against the earlier decisions

- If adopted, this **reverts Phase 7's first two deviations**: a skinned glTF character again (§1), and recorded clips through `AnimationMixer` (§2–3). It **keeps the third**: planted feet with leg IK, now laid over clips.
- It **revises §1's budget** and PRD-004 R7, and fills in the open questions "which rig and which animation set, under what licence" (MPFB GameEngine rig; Quaternius UAL plus capture; CC0).
- **RULES 3** (procedural first) and **RULES 28f** (a character or animation from outside the repository needs its source and licence recorded and the owner's go-ahead) are met for the spike by the owner's go-ahead of 2026-12-01, and both rules now say so. The README's "no Blender work" decision is changed: Blender work happens on the owner's machine.

### The spike (approved 2026-12-01; definition of done in PHASES "Phase 12")

- **On the owner's machine, in Blender with MPFB:** build the character and export it with a measurement report and four screenshots. Step by step: `briefs/photographer-v2-blender.md`, with its measurement script `scripts/blender/photographer-v2-report.py`.
- **On this machine:**
  - Download UAL 1 (CC0), read the licence file in the download, and record it in `ASSETS.md` before use.
  - Retarget the idle and walk onto the character at build time.
  - Show him behind a development switch only, replacing the procedural body with the feet still from the planner.
  - Measure on the real GPU (draw calls, triangles, GPU memory, CPU per frame, download size, idle frame rate) and look at him in both moods at 1, 5 and 12 m, beside the current one.
  - Report a go or no-go.
- **Nothing reaches the studio's normal path** until the owner accepts.

### Risks

1. **An uncanny face.** Keep proportions slightly stylised and expressions small; judge at 1 m first.
2. **"MakeHuman look"** in clothes and hair (the CC0 packs are the plainer ones). Accept for the spike; commission later if it is the weak point.
3. **Motion still reads as stiff.** The CC0 clips are hand-animated, and single-camera phone capture is rough and has no fingers. This is the least certain part.
4. **Clips fighting planted feet** (knee pops, pelvis drift). The planner keeps authority; the clip's pelvis offset is clamped.
5. **Cost and battery** from an idle that breathes. Throttled, stopped off-screen and far away, measured.
6. **Licence drift.** Quaternius published a stricter general licence on 2026-08-28 ("You may not … redistribute the Assets … as a standalone asset"), while the UAL pages still say CC0. Keep the licence file from the download and record the page's wording and date in `ASSETS.md`.

### Not verified

- **Not tried:** no character or clip was downloaded or looked at.
- **Not measured:** every cost above is from reading three.js's code and arithmetic.
- **Not opened** (blocked): Adobe's live Mixamo FAQ, Epic's EULA and content licence, and several capture tools' terms.
- **MPFB's real output is unknown:** its triangle and bone counts on export, and whether the 54 face shapes survive its "Export copy" with the low-poly proxy.
- **Price guides for commissioning** ($1,500–8,000) come from marketing blogs, not rate cards.

### Sources (read on 2026-12-01; secondary sources marked)

- **MakeHuman and MPFB:**
  - [Licence](https://static.makehumancommunity.org/about/license.html); [can I sell models](https://static.makehumancommunity.org/mpfb/faq/can_i_sell_models.html)
  - [asset packs and their licences](https://static.makehumancommunity.org/assets/assetpacks.html); [Skins 02](https://static.makehumancommunity.org/assets/assetpacks/skins02.html); [Hair 01](https://static.makehumancommunity.org/assets/assetpacks/hair01.html); [Shirts 01](https://static.makehumancommunity.org/assets/assetpacks/shirts01.html); [Faceunits 01](https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html)
  - [getting started](https://static.makehumancommunity.org/mpfb/docs/getting_started.html) (Blender 4.2 or later; installed from the extensions platform); [rigs](https://static.makehumancommunity.org/mpfb/docs/characters/rig.html); [skin types](https://static.makehumancommunity.org/mpfb/docs/characters/skin.html); [proxies](https://static.makehumancommunity.org/mpfb/docs/assets/concept_proxymeshes.html); [Export copy](https://static.makehumancommunity.org/mpfb/docs/exporting/export_copy.html)
- **Microsoft Rocketbox:** [LICENSE](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md), [README](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/README.md)
- **Quaternius:** [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html), [UAL 2](https://quaternius.com/packs/universalanimationlibrary2.html), [Quaternius Asset License](https://quaternius.com/license.html)
- **Mixamo:** [Adobe community FAQ thread](https://community.adobe.com/t5/mixamo-discussions/mixamo-faq-licensing-royalties-ownership-eula-and-tos/td-p/13234775) (a forum post by Adobe staff; the official FAQ was not reachable)
- **Others, from the research pass (not re-read):**
  - [MetaHuman licence page](https://www.metahuman.com/en-US/license); [Daz EULA](https://www.daz3d.com/eula); [Renderpeople terms](https://renderpeople.com/general-terms-and-conditions/); [Reallusion content EULA](https://www.reallusion.com/license/content.html)
  - [CMU mocap](https://mocap.cs.cmu.edu/); [Rokoko terms](https://www.rokoko.com/terms-of-use); [DeepMotion FAQ](https://www.deepmotion.com/faq)
  - [VRChat avatar budgets](https://creators.vrchat.com/avatars/avatar-performance-ranking-system/); [Rocketbox paper](https://www.frontiersin.org/journals/virtual-reality/articles/10.3389/frvir.2020.561558/full); [McDonnell et al. 2012](https://www.scss.tcd.ie/rachel.mcdonnell/papers/Siggraph2012a.pdf); [glTF-Transform issue #822](https://github.com/donmccurdy/glTF-Transform/issues/822)
  - Ready Player Me's closure is from press reports ([Variety](https://variety.com/2025/digital/news/netflix-acquires-ready-player-me-games-avatar-creation-1236612915/)), secondary.

## Photographer v2 spike: results (2026-12-01; the owner's decision: no-go)

Evidence: `perf/photographer-v2-spike-2026-12-01-apple-m3/` (stills, a video, the harness files, `measurements.json`). Sources and licences: `ASSETS.md` "Photographer v2 spike", recorded before use.

### What was built

- **The body**, by the owner in Blender 5.3 with MPFB 2.0.18 from the brief: 18,004 triangles in 8 skinned meshes, 53 bones, 52 face shapes, CC0 throughout. Two changes on the owner's machine, both recorded in `ASSETS.md`: the system brows and lashes in place of the brief's (which alone were 30,834 triangles), and a workaround for an MPFB "Export copy" failure.
- **`scripts/crew-build.mjs`** makes the served file, `public/studio/crew/photographer-v2.glb` (1,984,052 bytes, from 4,151,672):
  - textures scaled to 1024 px (skin, shirt), 512 px (trousers, boots, hair) and 256 px (eyes, brows, lashes);
  - the eight alpha-blended, double-sided materials made opaque, or cut-outs for hair, brows and lashes;
  - the library's `Idle_Loop` and `Walk_Loop` retargeted onto his skeleton at build time. The two rigs turned out to use the same bone names, so the map is one to one. Two runs give the same bytes.
- **`src/studio/crew/v2/rigV2.ts`**: the planner's override. After the clips pose him, the pelvis, legs and feet are put where the v1 body says (the ball of each foot exactly on v1's), with leg IK on his own bone lengths; the gripping arm and the head's look are added as v1 does them.
- **`PhotographerV2.tsx`**, development only, behind `?crew=v2`. The director, the body and the job are untouched. Without the switch nothing of v2 is loaded or requested (checked in the browser, and a test holds the gate).

### Different from the decision above

1. **§4: the clips are inside the character's file, not a separate clips-only file.** One fetch, and the channels point at his own bones. A separate file is still the right shape when there are more clips than one character needs at once.
2. **§5: clip time is set from the body's state, not advanced by a clock.** `AnimationMixer` still blends the two clips, but the walk's time is the feet's swing phase and the idle's is the body's own time. This keeps "the same request plays out the same way" (RULES 29) without a second clock. Not covered by a test of its own.
3. **§9: no running idle.** At rest he holds one frame of the idle clip and asks for no frames, as v1 does. `&idle=12` runs the idle at 12 frames a second only to measure it.
4. **§10: no light probe or contact shadow beyond v1's.** He is lit as v1 is: the mood's fill and the softboxes.

### Measured (Apple M3, Medium, bottle, Noir; v1 and v2 minutes apart)

| | Proposed (§8) | Measured | |
| --- | --- | --- | --- |
| Triangles | ≤ 35,000 | **18,004** | inside |
| Bones | ≤ 90 | **53** | inside |
| Draw calls | ≤ 5 | **8**, plus v1's contact shadow | **over**: one material per mesh, as exported |
| GPU memory | ≤ 30 MB | **+27.5 MB** over v1 (allocation ledger) | inside, with 2.5 MB to spare |
| CPU per frame, p95 | ≤ 1 ms | **0.2 ms** (p50 0.1, p99 0.2–0.3; worst single frame 2.4 ms) | inside |
| Download | reported | **1.98 MB**, one request to this site | |

| Scene | Draw calls v1 → v2 | Triangles | GPU memory |
| --- | --- | --- | --- |
| Walk | 178 → 185 | 85,043 → 100,821 | 150.5 → 178.0 MB |
| Set | 158 → 165 | 76,131 → 91,909 | 151.5 → 179.0 MB |
| Shoot (he is hidden) | 104 → 104 | 93,914 → 93,914 | 242.0 → 269.6 MB (his textures stay loaded) |
| Sankofa (he is behind the camera) | 45 → 45 | 24,723 → 24,723 | 203.2 → 230.8 MB |

All inside the Medium budget (200 calls, 400k triangles, 300 MB). Frame time was 16.7 ms at p50 in every scene on both sides: vsync-limited, so it says only that nothing took longer than a frame.

- **Planted feet:** the ball of a planted foot moved at most **0.0005 mm** as drawn, over four jobs (5,136 samples). In the Node tests, on his real skeleton under a clip that sways the pelvis and trunk: under 0.1 mm on a straight walk, a curve and a turn on the spot.
- **At rest he asks for no frames:** 0 posed frames in 6 s. With the 12 Hz aid: 73 frames in 6 s, 0.1 ms each.
- **A job takes as long as before:** 10.1 s from request to change (the planner is the same).
- **Console:** 0 errors in every run, both moods. **Network:** one file, from this site.

### Looked at (both moods; 1.25 m, 5 m and 12 m at rest; the walk and the carry from fixed cameras; a video)

- **From 5 m and 12 m he reads as a person,** standing and walking, in both moods. Against v1 the gain is plain.
- **Walking is the best part.** The walk clip's arms, shoulders and trunk on the planner's strides look like a person walking; the feet land where v1's do.
- **At 1.25 m he does not yet "look good".** What is weak, in order:
  1. **The face.** The body is MPFB's 1,570-face proxy: the face is angular and has little shape, and it is dark when he faces away from the light.
  2. **The clothes.** The shirt has odd raised patches at the shoulders and a bulge at the chest, and **skin shows through** at the armpits and the lower back when he moves.
  3. **The hair** is a grey-black cap.
  4. **Nothing moves at rest.** No blink, no breathing: he is a still figure until he walks.

### Found

- **The hand does not reach the stand, and it did not in v1 either.** While holding the stand the wrist should be a palm (7 cm) from the grip. It is off by up to 250 mm (128 mm on average) in v2, and by up to 226 mm (102 mm on average) for the v1 body at the same moments. The arm IK is exact when the grip is within reach (checked on the skeleton); the director stands him too far away for his arm. On a human body this shows. A fix belongs to stage V3: stand closer, or lean.
- **`__perf.still()` ends a running job** (it applies a scene document, which the job treats as a conflict). Harmless, but a camera cannot be re-aimed during a job through the harness.

### The owner's decision: no-go (2026-12-01)

*Reversed on 2026-12-02: see "Photographer v2 adopted" below. The removal steps here no longer apply.*

The owner looked at the result and said **no-go**. So:

- **v1 stays the photographer.** Nothing about the studio's normal path changes, and PRD-004 R7's budget stands (the proposed R13 does not replace it).
- **No second Blender brief** is written, and stages V2 to V4 do not start.
- **The spike is kept as a record,** at the owner's word ("yes commit"): the code in `src/studio/crew/v2/`, the build script, the evidence, and the served file `public/studio/crew/photographer-v2.glb` (1.98 MB). It loads only in a development build with `?crew=v2`; a production build has none of its code, but **the file itself is deployed with the site** until it is removed.
- **To remove it later, in one change:** delete `src/studio/crew/v2/`, `public/studio/crew/`, `scripts/crew-build.mjs`, and the three places in `StudioScene.tsx` that mention `PhotographerV2` or `crewV2` (the lazy import, the switch, and the choice between the two bodies), putting the plain `<PhotographerModel …/>` line back. `crewV2.test.ts` goes with the folder.
- **The owner did not say why,** or what should happen instead. The fallbacks in this ADR (Rocketbox, a commissioned character) and the findings above stay on record; none is started. The recommendation below was mine and was not taken.

### Recommendation as made before the decision (not taken): go, with the body reworked before anything ships

The spike answers the two questions it was for. **The approach works** (a CC0 body, CC0 clips, the v1 planner in charge: zero slip, inside the budget on every counter but draw calls, licences clean). **This body is not yet good enough close up.** Proposed next, each for the owner to accept:

1. **A second Blender pass** (a short brief): a denser head (a higher proxy, or the base mesh's head), clothes that do not let skin through (try the CC-BY packs, with their credit line, or tighten the masks), better short hair, and **materials merged onto one or two textures** so he is 2 to 4 draw calls.
2. **Stage V2, "alive":** blinks and eye movement from the face shapes he already carries, breathing and weight shifts, the idle at about 12 frames a second only while he is in view (0.1 ms a frame, measured), the light probe and contact shadow.
3. **Stage V3, "his own motions":** camera to eye, a grip that reaches the stand, looking at the screen; captured from the owner.
4. If the second pass still does not look good at 1 m: **commission** the body, keeping everything else.

### Not checked

Low, High and Cinema tiers; a production build (the spike is development only); the tether screens' preview and the Render with v2 on (he carries the same "studio only" tag as v1; not looked at); "Reduce motion" with v2; Camera view and first person with v2 (the same `visible` switch as v1; not looked at); the walk on a curve by eye; his shadow in the key light's shadow pass (the counters show no extra draws in the measured views, as for v1); power or heat at 12 Hz; whether a determinism test passes for v2 (none was written); the per-asset licence fields inside the pack zips (reported by the owner's machine); the video shows motion at 6.4 frames a second, not the studio's rate.

## Photographer v2 adopted (2026-12-02)

**The owner's decision, 2026-12-02.** The owner reworked the character on their own machine, said "I like this character … I really made sure that it was exactly as what I wanted", and asked for it on the `studio-big-studio` branch to test. So the no-go of 2026-12-01 is reversed: **v2 is the photographer** in development and production builds. **Accepted:** accepted by the owner on 2026-12-02, when they asked for the accepted changes to be merged into `main`. The rest of this ADR keeps its own status.

### What changed from the spike

- **The character** (ASSETS.md "Photographer v2: the photographer"): **modelled on the studio's maker, at their request and with their consent**, which replaces "no real person's likeness" (PRD-004 R8) for this one character. MPFB 2.0.18, MakeHuman CC0 assets (skin toned to the owner's, short hair, a close beard, gunmetal half-rim glasses, a maroon polo), 22,016 triangles, 53 bones, 52 face shapes as received.
- **His motion:** the walk is Quaternius's UAL `Walk_Loop` (CC0), retargeted and tuned on the owner's machine (chest, arm swing, relaxed hands); **the idle is the owner's own**, authored there (8 s: breathing, a weight shift, small head movement). Both are rotations only; the planner still owns the legs (§5, "Phase 7 as built").
- **One draw call** (§8 allows five): `scripts/crew-build.mjs` merges his ten parts into one skinned mesh with one alpha-tested material over a packed atlas (colour 2048 × 1536 WebP, normal 1024 × 768, roughness/metal 256 × 192), keeps 12 of the 52 face shapes (blinks, brows, squints, smiles, presses, jaw) as sparse offsets, and writes 1.46 MB. The hair, brows, lashes, beard and glasses are cut-outs, so nothing sorts wrong.
- **The hand reaches the stand.** When the grip is further than his arm, he leans toward it from the lower spine (`rigV2.ts`), only as far as needed and at most 0.65 rad, blended by the grip layer; then the arm IK runs as before. On his skeleton (tested): within reach, no lean and the wrist within 5 mm of its mark; out of reach, a lean and the wrist within 10 mm.
- **Alive at rest (§9, built):** the owner's idle runs at **12 frames a second**, only while he is drawn (Studio view, not first person), no job is running, the tab is in front, his bounds are in the view, he is within 12 m, and "Reduce motion" is off (`alive.ts`, `idleMayRun`). Otherwise he holds still and the canvas rests. **He blinks** on a fixed, seeded schedule (`mulberry32`), every 2.4 to 5.6 s, a fifth of a second each; with "Reduce motion" his eyes stay open. Frames asked for only by his idle are marked (`crew/idleFrame.ts`), and the tether screens' preview skips them, since he is never in that picture.
- **v1 is kept:** `?crew=v1` shows it, and it stands in while v2 loads and for good if the file cannot load (a console warning, not an error). Removing v1 is stage V4, not done.

### Found on the way and fixed: Studio view never came to rest

PRD-002 "Gallery results" recorded that Studio view kept rendering about 13 frames a second with nothing moving. **The cause was the screens' preview** (`PreviewRender.tsx`): every main frame armed a "last picture after things stop" timer, and that picture's own request for a frame armed the next timer, forever. Its own frame no longer arms one. Measured after the fix: v1 at rest 0 frames a second (was 13.2 to 14); the preview is still current after a light move (compared with a fresh draw).

### Measured (Apple M3, Chrome headless on Metal, Medium, Noir; `perf/photographer-v2-2026-12-02-apple-m3/`)

| | v1 | v2 |
| --- | --- | --- |
| Walk: draw calls · triangles · GPU memory | 178 · 85,043 · 150.5 MB | 178 · 104,833 · 176.7 MB |
| Set | 158 · 76,131 · 151.5 MB | 158 · 92,097 · 177.7 MB |
| Shoot (Camera view) | 104 · 93,914 · 242.0 MB | 104 · 93,914 · 268.3 MB |
| Gallery | 45 · 24,723 · 203.2 MB | 45 · 24,723 · 229.5 MB |
| At rest (harness "idle", after the Gallery scene) | 0 frames/s | 12 to 12.2 frames/s (he is in view) |

- Two runs each, alternated; the counters repeat exactly. Frame times sit at the display's 16.7 ms in every scene for both, so they say nothing about his cost; his own posing costs **0.1 ms at p50, 0.2 ms at p95, 0.3 to 0.4 ms at p99** (`__crewV2.stats()`, over three light moves).
- **Against R13 and Medium:** 22,016 triangles (≤ 35k), 53 bones (≤ 90), 1 draw call (≤ 5), **+26.3 MB GPU memory** (≤ 30 MB), 0.2 ms at p95 (≤ 1 ms), 1.46 MB download. Medium's budget (≤ 200 calls, ≤ 400k triangles, ≤ 300 MB) holds in every scene, Shoot at 268 MB the closest. The memory figure stays in Camera view, where he is hidden: the textures stay loaded.
- **Idle, his own ticks:** 12 a second near and in view; 0 looking away, 0 from 18 m, 0 with "Reduce motion", 0 during a job (frames come anyway).
- **Feet and hand, drawn** (`__crewV2.stats()`): planted feet moved at most 0.00025 mm over four light moves. On the key light's moves (two runs) the wrist was a palm from the grip within 0.001 mm. Over the key, fill and rim moves together it was off by up to 55 mm (11 mm on average), where a stand was further than his arm even with the full lean; v1 at the same moments: 224 mm (103 mm).
- **Console** (by message type): no errors in any run; one warning, three.js's own `THREE.Clock` deprecation, present with v1 too. **Network:** his one file from this site, nothing else.

### Not checked

Low, High and Cinema tiers; a blink by eye (the schedule and the shapes are tested; a fifth of a second was not caught in a screenshot); first-person walking with v2 (the same `visible` switch as v1); the Render (he carries v1's "studio only" tag; the Render's own test forbids the photographer's modules); his look in Daylight beyond the four views taken; power or heat at 12 Hz; a light probe for his fill (§10 / R14, not built: he gets the mood's fill light, as v1).

