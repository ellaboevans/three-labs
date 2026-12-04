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

### The app's icons: Phosphor Icons (ADR-016)

Recorded on 2026-12-03, **before use**, at the owner's request for one uniform icon set across the whole application ("outsource icons from Iconify React or [Phosphor] … so that the icons that we are using across the entire application is very uniform"). Every icon in the app comes from this one package, through `src/components/ui/icons.ts` (a test holds every file to it).

| Package | Version | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| `@phosphor-icons/react` | 2.1.10 | Phosphor Icons (Helena Zhang, Tobias Fried); © 2020 Phosphor Icons | MIT (`node_modules/@phosphor-icons/react/LICENSE`, read in full on this date; SHA-256 `6918b72504641180600cbbd4a86b0dfa9dfccf788775694325b71b9a029f6eb4`) | Every icon: the studio's dock, close and tick marks, stars, the camera-move arrows, the checkbox, and the video editor. Pinned. Built into the site's code (only the icons named in `icons.ts` are bundled, `optimizePackageImports`); it makes no network request (its code was searched: the only addresses in it are the SVG namespace). |

**Why not Iconify's React component:** `@iconify/react` fetches each icon from Iconify's servers when it is first drawn, unless every icon set is bundled by hand, and a request leaving the site breaks RULES 2's check in the network panel. Iconify's own "ph" set is Phosphor, so the icons are the same ones.

**Replaced:** `lucide-react` 1.84.0 (ISC), which drew the checkbox's tick and the editor's icons, was removed on the same date. So were the dock's seven hand-drawn icons (our own work, in `Dock.tsx`) and the characters used as icons (✕ ✓ ★ ▶ ♪ ✦ ◆ ⧓).

### The video editor's stickers (PRD-008 stage C, ADR-015)

Recorded on 2026-12-03. The 12 stickers (`src/studio/edit/stickers.ts`: star, heart, sparkle, arrow, circle, check, NEW, SALE, LIMITED, PREMIUM, speech bubble, underline) are **this project's own work**, drawn in code with Canvas 2D paths. No picture, icon set or font outside the two recorded below is used. Their words are plain English and no one's mark. **No new third-party asset.** A logo the user adds is theirs and stays on their device; it is not an asset of the project.

### Fonts for the video editor's titles (PRD-008, ADR-015)

Recorded on 2026-12-02, **before the editor used them**. Each licence was read in full in Google Fonts' own repository (`google/fonts`, the file next to the font), and its SHA-256 is given so the copy read can be checked. Both are built into the site by `next/font/google` when it is built and served from this site; the browser never asks Google for them (Next's font docs, read in `node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md`: "No requests are sent to Google by the browser").

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| Playfair Display (variable) | `next/font/google` `Playfair_Display`, Latin subset; https://github.com/google/fonts/tree/main/ofl/playfairdisplay | Claus Eggers Sørensen; © 2017 The Playfair Display Project Authors | **SIL Open Font License 1.1** (`ofl/playfairdisplay/OFL.txt`, read in full; SHA-256 `566be814f8e96e93dfa16101331557eb6b5467e9e03f627c0910fe93ca12300e`) | 2026-12-02 | The editor's serif titles, drawn into exported videos. Not preloaded: downloaded only when a title is drawn with it. **Reserved Font Name "Playfair Display":** used unmodified, so the name may be used; a modified copy could not carry it. The licence allows bundling and embedding with software, and forbids selling the font by itself. |
| Geist (variable) | `next/font/google` `Geist`, Latin subset (the app's face since it was created); https://github.com/google/fonts/tree/main/ofl/geist; also `public/fonts/Geist-Regular.ttf` (SHA-256 `bde046ddd9f20be35b0bd56cc79eb752b967fb6661a3fe76cb067bb09f871d76`, used for in-canvas labels) | Andrés Briganti, Mateo Zaragoza, Guillermo Rauch, Evil Rabbit, José Rago, Facundo Santana; © 2024 The Geist Project Authors | **SIL Open Font License 1.1** (`ofl/geist/OFL.txt`, read in full; SHA-256 `1781d2806a07d91c4edf4740b88449fab7d0eadad53f7c351b94cd4d4eb8c00f`) | In the app before this register; **recorded here 2026-12-02** | The editor's sans titles. It was in use before it was recorded: found while recording Playfair Display. No Reserved Font Name. |

### Code for video (PRD-007, ADR-014)

Installed on 2026-12-02 with `--save-exact` for the measurements in ADR-014 (the colour round trip and the H.264 level check, in scratch pages outside the studio), and recorded here the same day, before the studio's own code used it. npm checked the tarball against the registry's hash on install. The licence was read in full from the file in the installed package.

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| Mediabunny 1.66.5 (`mediabunny@1.66.5`) | npm; https://github.com/Vanilagy/mediabunny | Vanilagy and contributors | **MPL-2.0** (`LICENSE` in the package, read in full; every one of its 73 module files carries the MPL-2.0 header, and no other licence or "ported from" notice was found in them) | 2026-12-02 | Writes the MP4 from the browser's video encoder (ADR-014 §3). Loaded only when Record is pressed. **Used unmodified:** MPL-2.0 is copyleft per file, so a change to one of its files would have to be published under MPL-2.0; using it as it is puts no terms on this project's own files. Tarball `sha512-g2H+TdA0cKszM4ZKae9JszxWKLUpmte1Je/F9TY5Et0uO9a6k82V7HGrI3X9RT6ILFOK3Vi2nB9SjifWn5yyPw==`. Credited in "Privacy and credits" with its licence and where its source is (`video/credit.ts`; MPL-2.0 §3.2 asks for that when it ships in a built site, and the build strips its notice from the file). Its two dependencies are type definitions only, not shipped: `@types/dom-webcodecs` 0.1.13 and `@types/dom-mediacapture-transform` 0.1.12, both **MIT** (© Microsoft Corporation; `LICENSE` read). |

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
| `tw-animate-css` | 1.4.0 | MIT | Imported by `globals.css` (the shadcn setup) |
| `sonner` | 2.0.8 | MIT (`node_modules/sonner/LICENSE.md`, read 2026-12-03; © 2023 Emil Kowalski; SHA-256 `da9201378c36ffd81f51ad0b305f3f0981e90bc558789210ad65d1161eec3b7d`) | ~~The video editor's toasts (shadcn/ui's Sonner)~~ **Removed 2026-12-03**: the toasts are Sileo now (below; ADR-017) |
| `shadcn` (dev only) | 4.23.1 | MIT | The CLI, and `shadcn/tailwind.css` |

**Added 2026-12-03 for the video editor** (same CLI, same preset; MIT, generated code): tooltip, popover, dropdown-menu, context-menu, dialog, select, input, separator, scroll-area, card, kbd, progress, skeleton, spinner, label, sonner. Edited: `cn` from `@/lib/utils`, icons through `ui/icons.ts`, portals to the container from `ui/portal.tsx`, Sonner without `next-themes`; the slider gained a small size. They use `radix-ui` (already listed).

### Toasts: Sileo (ADR-017), at the owner's request, 2026-12-03

The owner chose this package for the app's toasts and asked for it by name. Recorded on 2026-12-03, before it was used. Only `src/components/ui/toast.tsx` imports it (tested).

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| `sileo` | 0.1.6 (pinned) | **MIT, as declared by its author in `package.json`** (`"license": "MIT"`; SHA-256 of that file `944d6010366174ef4d1820cffdf5815e07112acda6a68ac84a844c74a09f2e6c`). **No licence text is published with it:** neither the npm package nor the repository (https://github.com/hiaaryan/sileo, read 2026-12-03) has a LICENSE file, and GitHub reports no licence for the repository. So the MIT terms rest on the author's one-line declaration; there is no copyright line to reproduce. Author: Aaryan (`hiaaryan`). Tarball SHA-256 `597e8a054cd31c2446bc6454dcb9215b816e5bc1e3de193423029c11adb0f57b` | The editor's toasts. Its own icons are never drawn (the app's are passed in, RULES 16a). It makes no network request and stores nothing (its build was searched for `fetch`, `XMLHttpRequest`, `sendBeacon`, `localStorage`: none); it adds its stylesheet to the page itself |
| `motion` | 12.43.0 (pinned; with `framer-motion`, `motion-dom` 12.43.0 and `motion-utils` 12.39.0, which it brings) | MIT (`node_modules/motion/LICENSE.md`, read 2026-12-03; © 2024 Motion B.V.; SHA-256 `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1`; `framer-motion/LICENSE.md` © 2018 Framer B.V., SHA-256 `5ff46083b88563822b0560dd6221ab89d2f74bc97a52d4c97a75020fd62c6f32`) | Sileo's springs (its one dependency). Named in `package.json` because `ui/toast.tsx` uses its `MotionConfig` to skip them when less motion is asked for. **Also the landing page's scroll reveals (2026-12-03, the owner's request to use motion.dev): `src/components/landing/Reveal.tsx` uses `inView` from `motion` and the small `animate` from `motion/mini`** (the browser's own animation engine; opacity and transform only). It is the only other file allowed to import `motion` (a test checks) |

**The typeface (ADR-017).** No new font: the whole app is now set in Geist and Geist Mono, which it has loaded through `next/font/google` since it was created (Geist is recorded under "Fonts for the video editor's titles"; **Geist Mono**, `next/font/google` `Geist_Mono`, Latin subset, is the same project and authors under its own copy of the **SIL Open Font License 1.1**: https://github.com/google/fonts/tree/main/ofl/geistmono, `OFL.txt` read 2026-12-03, © 2024 The Geist Project Authors, no Reserved Font Name declared, SHA-256 `1781d2806a07d91c4edf4740b88449fab7d0eadad53f7c351b94cd4d4eb8c00f`). Inter, DM Sans, IBM Plex Sans and Manrope were looked at in a test browser only, on 2026-12-03; none was added to the app.

The shadcn CLI's own template pulled in a small package named `cn`; it was removed in favour of `clsx` and `tailwind-merge`. The 3D-lab pages (Data viz, Shader) keep their native controls for now; only the studio was changed.

## Fifth follow-up, 2026-11-30: Relief (Phase 8a), the depth model and its runtime

Recorded **before** anything was added to the project. Fetched by `npm run fetch:depth` (`scripts/fetch-depth-model.mjs`) into `public/studio/depth/`, which is **not committed**. Both the script and the browser check every file against the SHA-256 below (the list is `src/studio/relief/files.json`). The studio serves them itself; the browser never contacts a model hub or a CDN.

| Asset | Source | Author | Licence | Added | Notes |
| --- | --- | --- | --- | --- | --- |
| `depth-anything-v2-small-fp16.onnx`, 49,642,442 bytes, SHA-256 `2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04` | https://huggingface.co/onnx-community/depth-anything-v2-small at revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`, file `onnx/model_fp16.onnx` | Depth Anything V2 by Lihe Yang et al. (HKU and TikTok); ONNX conversion by the Transformers.js project (Hugging Face) | **Apache-2.0** for the Small model: stated on the model card (`license: apache-2.0`) and in the upstream README ("Depth-Anything-V2-Small model is under the Apache-2.0 license. Depth-Anything-V2-Base/Large/Giant models are under the CC-BY-NC-4.0 license"). Both were read. | 2026-11-30 | **Only the Small model is allowed here: Base, Large and Giant are non-commercial.** The older `Xenova/depth-anything-small-hf` repo carries no licence label and is not used. The model was trained on data with their own terms; the authors' statement is the only licence information read. |
| `onnxruntime-web` **1.31.1** (three files: `ort.min.mjs` 371,734 bytes, SHA-256 `52a134dd…eb786d72`; `ort-wasm-simd-threaded.jsep.mjs` 47,250 bytes, `7838b4b2…fd7fd3`; `ort-wasm-simd-threaded.jsep.wasm` 29,520,971 bytes, `5ab83617…201ff8f`) | npm `onnxruntime-web@1.31.1`; https://github.com/microsoft/onnxruntime | Microsoft | **MIT, but the licence text itself has not been read.** The package's `package.json` says MIT, and the header of the shipped `ort.min.mjs` says "Licensed under the MIT License. Copyright (c) Microsoft Corporation". The package ships **no licence file**, and its repository (github.com/microsoft/onnxruntime) returned HTTP 404 to every request, including the licence file and the licence API, on 2026-11-30. | 2026-11-30 | **Unverified.** On 2026-11-30 the owner chose to go ahead on the package metadata alone ("option 1") for the spike, and then approved the model and the build; the licence text itself is still to be read. Needs the licence text read when the repository can be reached. The runtime is also pinned as a dependency (`--save-exact`), so `npm install` brings in its other files (about 141 MB in `node_modules`), of which only these three are served. The one `.jsep.wasm` serves both WebGPU and the WASM fallback, measured. |
| Total fetched by the user's browser the first time Relief is used | The four files above | | | 2026-11-30 | **79,582,397 bytes (79.58 MB; 75.9 MiB), under the 80 MB cap with 0.42 MB to spare.** Cached on the device after the first use. |

## Gallery, PRD-006 step 1: the scans as downloaded from their institutions (2026-11-30)

Recorded **before any use** (step 1, when nothing here was imported, served or shown by the studio). *Since the gallery was built later the same day (PRD-006 steps 2 to 5, ADR-013), the four works below hang on the studio's front wall; the files the studio serves are listed under "The served pictures" at the end of this section.* The files are kept as downloaded, unchanged, in `gallery-originals/` at the repository's root, kept on the machine that makes the served pictures and **not committed** (`.gitignore`; the owner's decision, 2026-12-01, for its size) (40,573,099 bytes in all with the maker's portrait, 35.4 MB of it the Muybridge TIFF; tracked in git from 2026-11-30 until then, but never committed). The four historical originals can be fetched again from the addresses below and checked against its SHA-256. Each was checked for its file signature, decoded whole (macOS `sips`), measured, and looked at. All four frames have a file. *(Step 1 was written while PRD-006 was a plan only; the owner asked for the gallery to be built on 2026-11-30.)*

How each licence was read is stated per row. "Read" means read on the holder's own service on this date; anything read only on Wikimedia Commons is marked as such.

| # | Work | File in `gallery-originals/` | Source (holder's own address) | Author | Licence, as read | Added |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | *Sir John Herschel*, April 1867, carbon print. The Metropolitan Museum of Art, 1981.1229.18 (Robert O. Dougan Collection, Gift of Warner Communications Inc., 1981) | `01-cameron-herschel-met-1981.1229.18-DP295245.jpg`: JPEG, 2641 × 3303, 1,615,302 bytes, SHA-256 `b37f539450bbecfafc695f396e44e444b5ba992dbf421b2d30cbef61c531aa71` | Record: `https://collectionapi.metmuseum.org/public/collection/v1/objects/263166` (page: https://www.metmuseum.org/art/collection/search/263166). Image: `https://images.metmuseum.org/CRDImages/ph/original/DP295245.jpg` | Julia Margaret Cameron (1815–1879, dates from the Met's record) | **The Met's record says `isPublicDomain: true`.** The Met's API documentation (https://metmuseum.github.io/, read) says the API gives "high resolution images (JPEG format) that are in the public domain", and that the Met's data is under Creative Commons Zero. **Not read:** the Met's image policy page and the object's own web page, where the CC0 mark for the image is shown; `www.metmuseum.org` answered HTTP 429 to every request. | 2026-11-30 |
| 2 | *The Horse in Motion. "Sallie Gardner," owned by Leland Stanford; running at a 1:40 gait over the Palo Alto track, 19th June 1878*, albumen print on card, c1878. Library of Congress, Prints and Photographs Division, LOT 3081, LCCN 97502309, digital file LC-DIG-ppmsca-06607 (from the original item, copy 2) | `02-muybridge-horse-in-motion-loc-ppmsca-06607u.tif`: uncompressed TIFF, 4352 × 2713, 8-bit RGB, 400 dpi, 35,442,988 bytes (equal to the size the server announced), SHA-256 `1f84b62996956cd35b6807639747fe82677d680e2019470eff7e04d9f081cd2f` | Record: `https://lccn.loc.gov/97502309/marcxml` (page: https://www.loc.gov/pictures/item/97502309/). Image: `https://tile.loc.gov/storage-services/master/pnp/ppmsca/06600/06607u.tif` | Eadweard Muybridge (1830–1904, dates from the Library's record) | **"No known restrictions on publication."** Read in the Library's catalogue record (MARC field 540). The card itself is printed "Copyright, 1878, by Muybridge". **Not read:** the item's web page and the Library's general rights page; `www.loc.gov` answers automated requests with a Cloudflare challenge. | 2026-11-30 |
| 3 | *Mechanic and Steam Pump*, 1921, gelatin silver print, image 24.4 × 19.4 cm (sheet 25.2 × 20.3 cm), made in New York. The J. Paul Getty Museum, Los Angeles, 84.XM.967.13. The picture PRD-006 calls *Powerhouse Mechanic* (the Brooklyn Museum's title); **a period print, in the familiar close crop** | `03-hine-mechanic-and-steam-pump-getty-84.XM.967.13.jpg`: JPEG, 3331 × 4191, 2,070,794 bytes, SHA-256 `42c126138696c04b9da221fbe0b8504781a461366244c770a44ede10be08425e` | Record: `https://data.getty.edu/museum/collection/object/e91bca0c-766c-45e8-8f98-68795ab43508` (page: https://www.getty.edu/art/collection/object/106RMJ). IIIF manifest: `https://media.getty.edu/iiif/manifest/3/e6819129-c644-4289-84d1-d6eb2cce120e`. Image: `https://media.getty.edu/iiif/image/9942951d-4cbd-4c72-9068-8b3854a83ae1/full/full/0/default.jpg` (the largest the server gives) | Lewis W. Hine (American, 1874–1940, dates from the Getty's record) | **CC0 1.0, through the Getty's Open Content Program.** Read in the image's IIIF manifest: `rights: http://creativecommons.org/publicdomain/zero/1.0/`, and its rights statement "Images provided here are believed to be in the public domain and are available under CC0 through Getty's Open Content Program". The object record says "No Copyright", display name "Public Domain". The Open Content Program's page (https://www.getty.edu/projects/open-content-program/, read) says such images "may be used without restriction or fees for commercial and noncommercial purposes". **The only one of the four whose image licence is stated by the holder in so many words.** | 2026-11-30 |
| 4 | *Five Men*, ca. 1880–85, albumen silver print from glass negative, 15.2 × 10.5 cm; culture and country "Ghana". The Metropolitan Museum of Art, 1999.184.1 (Purchase, Ross Family Fund Gift, 1999). **Proposed in place of *King Taki II*; see "Frame 4" below** | (a) `04-lutterodt-five-men-met-1999.184.1-recto-2015.jpg`: JPEG, 2084 × 3059, 1,111,050 bytes, SHA-256 `10b65d826fbd46ecfb4d25dd6f7b7bdcc8c2151357845b4fa9fd9399e9eb9efb` (the bare print; the Met lists it as an additional image; the better of the two). (b) `04-lutterodt-five-men-met-1999.184.1-PCB3630.jpg`: JPEG, 1200 × 1600, 190,719 bytes, SHA-256 `b4dc925921c7ab325fb6830535adb29c1062d2164dafb24410f33761773f4c55` (the print in its mat; the Met's primary image) | Record: `https://collectionapi.metmuseum.org/public/collection/v1/objects/512837` (page: https://www.metmuseum.org/art/collection/search/512837). Images: (a) `https://images.metmuseum.org/CRDImages/ao/original/1999_184_1_Lutterodt_BT_recto_25Jun2015.jpg`, (b) `https://images.metmuseum.org/CRDImages/ao/original/PCB%203630.jpg` | Lutterodt and Son Studio; the Met's record also names Albert George Lutterodt and George A. G. Lutterodt. The record gives no dates for any of them | **The Met's record says `isPublicDomain: true`**, on the same terms as row 1, with the same pages unread. Commons' copy of (b) is tagged CC0 as a Met donation (read on Commons only) and credits "Albert Lutterodt", which differs from the Met's attribution; the Met's is used here. | 2026-11-30 |

**What is not established (RULES 38).**

- **For rows 1, 2 and 4 the holders' own web pages for the picture could not be opened** (row 3's could be, through the Getty's manifest and programme page). The statements for rows 1, 2 and 4 come from the holders' machine-readable records and, for the Met, its API documentation. They agree with the Commons tags in PRD-006.
- **A museum's "public domain" is a statement under United States law.** For Cameron (died 1879) and Muybridge (died 1904) the makers' dates settle it almost everywhere. For row 4 the makers' death dates are not in anything read, so a life-plus-years term cannot be checked from the dates; the print is about 140 years old. Ghana's Copyright Act was not read.
- **Row 1 is not the print PRD-006 named.** That was MoMA's carbon print (832.1965, work 56628). `www.moma.org` answers automated requests with a Cloudflare challenge, and nothing read says MoMA offers its image for reuse. The Met's is another carbon print of the same picture, matched by eye against the Commons copy (same pose and crop). The Met holds five other prints of Herschel by Cameron; two are other poses.
- **Row 2 is smaller than the Commons file** (5694 × 3510 there, 4352 × 2713 here), so the Commons file is not this scan. Where its extra pixels come from was not found out.
- The sitters in row 4 are not named by the Met.
- **The Getty holds two more prints of the same series** (84.XM.470.5, *[Steamfitter, or Mechanic and Steam Pump]*, negative 1921, a later print in a wider frame, 4183 × 5744; and 84.XM.470.7, *Power House Mechanic.*, about 1925, a different picture of a man at a generator, 5995 × 4748), both with the same CC0 statement. Not downloaded; row 3 was chosen because it is a period print and the picture PRD-006 named.

**Frame 3: how the Getty's print was reached.** Before the Getty, every holder tried either refused automated requests or did not release the picture:

| Holder | Result on 2026-11-30 |
| --- | --- |
| George Eastman Museum (**the Commons file is a Google Art Project scan of this museum's print**, not the Brooklyn Museum's as PRD-006 said) | `collections.eastman.org`: HTTP 403 |
| Brooklyn Museum | HTTP 429, a "Security Checkpoint" page |
| The Metropolitan Museum of Art: *Steamfitter*, 54.549.56 and 1987.1100.146 | **Both records say `isPublicDomain: false`** and give no image. This differs from the Commons tag (`PD-Art` with `PD-1923`); the Met gives no reason |
| US National Archives (the print 69-RH-4L-2, Records of the Work Projects Administration) | No item record in the online catalogue (the file's series, NAID 518289, describes two other items); the Archives' exhibition page that carried it returns 404 |
| New York Public Library, Digital Collections | A bot-challenge page |
| Art Institute of Chicago, Cleveland Museum of Art, Minneapolis Institute of Art, Smithsonian Open Access | Not held, or not found by search |
| Palmer Museum of Art (a 1975 print) | Its page marks the image "Media Restricted" (search result; not opened) |
| **The J. Paul Getty Museum** | **Three prints, catalogue and manifests readable, CC0 (row 3)** |

The challenges were not worked around. The Met's "not public domain" for its own two prints is unexplained and does not bind the Getty's; the Getty states its own position for its own print. Hine died in 1940, so the picture is out of copyright in life-plus-70 countries as well.

**Frame 4: searched again for a Ghanaian historical photographer (2026-11-30, the owner's request).** The aim was a work by a Ghanaian photographer, held by an institution that states reuse terms and can be read. Result: **the Met's *Five Men* (row 4) is still the only one found.** Every lead:

| Photographer or work | Holder | Result |
| --- | --- | --- |
| Lutterodt and Son Studio (Albert George and George A. G. Lutterodt), *Five Men*, ca. 1880–85 | The Met | **Public domain in the record; downloaded (row 4)** |
| Frederick R. C. Lutterodt (1871–c. 1937), three street and group scenes in Accra, 2024.353–2024.355 | Museum Rietberg, Zürich | Pages readable and images on the site, but **no reuse terms anywhere** (object pages, legal notice, imprint). Not usable under ADR-003 §9 |
| "C. L. Lutterodt – ACORA", a garden by the sea, 1898 | Arquivo Histórico Ultramarino, Lisbon (via the ACTD archive and Europeana) | Taken in **Novo Redondo, Angola**, not Ghana; the archive's page says "Copyright Arquivo Historico Ultramarino", which contradicts Europeana's Public Domain Mark. Not usable |
| *King Taki II, the king of Accra*, 1891 (Lutterodt) | none found | Only a dealer's listing, as before |
| Neils Walwin Holm (from Christiansborg, Accra; born 1865 or 1866, sources differ; Luminous-Lint gives his death as "1927?"; not checked further) | Cambridge University Library holds a Holm print (*Chief Olowa at Jubilee Durbar*, Lagos, 1897); an MFA Boston publication discusses his "Photoholm" postcards | Not in any open collection searched (Smithsonian, Wellcome, Europeana, Getty, Met). The Commons copy of his *Prince Oyekan* rests on a Facebook link. Not found |
| Lutterodt prints at the National Museum of African Art (Eliot Elisofon Archives), the New York Public Library (Schomburg), the Basel Mission Archive, the Wereldmuseum (Netherlands), the Science Museum Group | as named | Smithsonian Open Access has none of them; NYPL and the Science Museum Group answer with bot challenges; the Basel Mission credits its print "by permission"; the Wereldmuseum's search runs in a script that could not be queried |
| Later Ghanaian studio photographers (for example Alex Agbaglo Acolatse and J. K. Bruce Vanderpuije) | | Their working lives ran well into the 20th century, so their work is likely still in copyright; dates not checked and not searched further |

Also searched without a Ghanaian result: the Getty, the Rijksmuseum, the Art Institute of Chicago, the Cleveland Museum of Art, Wellcome Collection, Europeana, and 71 Met records matched by Gold Coast place names. Yale's collection search answered only with empty "202" replies.

**The served pictures (PRD-006 step 3, 2026-11-30).** What the studio actually shows: each original above, scaled down whole by `scripts/gallery-images.mjs` (macOS `sips` to decode and scale, then `cwebp` 1.6.0 at quality 84) into `public/studio/gallery/`. **Nothing is cropped, retouched, recoloured or sharpened; the only change is the size and the file format.** Frame 4 uses the bare print (file (a) of row 4); the matted view (b) is kept but not shown. The list the studio reads is `src/studio/gallery/works.ts`, and `gallery.test.ts` fails if a file's bytes, size or checksum differ from it or from this table, or if a file is not listed here.

| # | Served file | Made from | Pixels | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 1 | `public/studio/gallery/cameron-herschel.webp` | `01-cameron-herschel-met-1981.1229.18-DP295245.jpg` | 818 × 1024 | 38,144 | `fe8955f76350dbe90223b537ee81fdcba565bbc1c35030455b3f0639edd7d74a` |
| 2 | `public/studio/gallery/muybridge-horse.webp` | `02-muybridge-horse-in-motion-loc-ppmsca-06607u.tif` | 1536 × 957 | 95,506 | `aeaf6b1c2df165182fe36bf85373a99f5bdd0e9b9707e75cd8721892d5c8488f` |
| 3 | `public/studio/gallery/hine-mechanic.webp` | `03-hine-mechanic-and-steam-pump-getty-84.XM.967.13.jpg` | 814 × 1024 | 67,112 | `e6b80654096c8ad680cf8c31cef52c86ce25d4b45f66a5dad9c2aef501da9ade` |
| 4 | `public/studio/gallery/lutterodt-five-men.webp` | `04-lutterodt-five-men-met-1999.184.1-recto-2015.jpg` | 697 × 1024 | 57,192 | `8e6b7711000866c6cd9cafde4443466c1b4bdf312b2514271544c6ffe3ecb6d4` |

How they are used and credited: framed on the front wall, each with a plaque naming the photographer, the picture and its year; a card (click the picture, or the list in the Walk card) with the holder, accession number, licence as read and a link to the holder's page; and a section in the entry screen's "Privacy and credits" that lists all four and says the studio is not connected to the holders. The pictures are hung in date order, which puts the Getty's print (row 3 here) last on the wall. They are shown larger than the prints (0.62 to 0.70 m high; the Accra print itself is 15 cm high), which the card and the note say. The frames, mats and plaques are built in code; the plaques' lettering uses the browser's own serif face, and no font file is loaded.

**Not established for the served files:** the TIFF from the Library of Congress carries no colour profile and is treated as sRGB; the other three are tagged sRGB. Colour was not compared against the holders' own web views. A re-run of the script with another version of `sips` or `cwebp` can give different bytes: update `works.ts` and this table when it does.

### The maker's portrait (added 2026-12-01 at the owner's request)

The fifth frame is not a historical photograph: it is a portrait of the studio's owner and builder, supplied by the owner and hung at the owner's request (PRD-006 "The maker's portrait", ADR-013 "Changed 2026-12-01", RULES 28h as amended). Recorded before use.

| | |
| --- | --- |
| Original | `gallery-originals/05-elabo-portrait-supplied-by-owner.jpg`, unchanged and **not committed** (like the others). **Unlike the others it cannot be fetched again from a recorded address**, so the owner's own copy is the backup: JPEG, 1024 × 1024, sRGB, 142,246 bytes, SHA-256 `551443f21e79cc82f67d92d5b782884c17bce0347fcc523d54729e29c97a6aa2` |
| Source | Supplied by the owner on 2026-12-01 as a link to their own profile picture on a workplace chat service. **The address is not recorded here or anywhere in the code:** it carries account identifiers (RULES 40). The link given was to the 512 px copy; the 1024 px copy of the same picture at the same address was taken, because it is the larger of the two |
| Subject | The owner, by their own statement. Not checked by any other means |
| Author | **A photography studio the owner commissioned and paid for** (the owner's statement, 2026-12-01). The studio's name is not remembered and is not recorded; the date is not recorded |
| Licence | **The owner's own picture: a commissioned portrait the owner paid for, supplied for this use** (the owner's statement, 2026-12-01: "it's mine"). No licence text exists and none was read. Where a commissioning agreement leaves rights with the photographer, that is the owner's to settle; the owner has said there is nothing to settle. The photographer is not credited, because the studio's name is not known |
| Served file | `public/studio/gallery/maker-portrait.webp`: 1024 × 1024, 79,756 bytes, SHA-256 `dc370741869dd4351c80b932b166d090eee01811d2e2f98f0e185a80ba946a6a` |
| What was done to it | Shown whole (not cropped). **Toned, at the owner's request:** converted to grey, mid-tones lifted (gamma 1.3), a gentle contrast curve, mapped from a shadow brown (`#33241a`) to a paper cream (`#cdb891`) sampled from the prints beside it, a soft vignette, and seeded grain. Done by `scripts/gallery-images.mjs` with ImageMagick 7.1.2; two runs gave the same bytes. **It is the only toned picture; the four historical files came out byte-identical to before** |
| How it is labelled | Plaque: the owner's name, "The Art of Becoming, 2020–present" (2020 is the year the owner began exploring code, the owner's choice; it is not the photograph's date, which is not recorded). Its card and "Privacy and credits" say it is a present-day photograph, not a historical print, toned at the owner's request |
| The words on its card | Chosen from a biography the owner supplied (background, practice, interests, community, status, one quotation). Published at the owner's choice; **confirmed line by line by the owner on 2026-12-01**, not checked against any other source |

## Photographer v2 spike: the character and his motion (2026-12-01)

*Superseded on 2026-12-02 by "Photographer v2: the photographer" below. The spike's files are kept on the machine in `crew-incoming/archive-2026-12-01-spike/`; nothing from them is served any more.*

Recorded **before use** (RULES 28f, 39; the owner's go-ahead of 2026-12-01, ADR-005 "Photographer v2"). A spike: the character is shown only in development, behind `?crew=v2`. The files as received are in `crew-incoming/`, which is **not committed** (`.gitignore`); the served file is built from them by `scripts/crew-build.mjs`, which checks both checksums below.

### The character, as received

| | |
| --- | --- |
| File | `crew-incoming/photographer-v2.glb`: glTF 2 binary, 4,151,672 bytes, SHA-256 `8f23ad6a0c5ace0430f33dfbd4a3fe37251f562a719cc98a5df71c371b2749a8`. 18,004 triangles in 8 skinned meshes, 53 bones, 52 ARKit-style face shapes on the body, 10 embedded WebP textures, no animation, nothing referenced from outside. Checked here by parsing the file; it agrees with the sender's report |
| Made by | The owner, on their own machine, in **Blender 5.3.0** with **MPFB 2.0.18** (the MakeHuman add-on, from extensions.blender.org), following `docs/studio/briefs/photographer-v2-blender.md`, on 2026-12-01. The `.blend` stays on that machine |
| Likeness | Nobody: MPFB's sliders only (the owner's statement in `assets-used.txt`; male, about 30, face variation "b") |
| Licence | **CC0.** MakeHuman's licence page: "All core assets are shared under Creative Commons, CC0 … you are free to do as you see fit with the asset or derivates of the assets." MakeHuman's FAQ: "The exported models end up being licensed CC0 (Creative Commons Zero)." Both read on 2026-12-01 |

Every asset in it, with its licence **as its pack's page lists it** (read on 2026-12-01 at `static.makehumancommunity.org/assets/assetpacks/…`):

| Part | Pack · asset | Author (as listed) | Licence |
| --- | --- | --- | --- |
| Body (low-poly topology) | MakeHuman system assets · `male1591` | makehuman_system | CC0 |
| Skin | Skins 02 · `mindfront_skin_male_african_middleage` | Mindfront | CC0 |
| Eyes | MakeHuman system assets · `low-poly`, brown | makehuman_system | CC0 |
| Eyebrows, eyelashes | MakeHuman system assets · `eyebrow001`, `eyelashes01` | makehuman_system | CC0 |
| Shirt | Shirts 01 · `namuhekam_male_polo_shirt` | namuhekam | CC0 |
| Trousers | Pants 01 · `toigo_wool_pants` | MargaretToigo | CC0 |
| Boots | Shoes 01 · `toigo_ankle_boots_male` | MargaretToigo | CC0 |
| Hair | Hair 01 · `culturalibre_hair_02` | culturalibre | CC0 |
| Face shapes | Faceunits 01 (ARKit-style), contributed by Mika Suominen | | CC0 ("The assets are shared under CC0", functional asset packs) |
| Skeleton | MPFB's built-in "game_engine" rig | MPFB | Ships inside the add-on; covered by the two statements above as part of an exported model. Which licence the rig's own definition file carries inside the add-on (assets CC0, code GPL) was not read |

The pack zips' SHA-256 values, MPFB's and Blender's versions and the download date are in `crew-incoming/assets-used.txt`, written on the owner's machine. Its statement that every used asset is "CC0" in the packs' own `packs/<pack>.json` was **not checked here** (the zips are not on this machine); the pack pages above were.

**Changed from the brief, by the owner's machine, and why** (from `assets-used.txt`): the brief's Eyebrows 01 and Eyelashes 01 (Mindfront, 30,834 triangles between them) put him at 48,278 triangles, so the system brows and lashes were used (18,004). MPFB 2.0.18's "Export copy" failed with Mask modifiers = Bake when face shapes and a proxy are both on; the masks were baked with MPFB's own shape-key-preserving routine instead. One material per mesh: 8 draw calls.

### The motion

| | |
| --- | --- |
| File | `crew-incoming/ual/UAL1_Standard.glb` (the in-place file, no root motion): 7,618,436 bytes, SHA-256 `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997`. 43 clips on a 65-bone humanoid rig. From `Universal Animation Library[Standard].zip`, 15,904,933 bytes, SHA-256 `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724` |
| Source | https://quaternius.itch.io/universal-animation-library (linked from https://quaternius.com/packs/universalanimationlibrary.html), the free "Standard" file, through the store's own free download ("This asset pack is free…", minimum price 0), on 2026-12-01 |
| Author | Quaternius; the store page thanks Gonzalo Furnier, "who helped me create a lot of the animations" |
| Licence | **CC0 1.0.** `License.txt` inside the download, read: "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication". The store page: "Asset license: Creative Commons Zero v1.0 Universal" and "Free to use in personal, educational and commercial projects. (CC0 License)". The pack's page on quaternius.com: "License CC0" |
| Used | Two clips: `Idle_Loop` (2.5 s) and `Walk_Loop` (1.33 s). Rotations only; the library's mesh and its other 41 clips are not used or served |
| Note | quaternius.com also publishes a stricter "Quaternius Asset License" (last updated 8/28/2026: "You may not … redistribute the Assets … as a standalone asset"). This pack's page, its store page and the licence file in the download all say CC0, and that file is kept in `crew-incoming/ual/` |

### The served file

`public/studio/crew/photographer-v2.glb`: **1,984,052 bytes, SHA-256 `0f8781348b1f1ed82f5387742f9258721bfcf95b18c88c34a2fc95050f22b360`**, written by `scripts/crew-build.mjs` (two runs gave the same bytes; `src/studio/crew/v2/meta.json` holds the numbers, and `crewV2.test.ts` fails if the file, that list and this register disagree). What the build changes, and nothing else:

- **Textures scaled down** with `cwebp` so he fits the proposed GPU budget without a KTX2 encoder: `male02_diffuse_black` 512 px, `eyebrow001` 256 px, `eyelashes01` 256 px, `brown_eye` 256 px, `Polo_Base_Color` 1024 px, `BootsAnkle-norm` 512 px, `BootsAnkleM` 512 px, `Pants_wool` 512 px, `skin_male_african_middleage_NRM` 1024 px, `skin_male_african_middleage` 1024 px. The originals are 2048 px (eyes 1024, brows and lashes 512).
- **Materials:** Blender exported all eight as alpha-blended and double-sided. Skin, clothes, boots and eyes are made opaque; hair, brows and lashes become alpha-tested cut-outs.
- **Two clips added,** `idle` and `walk`, retargeted from the library onto his skeleton at build time (both rigs use the same bone names). 52 bones, rotations only, 30 frames a second.
- Meshes, skin weights and face shapes are as received.

**Not established:** the per-asset licence fields inside the pack zips (reported by the owner's machine, not read here); who made the "game_engine" rig's definition and under which of MPFB's two licences it sits inside the add-on; whether the brown eye texture or any cloth texture carries a mark (none was seen in the screenshots or in the studio; the textures were not opened one by one).

## Photographer v2: the photographer (2026-12-02)

Recorded **before use** (RULES 28f, 39). The owner's go-ahead of 2026-12-01 (ADR-005 "Photographer v2") covered CC0 or MIT sources; on 2026-12-02 the owner sent a reworked character, said they liked it, and asked for it to be the studio's photographer (ADR-005 "Photographer v2 adopted"). He is shown by default; `?crew=v1` shows the procedural v1. The files as received are in `crew-incoming/`, which is **not committed** (`.gitignore`); the served file is built from them by `scripts/crew-build.mjs`, which checks the character's checksum.

### The character, as received

| | |
| --- | --- |
| File | `crew-incoming/photographer-v2-animated.glb`: glTF 2 binary, 4,893,084 bytes, SHA-256 `abbb42d7ee2cb78fc71fda19b8bf1a0d645d9cfd528ffcc71f4ba18904844da8`. 22,016 triangles and 17,074 vertices in 10 skinned meshes, 53 bones, 52 ARKit-style face shapes, embedded textures, clips `idle` and `walk`, nothing referenced from outside. Checked here by parsing the file |
| Also received | `photographer-v2.glb` (the same character without clips, SHA-256 `81ef97ccc1f7778a1bffc39bb8053ae3f91df4a558311b79169120693a245d78`, not used), `photographer-v2-report.json` (`897915ad31c4f315c6b02f461201cc42faa5864253e538fde1fb030f5cd40265`), `assets-used.txt` (`9e29a4452c7705545fa53ad39d26de4eb6851a8481ca07257041c9a6def0837c`), `export-animated.py` (`68a2f042bb65d950f66852580ebe1d1909e46f28d921ca36b8dbed254828df94`) and screenshots |
| Made by | The owner, on their own machine, in **Blender 5.3.0** with **MPFB 2.0.18** (`add-on-mpfb-v2.0.18.zip`, SHA-256 `c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad`), 2026-12-01 to 2026-12-02. The `.blend` stays on that machine |
| Likeness | **The studio's maker, at their own request and with their consent** (`assets-used.txt`: "modelled on the product owner, at the owner's request and with the owner's consent"). Shaped with MPFB's sliders against one photograph the owner supplied; that photograph is not in the files and was not used as a texture. Nobody else's likeness (RULES 40) |
| Licence | **CC0.** MakeHuman's licence page: "All core assets are shared under Creative Commons, CC0". MakeHuman's FAQ: "The exported models end up being licensed CC0 (Creative Commons Zero)." Both read on 2026-12-01 |

Every asset in it, with its licence **as its pack's page lists it** (read on 2026-12-02 at `static.makehumancommunity.org/assets/assetpacks/…`):

| Part | Pack · asset | Licence | Changed on the owner's machine |
| --- | --- | --- | --- |
| Body (low-poly topology) | MakeHuman system assets · `male1591` | CC0 | Shaped with MPFB's sliders |
| Skin | MakeHuman system assets · `young_african_male` | CC0 | Texture darkened and desaturated to the owner's tone |
| Eyes | MakeHuman system assets · `low-poly`, brown | CC0 | |
| Eyebrows, eyelashes | MakeHuman system assets · `eyebrow001`, `eyelashes01` | CC0 | |
| Hair | MakeHuman system assets · `short01` | CC0 | Fitted close to the head; front hairline raised in the texture |
| Beard | Bodyparts 05 · `grinsegold_beard_sigmund_wip` | CC0 | Fitted close to the face; recoloured black, upper cheeks faded |
| Glasses | Glasses 01 · `spamrakuen_sagerfrogs_glasses_03` | CC0 | Frames recoloured gunmetal, lenses cleared |
| Shirt | Shirts 01 · `namuhekam_male_polo_shirt` | CC0 | Recoloured maroon; plain, no print |
| Trousers | Pants 01 · `toigo_wool_pants` | CC0 | |
| Boots | Shoes 01 · `toigo_ankle_boots_male` | CC0 | |
| Face shapes | Faceunits 01 (ARKit-style) | CC0 | |
| Skeleton | MPFB's built-in "game_engine" rig | As for the spike (above): part of an exported model; the rig file's own licence inside the add-on was not read | |

The pack zips' SHA-256 values are in `assets-used.txt` (for example Bodyparts 05 `262bba42246f85b2a91f493dd920296b258a3b4544eb495c91c4d08e57c528fd`, Glasses 01 `f215c58e09e31b7ee568c814067cb47704cee6da1f6fc01cffb8e9fca37bafdd`). Its statement that each used asset is "CC0" in the packs' own `packs/<pack>.json` was **not checked here** (the zips are not on this machine); the pack pages were.

### The motion

| Clip | Source | Licence |
| --- | --- | --- |
| `walk` (1.333 s, two steps) | Quaternius, Universal Animation Library [Standard] v2.1, `Walk_Loop` (the download recorded in the spike section above: zip SHA-256 `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724`), retargeted on the owner's machine and tuned there on 2026-12-02 (chest, arm swing, relaxed hands) | CC0 1.0 (`License.txt` in the download, read) |
| `idle` (8 s) | **Authored by the owner's machine**, not from a library: relaxed stance, slow breathing, a gentle weight shift, small head movement | The owner's own work, made for this project |

### The served file

`public/studio/crew/photographer-v2.glb`: **1,455,668 bytes, SHA-256 `b6f36ae2a4c5cc86741fadac515da4a5fc5b0b5531d2b28b4de73667eb9f6e40`**, written by `scripts/crew-build.mjs` (deterministic; `src/studio/crew/v2/meta.json` holds the numbers, and `crewV2.test.ts` fails if the file, that list and this register disagree). What the build changes, and nothing else:

- **One mesh, one material** (PRD-004 R13: at most 5 draw calls; this is 1). The ten parts are merged into one skinned mesh; their textures are packed, scaled down whole with gutters, into one 2048 × 1536 colour atlas (WebP), a 1024 × 768 normal atlas and a 256 × 192 roughness/metal atlas. One alpha-tested material (cut-off 0.35, double-sided) replaces the exported blends, so hair, brows, lashes, beard and glasses cannot sort wrong.
- **Face shapes kept: 12 of 52** (both blinks, brows, squints, smiles, mouth presses, jaw), positions only, stored sparse. The other 40 are not served.
- **Clips:** rotations only; the root and the legs' bones are left out (the footstep planner owns them, ADR-005 §5).
- Geometry, skin weights and the kept shapes' offsets are as received.

**Not established:** the per-asset licence fields inside the pack zips (reported by the owner's machine, not read here); the "game_engine" rig file's own licence inside the add-on.


## Landing page pictures and clip (PRD-009 step 2, 2026-12-03)

Made by `scripts/landing-capture.mjs` from the studio itself, on this computer's real GPU (ANGLE Metal, Apple M3), Chrome, at the Cinema quality tier, driven with real mouse clicks. Each still is the file the studio's own "Capture PNG" saves (the room, gallery and editor pictures are window screenshots, 2560 × 1440, with the studio's real interface; Next's development badge is hidden). Nothing is retouched or cropped afterwards; the PNG originals are kept in `landing-originals/` (not served, not committed) and the served files are WebP (`cwebp`, quality 86). The clip is the studio's own Video dialog output (6 s, 1920 × 1080, 30 fps, H.264 High, BT.709, no sound, 180 frames, not re-encoded), and its poster is its first frame. `public/landing/captures.json` lists every file with its pixel size, bytes, SHA-256, what it shows and the settings. A new run of the script can give different bytes (GPU, driver and Chrome versions).

| Files in `public/landing/` | What | Licence and credit |
| --- | --- | --- |
| `hero-bottle-noir.webp` (1997 × 1123), `shot-hero`, `shot-front`, `shot-low`, `shot-high`, `shot-macro`, `shot-overhead` (1685 × 1123 each) | The Bottle (a made-up "AURÉ" label) in the studio's six camera shots, Noir | The owner's own project; every part is made in code. No third-party picture appears |
| `preset-bottle-noir`, `preset-jewellery-noir` (899 × 1123) | The Bottle and Jewellery presets, Hero 3/4, 4:5 | As above |
| `preset-watch-noir` (899 × 1123) | The Watch preset. **The dial shows "Caveman Accra" and the Ghana coat of arms.** | The owner's fan tribute (README 1a): **any page that shows it must carry "Unofficial fan tribute to Caveman Watches. Not affiliated with or endorsed by the brand."** |
| `room-noir`, `room-daylight` (2560 × 1440) | Studio view in each mood, with the Ghana flag, the lights, the cyc, and the photographer partly at the right edge | The owner's own project (flag and set built in code). The photographer is the studio's own character (ASSETS.md, "Photographer v2") |
| `turntable-bottle-noir.mp4`, `turntable-bottle-noir-poster.webp` | A looping turntable of the Bottle | As above |
| `editor-turntable.webp` (2560 × 1440) | The video editor, with that clip on its timeline (what "Edit video…" opens) | The owner's own project. The editor shows only the clip |
| `gallery-sankofa-noir.webp` (2560 × 1440) | The Sankofa wall in Studio view, Noir: five framed photographs, each with its plaque. **The fifth frame is the studio maker's own portrait** (the owner-supplied, toned picture of "Evans Elabo", ADR-013, RULES 40's stated exception). | The four historical works are credited in their own ASSETS.md section ("Gallery, PRD-006"; each from the institution that holds the print), and **any page that shows this picture must link the credits**. **Needs the owner's say before it is used on a public landing page:** it names and shows a person, and was made for the studio's own wall, not for a public page |

**Not established:** a capture on any machine but the Apple M3; a Safari or Firefox playback of the clip (never tried); the clip's size on a slow connection (5.5 MB, so it must load only on request, LANDING P1).

## Entry screen pictures (owner's request, 2026-12-03)

Four small WebP frames taken from the studio itself on the real GPU (Apple M3, Chrome, Cinema quality at a 1600 × 900 window, each mood opened from clean storage), with every interface element hidden so only the room is drawn. They are the studio's own render, with its flag, flag-free crop for the backdrop (RULES 5: text is never put over the flag), and the owner's photographer at the right-hand edge. Used only by `src/components/MoodEntry.tsx`. No third-party material. The steps: open `/studio?mood=<mood>`, wait for the room, hide everything but the canvas, take a screenshot; then `cwebp -q 80 -crop 800 0 800 900` for the backdrops and `cwebp -q 82 -resize 800 450` for the card previews.

| File | Size | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `public/studio/lobby/backdrop-noir.webp` | 800 × 900 | 18,168 | `44df15f91fd6307b8dd4b191fe2b3699b998cb4a080d2d1850a9f03132687756` |
| `public/studio/lobby/backdrop-daylight.webp` | 800 × 900 | 20,750 | `ffface6522576beda598c44295c390817c0743bf6f71fd8dbb615f2b041031c0` |
| `public/studio/lobby/card-noir.webp` | 800 × 450 | 26,866 | `8478c4ab25ddc3bb21d915cba5ab679bbea5ddeb6b64a42657810488ab744ff6` |
| `public/studio/lobby/card-daylight.webp` | 800 × 450 | 29,434 | `57d8a51fab56ddab67373adadd75a03a174d3f6d4833f0805d9446a066dabfa8` |


## Tool logos (landing page "Built with")

| Field | Value |
|---|---|
| Used in | `src/components/landing/stackLogos.ts`, shown by `StackSection.tsx` |
| Source | Simple Icons, `simple-icons` 16.39.0 (https://simpleicons.org), SVG paths copied in, not installed |
| Licence | CC0 1.0 (`LICENSE.md` in the package, read). The marks themselves remain the property of their owners; they are shown only to name the tools used |
| Marks | Next.js, React, TypeScript, Vercel, Three.js, Tailwind CSS, shadcn/ui, Radix UI, Phosphor Icons, Blender, ONNX |
| Not shown | Tools with no mark in Simple Icons (drei, postprocessing, Rapier, xatlas, Motion, Geist, Sileo, Mediabunny, MPFB, Quaternius): named in words. Motion's mark is not Framer's, so Framer's was not used |
| Date, decision | 2026-12-04, the owner's request |
