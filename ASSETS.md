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

### Follow-up, 2026-11-30: the watch's dial and the screens

| What | Reference looked at | Used for | Licence / status |
| --- | --- | --- | --- |
| The watch's dial | The product photographs on the maker's Patriot page (black, blue and red dials on gold cases, and a leather-strap version), fetched to look at and **not stored** | The dial's brush, the numerals' choice and size, the mark, name and place, the coat of arms' arrangement | Names and mark in `src/studio/products/credit.ts` only; hand-drawn; credit line in the UI and the entry note (RULES 6 as amended) |
| The Ghana coat of arms | The arms as the watch shows them; the national emblem | A small hand-drawn, simplified version on the dial only (`products/coatOfArms.ts`) | A national emblem, shown with respect. **Ghana's rules on reproducing it were not researched** |
| Screens | General knowledge of how a photo-editing program and a photo library with tethered capture are laid out | The two canvases in `workstation/screens.ts` | Lookalikes drawn by hand, not copies of the programs' interfaces; names and icon squares in `brands.ts` only |

**The coat of arms drawing (Phase 9 follow-up, 2026-11-30).** `public/studio/watch/coat-of-arms-of-ghana.svg`, unmodified, 72,496 bytes, 720 × 600. Source: Wikimedia Commons, "File:Coat of arms of Ghana.svg", supplied by the owner. Author: Sodacan (own work, made with Inkscape). **Licence as the Commons page states it: Creative Commons Attribution-Share Alike 3.0 Unported (CC BY-SA 3.0). The same page also tags it public domain under Ghana's Copyright Act, 2005 (Act 690), as official state material; the two statements conflict on the page and that is not resolved here. It carries Commons' insignia notice: the use of such symbols is restricted in many countries, independent of copyright.** Used only on the watch's dial, converted to a gold engraving at run time (the file itself is not altered); credited in the entry screen's "Privacy and credits". Under CC BY-SA a changed copy of the drawing (the gold engraving) is meant to carry the same licence; the studio as a whole is not a derivative of it. Ghana's own rules on reproducing the arms were not researched.

### Second follow-up, 2026-11-30: the camera and the preview

| What | Reference looked at | Used for | Licence / status |
| --- | --- | --- | --- |
| Camera and lens | Canon's published EOS R5 specifications (138.5 × 97.5 × 88 mm; 650 g, 738 g with card and battery); a reseller's figures for the RF 24-105mm f/4L (83.5 × 107.3 mm, 700 g); general knowledge of how the body and lens look | `src/studio/camera/spec.ts` and the model in `CanonR5.tsx`, built in code | Facts, not assets. Names and lettering in `workstation/brands.ts` only. The port layout is assumed |
| Studio research | B&H, Canon's product-photography guide, community answers | Choosing a full-frame mirrorless body and standard zoom for tethered product work | Not stored. Nothing tested tethering in a specific program |

### Third follow-up, 2026-11-30: the strap's leather and the camera's back

| What | Reference looked at | Used for | Licence / status |
| --- | --- | --- | --- |
| Strap leather | Two close-up photographs of the real strap, supplied by the owner (a brown leather strap with hand stitching, seen where it meets the case) | The leather picture in `products/leather.ts`: colour, patina, pebbled grain, burnished edges, stitch rows; the padded, domed section | Pictures not stored; the leather is drawn in code. The hide is described as horse hide on the owner's word |
| Camera back | A product photograph of the back of a camera of the same maker on a tripod head, from Adorama's blog (an Unsplash photograph by Neil Mark Thomas), supplied by the owner | The layout of the back plate's buttons, dial and legends in `workstation/textures.ts` | Picture not stored; drawn by hand. The real body being modelled has a different button layout |

### Fourth follow-up, 2026-11-30: the control components (shadcn/ui)

At the owner's request the dock's sliders, checkboxes, tabs and choice rows are the shadcn/ui components (Radix base, "nova" preset, added with the shadcn CLI). Their source is copied into `src/components/ui/` and edited for the studio (white-on-glass colours, a label on the slider's thumb, no `aria-controls` on tabs that have no panel inside the list). Licences read from each package's `package.json` on this date, not assumed.

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| `radix-ui` | 1.8.1 | MIT | The behaviour and keyboard handling of slider, checkbox, tabs, toggle group |
| `class-variance-authority` | 0.7.1 | Apache-2.0 | Component variants |
| `clsx`, `tailwind-merge` | 2.1.1, 3.7.1 | MIT | `src/lib/utils.ts` (`cn`) |
| `lucide-react` | 1.84.0 | ISC | The checkbox's tick |
| `tw-animate-css` | 1.4.0 | MIT | Imported by `globals.css` (the shadcn setup) |
| `shadcn` (dev only) | 4.23.1 | MIT | The CLI, and `shadcn/tailwind.css` |

The shadcn CLI's own template pulled in a small package named `cn`; it was removed in favour of `clsx` and `tailwind-merge`. The 3D-lab pages (Data viz, Shader) keep their native controls for now; only the studio was changed.

## Fifth follow-up, 2026-11-30: Relief (Phase 8a), the depth model and its runtime

Recorded **before** anything was added to the project. Fetched by `npm run fetch:depth` (`scripts/fetch-depth-model.mjs`) into `public/studio/depth/`, which is **not committed**. Both the script and the browser check every file against the SHA-256 below (the list is `src/studio/relief/files.json`). The studio serves them itself; the browser never contacts a model hub or a CDN.

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| `depth-anything-v2-small-fp16.onnx`, 49,642,442 bytes, SHA-256 `2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04` | https://huggingface.co/onnx-community/depth-anything-v2-small at revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`, file `onnx/model_fp16.onnx` | Depth Anything V2 by Lihe Yang et al. (HKU and TikTok); ONNX conversion by the Transformers.js project (Hugging Face) | **Apache-2.0** for the Small model: stated on the model card (`license: apache-2.0`) and in the upstream README ("Depth-Anything-V2-Small model is under the Apache-2.0 license. Depth-Anything-V2-Base/Large/Giant models are under the CC-BY-NC-4.0 license"). Both were read. | 2026-11-30 | **Only the Small model is allowed here: Base, Large and Giant are non-commercial.** The older `Xenova/depth-anything-small-hf` repo carries no licence label and is not used. The model was trained on data with their own terms; the authors' statement is the only licence information read. |
| `onnxruntime-web` **1.31.1** (three files: `ort.min.mjs` 371,734 bytes, SHA-256 `52a134dd…eb786d72`; `ort-wasm-simd-threaded.jsep.mjs` 47,250 bytes, `7838b4b2…fd7fd3`; `ort-wasm-simd-threaded.jsep.wasm` 29,520,971 bytes, `5ab83617…201ff8f`) | npm `onnxruntime-web@1.31.1`; https://github.com/microsoft/onnxruntime | Microsoft | **MIT, but the licence text itself has not been read.** The package's `package.json` says MIT, and the header of the shipped `ort.min.mjs` says "Licensed under the MIT License. Copyright (c) Microsoft Corporation". The package ships **no licence file**, and its repository (github.com/microsoft/onnxruntime) returned HTTP 404 to every request, including the licence file and the licence API, on 2026-11-30. | 2026-11-30 | **Unverified.** On 2026-11-30 the owner chose to go ahead on the package metadata alone ("option 1") for the spike, and then approved the model and the build; the licence text itself is still to be read. Needs the licence text read when the repository can be reached. The runtime is also pinned as a dependency (`--save-exact`), so `npm install` brings in its other files (about 141 MB in `node_modules`), of which only these three are served. The one `.jsep.wasm` serves both WebGPU and the WASM fallback, measured. |
| Total fetched by the user's browser the first time Relief is used | The four files above | | | 2026-11-30 | **79,582,397 bytes (79.58 MB; 75.9 MiB), under the 80 MB cap with 0.42 MB to spare.** Cached on the device after the first use. |
