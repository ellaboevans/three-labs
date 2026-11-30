# Assets register

Every third-party asset used by the studio (models, animations, textures, fonts, sounds) is recorded here with its source, author, licence and the date it was added, **before** it is used (RULES 39, ADR-003 §9). Work made in this repository is listed too, so it is clear what is ours.

This file was started on 2026-11-29 (Phase 7). Assets added before then were not audited into it; a full audit is still to do.

## Characters and animation

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| The photographer: body, skeleton (22 bones) and clothes colours | Built in code: `src/studio/crew/rig.ts` | This project | The project's own | 2026-11-29 | No third-party model, texture or likeness. Stylised, no face (PRD-004). |
| The photographer's motion: walk, turn, reach, carry, release | Built in code: `src/studio/crew/body.ts`, `fsm.ts` | This project | The project's own | 2026-11-29 | Procedural: a footstep planner and two-bone IK, no recorded clips. No third-party animation, motion capture or runtime. |

## Third-party assets

Before adding one, read its licence (RULES 38) and add a row here: source URL, author, licence, date, and what it is used for.

### Code for the path-traced Render (Phase 8b)

Recorded on 2026-11-29, **before any of it was installed**. Versions are exact pins (`--save-exact`). Each licence was read in full from the file inside the published npm tarball, and each tarball was checked against the registry's hash.

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| `three-gpu-pathtracer` **0.0.28** | npm `three-gpu-pathtracer@0.0.28`; https://github.com/gkjohnson/three-gpu-pathtracer | Garrett Johnson | **MIT** (© 2021 Garrett Johnson; `LICENSE` in the package, read in full) | 2026-11-29 | The path tracer behind "Render". Tarball `sha512-Ybfa6qpRIU2QP4EXQJaawYZzVN4raSFqsr9qhXXVSiCi59fjef0pyyXztYYWqAnX7bweKmD70p2xMEWehl019A==`. No dependencies; three required peers: `three` (already used, 0.187.0), and the two rows below. Code inside it under other credits is listed under "Inside the packages". |
| `three-mesh-bvh` **0.9.17** | npm `three-mesh-bvh@0.9.17`; https://github.com/gkjohnson/three-mesh-bvh | Garrett Johnson | **MIT** (© 2018 Garrett Johnson; `LICENSE` in the package, read in full) | 2026-11-29 | Ray acceleration structure the tracer needs (`>=0.9.17`). Pinned to 0.9.17: the version the tracer's 0.0.28 was developed against, and its README says to lock it. Tarball `sha512-uU2DNnTHsMcrsAM1kiLXEeLx4JNsPLayLTPE5Rf7exbFRuQYEifS4DhGEA+lDiU8/7mID1PsE9sH8i6p5prZSg==`. A **second copy**: `@react-three/drei` already brings 0.8.3 (same author and licence; installed before this register existed, not audited). |
| `xatlas-web` **0.1.0** | npm `xatlas-web@0.1.0`; https://github.com/mozillareality/xatlas-web | Packaged by Robert Long (Mozilla Reality); wraps xatlas by Jonathan Young | **MIT** (© 2018–2020 Jonathan Young; `LICENSE` in the package, read in full) | 2026-11-29 | A required peer of the tracer, so npm installs it. Contains a 113 KB WebAssembly build of xatlas. **Not used by us:** only the tracer's UV-unwrap helper imports it, and neither tracer reaches that helper. It must never reach the studio's bundle (to be checked at build). Tarball `sha512-PprVfuXbaIskxLTLBUQRaWfgSy9xUQqAMIRooOw0P6NYqwgh6T0voeer6+Z5M7AFt5SGXUybuww/uDGs1yw8vQ==`. xatlas describes itself as a cleaned-up thekla_atlas (MIT, © 2013 Thekla, Inc; read). |

**Inside the packages** (found by searching their source; which files each tracer reaches was traced from its entry file):

| What | Where | Terms | Reached by the WebGL tracer | Reached by the WebGPU tracer |
| --- | --- | --- | --- | --- |
| glslSmartDeNoise, © 2018–2019 Michele Morrone | `three-gpu-pathtracer/src/materials/fullscreen/DenoiseMaterial.js` | **BSD 2-Clause** (notice in the file; upstream licence read). Its notice must stay with the code wherever it is shipped | No (only if `DenoiseMaterial` is imported; we do not) | No |
| Stratified sampling "based on" hoverinc/ray-tracing-renderer | `src/uniforms/stratified/` | MIT (© 2019 HOVER; upstream licence read) | Yes | No |
| UV unwrap helper, credited to a Mozilla Spoke commit | `src/utils/UVUnwrapper.js` | Spoke is **MPL-2.0** (read). Not exported by the package | No | No |
| Sobol sampling: "Code from" Shadertoy `WtGyDm` | `src/shader/rand/sobol.glsl.js` | **Not read.** Shadertoy refused the request (HTTP 403) | Yes | No |
| PCG random numbers: cites Shadertoy `wltcRS` and pcg-random.org | `src/shader/rand/pcg.glsl.js` | **Not read** (same reason) | Yes | No |
| Closest point on a triangle: "implementation from" Shadertoy `ttfGWl` | `three-mesh-bvh/src/webgl/glsl/bvh_distance_functions.glsl.js` and `src/webgpu/distance_functions.wgsl.js` | **Not read** (same reason) | Exported by the package; whether the tracer's shader uses it was not checked | Same |

**What is not established (RULES 38).** The three packages are MIT as published, and that is what was read. Three small pieces of shader code cite Shadertoy pages as their source. Shadertoy's site default for a shader with no stated licence is a non-commercial Creative Commons licence, and those three pages could not be opened, so their own terms are unknown. The library's author distributes them under MIT; whether that is sound for those pieces is **not verified**. This matters only if the studio is ever used commercially (README: "a portfolio piece and an exploration"), and should be read by a person before then.

Not used and not installed: `oidn-webgpu` (the WebGPU tracer's optional denoiser, which also needs downloaded weights) and `@pmndrs/upscaler`. The tracer only accepts them if the caller passes them in.


## Phase 9 — the tether workstation (2026-11-29, 2026-11-30)

Nothing is downloaded or added to the repository: every part is built in code, and the pictures below were looked at to model from and are **not** stored or shipped.

| What | Reference looked at | Used for | Licence / status |
| --- | --- | --- | --- |
| Photo-editing monitor and shading hood | A manufacturer's product picture (a BenQ PhotoVue pair with hoods), supplied by the owner | The hood's shape, the neck's round cut-out and blue ring, the base and disc, the chin's buttons and mark, the hotkey puck | Picture not stored. Names and marks per RULES 10 as amended: `workstation/brands.ts` only |
| 14-inch laptop and keyboard | A retail listing's top-down picture of a Space Black 14-inch MacBook Pro, supplied by the owner | The deck's proportions, key layout and legends, speaker grilles, trackpad, notch | Picture not stored. Same |
| Task chair | A retail listing's picture of a black mesh high-back office chair with a headrest, supplied by the owner | The chair's form: patterned mesh back, headrest, loop arms, chrome five-star base and casters | Picture not stored. No maker's mark drawn |
| Sizes | BenQ's published specifications for the 27-inch model; Apple's published specifications for the 14-inch MacBook Pro; the standard apple-box sizes (Adorama, B&H, MSE Grip listings) | Real-metre dimensions in `workstation/layout.ts` | Facts, not assets |
| Exit sign | Secondary sources for NFPA 101 / OSHA letter size and ISO 7010 colour and luminance | The numbers in `workstation/exitSign.ts` | **Not checked against the standards themselves, nor against Ghana's rule** |

Fonts: none loaded. The wordmark and keyboard legends use the browser's own system fonts when drawn.
