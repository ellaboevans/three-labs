# SPEC — Big Studio technical specification

Status: Proposed. Describes what exists today (marked **[built]**) and what the PRDs and ADRs call for (marked **[planned]**). Where the two differ, the plan is a target, not a fact.

## 1. Scope

A browser-only (desktop) photography studio: one room, many setups, many products. Next.js 16 App Router, react-three-fiber, drei, postprocessing. No backend. See `README.md` for decisions and `RULES.md` for standing rules.

## 2. Conventions

- **Units:** metres. **Y up.** The subject (turntable) is at the origin.
- **Front is +Z.** The shooting camera sits on +Z looking toward −Z; the cyc and back wall are at −Z.
- **Camera azimuth:** degrees around the subject; 0 is straight on; positive moves the camera toward +X.
- **Colour:** textures that carry colour use sRGB; data textures (roughness, bump) use no colour space.
- **Randomness:** seeded only (`mulberry32` in `src/dataviz/rng.ts`).

## 3. Room layout [built unless noted]

| Item | Value |
| --- | --- |
| Room | x −12…12, z −3…13, height 7 (`ROOM` in `src/studio/shots.ts`) |
| Cyc wall | half-width 4.5, floor runs to z = 9, fillet radius 2, wall to the ceiling (`CYC`) |
| Windows | 5 on the left wall (x = −12), z = −0.6, 2.4, 5.4, 8.4, 11.4; 2.2 × 3.6 m, centre y 2.9. **[built, Phase 4]** Night blue in Noir; glowing sky, and the source of the room's baked window light, in Daylight |
| Roll-up door | right wall, z = 5.2, 4.4 × 4.2 m |
| Side door and exit sign | right wall, z = 10.8 |
| Studio sign "SMALL GOD’S STUDIO" | back wall, centre x = 8.0, y = 4.3; Geist, font size 0.38 m, about 5.4 m wide (`STUDIO_SIGN` in `identity.ts`). *Changed 2026-11-28 from "AURÉ STUDIO" at 0.62 m: the owner renamed the studio; the longer name keeps the old footprint, since at 0.62 m it would be 8.8 m and overrun the 7.4 m of wall.* |
| **Ghana flag [built, Phase 0b]** | **back wall, centre x = −8.0, y = 4.3, z = −3.0 + 0.04; 3.0 m wide × 2.0 m high; bottom edge 3.3 m** |
| **US flag [built, ADR-008]** | **right wall, centre x = 12 − 0.07, y = 4.3, z = −0.075 (centred between the back corner and the roll-up door's frame at z 2.85); 3.8 m wide × 2.0 m high; bottom edge 3.3 m; faces −X** |
| Paper rolls | back wall, x 5.8…7.9 |
| V-flats | back wall, x −8.6 and −6.9 (2.4 m tall; below the flag) |
| Tether station | `TETHER = [6.9, 0, 3.8]`, desk faces −X |
| Lounge | front-left, around (−8.2, 10.6) |
| **Gallery [built 2026-11-30, PRD-006, ADR-013]** | **front wall (z = 13), centred on x = 0; named **Sankofa** (2026-12-01): a brass title plate (48 × 12 cm) at the left end, then five framed pictures (four historical photographs and, last, the maker's portrait, added 2026-12-01) on one centre line at y = 1.6, 0.34 m apart, 6.6 m wide in all with the plate, with a plaque under each; nothing stands more than 3.5 cm off the brick (`gallery/layout.ts`)** |
| Ceiling | I-beams at z −0.4, 5.2, 10.6; duct at x −8.4; lighting grid at y 5.2 over the set; hidden when the camera is above y 5.3 (cutaway) |
| Camera bounds (Studio view) | x ±11.4, z −2.6…12.4, y 0.25…18 |

The front wall carries the gallery, opposite the set and more than 10 m from both flags (ADR-013). The back wall carries two feature objects, flag left and sign right, with the cyc between them. Keep that composition if the wall layout changes. The right wall carries the US flag in the bay between the back corner and the roll-up door (ADR-008).

## 4. Code map [built]

| Path | Responsibility |
| --- | --- |
| `src/components/StudioApp.tsx`, `MoodEntry.tsx` | **[Phase 4]** The front door: creates the store, shows the entry screen when no mood is chosen, fetches the chosen mood's room, then shows the studio |
| `src/studio/boot.ts`, `src/components/StudioBoot.tsx`, `DesktopOnly.tsx`, `StudioShell.tsx` | **[2026-12-03]** The front door before the front door: the desktop check (a touch-first device gets the "desktop only" screen and nothing of the studio is started), and the loading screen, one element from the first paint to the room's first drawn frame, told each stage by `BootMark` (code, shared link, room, set) and by the scene's `FirstFrame` (`boot.test.ts`). **[2026-12-04]** The screen itself is `src/components/LoadingScreen.tsx`, which only draws the steps it is given; the video editor opens behind the same one (`src/studio/edit/boot.ts`, `src/components/edit/EditorBoot.tsx`, `edit/boot.test.ts`) |
| `src/studio/mood.ts` | **[Phase 4]** The two moods as data: windows, fill light, reflection colours, and how each mood's lightmap is mixed. Unit-tested |
| `src/studio/roomLight.tsx` | **[Phase 4]** Loads one mood's lightmap; `useBaked()` and `withChart()` for baked surfaces |
| `src/studio/bake/atlas.ts`, `bakeMeta.ts` | **[Phase 4]** The lightmap's layout (unit-tested), and the baked files' scale and version (written by the bake) |
| `src/studio/bake/BakeProbe.tsx`, `scripts/bake-room.mjs` | **[Phase 4]** Dev only. The room bake (`npm run bake`): four light components, mixed per mood |
| `src/components/StudioScene.tsx` | Canvas (on demand), `Stage`, rig, UI panel (collapsible; Undo, Redo, Reset setup; Quality tiers), floor-plan diagram. Reads the document from the store; holds only UI state |
| `src/studio/shots.ts` | `ROOM`, `CYC`, `TETHER`, `CamPose`, `SHOTS`, `VIEWS`, pose maths |
| `src/studio/layout.ts` | **[Phase 5]** Where the set dressing stands (C-stands, V-flats, road cases, paper rolls, lounge, power boxes, the props and the black cards): plain numbers read by both the props and their collision proxies |
| `src/studio/walk/proxies.ts`, `walker.ts`, `lap.ts` | **[Phase 5]** First-person walk without React or three.js: the collision proxies (from `layout.ts` and the document), the Rapier capsule controller, and the scripted lap. Unit-tested in `walk.test.ts` through the real Rapier |
| `src/studio/walk/WalkMode.tsx` | **[Phase 5]** Inside the canvas, loaded on first walk: keys, pointer-lock look, the camera at the eye; in development `window.__walk` (lap, overlap counter, coverage check) |
| `src/studio/share.ts` | **[Phase 5]** Share links: what a link carries, encoding, strict decoding. Unit-tested in `share.test.ts` (with the store's link handling) |
| `src/studio/products/MissingProduct.tsx` | **[Phase 5]** The outline and label on the turntable for a product the setup names but this device lacks |
| `src/studio/lights.ts` | Light config, presets, backdrops, `panelDims`, colour temperature |
| `src/studio/softbox.tsx`, `softboxGeo.ts` | Softbox model, stand, drag, geometry |
| `src/studio/envmap.tsx` | Baked reflection map from the live setup |
| `src/studio/subject.tsx` | The turntable, and whichever product stands on it |
| `src/studio/products/catalog.ts` | The `Product` abstraction, `SET_SCALE`, each preset's parameters and limits, `productOf`, `frameOf`, `shotPose`, import scale sanity. Plain data and pure functions, unit-tested |
| `src/studio/products/credit.ts` | The watch's tribute credit. The only place the brand is named |
| `src/studio/products/shapes.ts`, `gemGeometry.ts` | The presets' shapes as plain numbers: bottle profile, watch hand angles and strap, ring dimensions, the round brilliant cut. Unit-tested |
| `src/studio/products/Bottle.tsx`, `Watch.tsx`, `Ring.tsx` | The three presets |
| `src/studio/products/glbValidate.ts` | Checks an imported file's bytes before anything is loaded. Pure, unit-tested |
| `src/studio/products/importModel.ts`, `Imported.tsx` | The import: load with outside addresses blocked, clean, measure, store in IndexedDB; the imported model on the turntable |
| `src/studio/products/ProductView.tsx` | Draws the product the document names |
| `src/studio/materials.ts`, `materialsLib.tsx` | The shared material library: numbers, and the components that apply them |
| `src/studio/products/products.test.ts`, `glbValidate.test.ts` | Product, shot, shape, gem, credit and import-validation tests |
| `src/studio/products/localStore.ts` | This device's store (IndexedDB, version 3): imports, pictures and **[Phase 6]** the Journal |
| `src/studio/play/analyse.ts` | **[Phase 6]** The frame analyser: eight metrics on pixels, reasons, tips, overall and stars. Pure functions, unit-tested (`analyse.test.ts`) on the reference images in `play/reference/` |
| `src/studio/play/masks.ts` | **[Phase 6]** The ID pass: product and label masks from the capturing camera, once per reviewed capture |
| `src/studio/play/briefs.ts`, `briefs/*.json`, `tutorial.ts`, `progress.ts`, `journal.ts` | **[Phase 6]** Brief schema and loader, the four briefs, tutorial steps, local progress, the Journal's records and validation (`play.test.ts`) |
| `src/components/play/PlayUI.tsx` | **[Phase 6]** The play card, brief picker, review and Journal dialogs |
| `src/studio/crew/rig.ts` | **[Phase 7]** The photographer's skeleton (22 bones) and one skinned mesh made in code, with vertex colours |
| `src/studio/crew/nav.ts` | **[Phase 7]** Floor distance field (0.1 m) from the walker's collision proxies, the 0.25 m A* grid, string pulling |
| `src/studio/crew/fsm.ts`, `body.ts` | **[Phase 7]** The animation state machine (six states, timed crossfades); the footstep planner, two-bone IK for legs and the gripping arm, look-at |
| `src/studio/crew/director.ts` | **[Phase 7]** The directed action "move a light": the command decided up front, the job's phases, Skip, conflicts, reduced motion, the place at rest |
| `src/studio/crew/PhotographerModel.tsx`, `crew.test.ts` | **[Phase 7]** Drawing the photographer (on demand only) and its tests |
| `src/studio/render/rules.ts`, `probe.ts` | **[Phase 8b]** The Render's label, sample target and cap, stop rule and tracer choice (plain, unit-tested); the one-off check of what the browser offers. In the main bundle; no tracer code |
| `src/studio/render/plan.ts` | **[Phase 8b]** Scene document → what is traced: camera, one area light per softbox that is on, and the things on the set by role. Plain data, unit-tested |
| `src/studio/render/tracedSet.ts`, `productParts.ts` | **[Phase 8b]** Builds the traced scene from the plan and nothing else; the product rebuilt from the live products' own geometry builders, with the material library's traced counterparts |
| `src/studio/render/session.ts`, `pathtracer.d.ts` | **[Phase 8b]** One Render: WebGPU tracer first, WebGL fallback, the stop rule, Stop, and freeing everything when it ends |
| `src/studio/video/plan.ts`, `support.ts` | **[Phase 13]** A video before anything is drawn: sizes, H.264 levels and bitrates, the turntable's frames and times, the file name, the look matched to the viewfinder (plain, unit-tested in `video.test.ts`); which sizes the browser can encode (asks WebCodecs; loads no encoder library) |
| `src/studio/video/VideoDriver.tsx`, `hold.ts` | **[Phase 13]** Inside the canvas: takes it over for a recording (frame loop `never`, the video's size, the viewfinder's view offset, the grain from 0), draws one frame at an exact time, and puts everything back; the turntable's recording angle |
| `src/studio/edit/project.ts`, `container.ts`, `compose.ts` | **[Phase 14]** The video editor's document (clips, titles, music; commands, undo, strict reading), the project file, and the one frame-drawing function (plain, unit-tested in `edit.test.ts`) |
| `src/studio/edit/library.ts`, `media.ts`, `player.ts`, `exporter.ts`, `fonts.ts`, `credit.ts` | **[Phase 14]** The editor's storage (OPFS and `localStorage`), checking and reading recordings and songs, the preview, the export, the title fonts, and its lines in "Privacy and credits". All but `credit.ts` load only with the editor |
| `src/app/studio/layout.tsx`, `src/components/StudioShell.tsx`, `src/app/studio/edit/page.tsx` | **[Phase 14]** The studio kept mounted in the route's layout; the editor's page |
| `src/components/edit/EditorClient.tsx`, `EditorPage.tsx`, `ui.tsx`, `Timeline.tsx`, `panels.tsx`, `CanvasHandles.tsx`, `clock.ts` | **[Phase 14]** The editor: its page and controls, viewer, timeline, library and properties, handles on the picture, export and project file (loaded when its page opens) |
| `src/studio/edit/handoff.ts`, `timecode.ts` | **[Phase 14]** A recording on its way from the studio to the editor (imports nothing); how times are written |
| `src/components/ui/icons.ts` | The app's one icon set (Phosphor; ADR-016) |
| `src/studio/edit/stickers.ts`, `clipboard.ts` | **[Phase 14, stage C]** The 12 stickers, drawn in code; the editor's in-page clipboard |
| `src/studio/video/save.ts` | **[Phase 14]** Writing to a picked file, kept only if it finishes (shared by the recorder and the editor's export) |
| `src/studio/video/recorder.ts`, `src/components/video/VideoDialog.tsx` | **[Phase 13]** The encoder and the file (WebCodecs H.264 through Mediabunny; loaded only when Record is pressed); the Video dialog (loaded when "Video…" is pressed) |
| `src/components/render/RenderDialog.tsx`, `src/studio/render/render.test.ts` | **[Phase 8b]** The dialog (lazy; with the four files above it is the Render's own chunk), and the Render's tests |
| `src/studio/cycGeometry.ts` | **[Phase 8b]** The cyc's sweep and end caps as plain geometry, shared by the live backdrop and the Render |
| `scripts/play-references.mjs` | **[Phase 6]** Dev only: renders the analyser's reference images and masks (with `next dev` running) |
| `src/studio/products/picture/raster.ts`, `silhouette.ts`, `meshes.ts`, `files.ts` | Picture products as plain functions: cut-out tools, the analysis and rung suggestion, Revolve and Card meshes, file checks and the export zip. Unit-tested |
| `src/studio/products/picture/pictureModel.ts`, `pictureGeometry.ts`, `PictureMesh.tsx`, `PictureEditor.tsx`, `exportProduct.ts` | Opening and storing pictures, the three.js geometry and texture, the product on the turntable, the editor, the export |
| `src/studio/products/picture/picture.test.ts`, `testset/` | Picture tests, and the test pictures (24 + 16 + 18, with `manifest.json`) that `npm test` classifies |
| `src/studio/perf/CaptureProbe.tsx`, `captureObjects.ts`, `scripts/picture-testset.mjs` | Dev only: renders objects to transparent PNGs for the picture test set |
| `src/studio/set.tsx` | Cyc, props, flags (black cards), camera model |
| `src/studio/room.tsx` | Room shell, ceiling, set dressing, tether station, lounge |
| `src/studio/identity.ts` | `GHANA_FLAG` and `US_FLAG` colour constants, both flags' accessible descriptions, and the studio sign text (`STUDIO_SIGN`). The only place the flags' colours are written |
| `src/studio/flagGeometry.ts` | Construction of both flags as plain numbers (bands, stripes, union, stars, cloth mesh, placement); no three.js, so it is unit-tested |
| `src/studio/flag.tsx` | Both flags from one builder: canvas-drawn face, weave bump, cloth, rod, finials, cords, picture light |
| `src/studio/flag.test.ts` | Construction tests for both flags and the sign text, run by `npm test` (Node's built-in runner, compiled with `tsconfig.test.json`) |
| `src/studio/doc.ts` | Scene document v1: schema, defaults, command reducer, undo/redo history, validation of saved data |
| `src/studio/store.ts` | The store over the document: commands, history, drag preview, autosave and load (local storage) |
| `src/studio/quality.ts` | Quality tiers, the Auto ladder and controller (plain logic, unit-tested) |
| `src/studio/dof.ts` | **[2026-11-29]** Draws depth of field's background blur at half size on Low and Medium. Changes the size of one of the effect library's buffers; `dof.test.ts` fails if a library update moves it |
| `src/studio/qualityRuntime.tsx` | Current rung for the scene and UI; `QualityDirector` (GPU timer, pixel ratio, frames while calibrating) |
| `src/studio/batch.tsx` | `StaticBatch`: merges static meshes by material after mount |
| `src/studio/perf/bridge.ts` | The only perf module the scene imports: ablation switches (always off outside development) and the driver the scene registers so the harness can pin its state |
| `src/studio/perf/scenes.ts` | Dev only. The Walk, Set and Shoot scene states and their fixed camera paths; **[Phase 5]** Lap, the first-person walker playing the scripted lap with physics on |
| `src/studio/perf/PerfProbe.tsx`, `monitor.ts` | Dev only. Per-frame sampling inside the canvas, and the `window.__perf` hook |
| `src/studio/perf/PerfOverlay.tsx` | Dev only. Stats overlay, toggled with the backtick key |
| `scripts/perf.mjs` | `npm run perf`: drives Chrome on the real GPU and writes the JSON |
| `src/studio/gallery/works.ts` | **[Gallery, PRD-006]** The one list of framed photographs: photographer, title, year, holder, licence as read, sources, checksums, alt text, size on the wall; the declaration's wording. The only source file that names them. Emptying the list takes the gallery down |
| `src/studio/gallery/layout.ts` | **[Gallery]** Where each frame hangs on the front wall and how big it is; wall coordinates to room coordinates; the front wall's lightmap coordinate under a point. Plain numbers, unit-tested |
| `src/studio/gallery/Gallery.tsx` | **[Gallery]** The frames: mouldings, mats and plaques as one mesh each, one mesh per picture; the plaques' canvas texture; pictures fetched after mount; a click asks for the work's card. Lit by the wall's baked light, left out of the bake |
| `src/components/ui/presence.tsx` | **[2026-12-01]** `Presence`: keeps a dialog on screen while it animates out, marks it inert, lets go when the panel's animation ends (at once under reduced motion). With `.dialog-backdrop` and `.dialog-panel` in `globals.css`, every dialog's motion. `dialogMotion.test.ts` keeps every dialog on it and the lengths in step |
| `src/components/GalleryCard.tsx` | **[Gallery]** The card for one work: picture, description, credit, licence, link to the holder |
| `src/studio/gallery/gallery.test.ts`, `scripts/gallery-images.mjs` | **[Gallery]** The gallery's tests; the script that makes the served pictures from `gallery-originals/` |


## 5. Scene document [built, Phase 1; ADR-004]

Built in `src/studio/doc.ts` (schema, reducer, history, validation) and `src/studio/store.ts` (store, autosave). **Version 4** (Phase 2 added the product, Phase 3 the product from a picture, Phase 4 the Daylight mood; saved version 1 to 3 setups are upgraded on load, not rejected, and count as not having chosen a mood yet), as built:

```ts
interface StudioDoc {
  v: 4;
  mood: "noir" | "daylight";                             // fixed for the session; set only on the entry screen
  identity: { flag: { country: "GH"; visible: true } };  // always, ADR-007
  backdrop: { color: string; kind: "cyc" };              // "#rrggbb"
  subject: {                                             // the product on the turntable (§8)
    id: "bottle" | "watch" | "ring" | "import" | "picture";
    spin: boolean;
    bottle: { heightCm; shoulder; tint; liquid };        // every preset keeps its parameters
    watch: { metal: "steel" | "gold" | "black"; dial; strap };
    ring: { metal: "gold" | "platinum" | "rose"; gem: "diamond" | "ruby" | "emerald" | "sapphire" };
    import: { key; name; heightCm; aspect } | null;      // a reference; the file is in IndexedDB
    picture: { key; name; rung: "card" | "revolve"; suggested; heightCm; aspect; cardAspect;
               material; thicknessMm; wrap } | null;     // a reference; the picture is in IndexedDB
  };
  lights: Record<"key" | "fill" | "rim", { pos: [x, y, z]; intensity; temp; size; shape; on }>;
  preset: string | null;                                 // the preset the lights still match
  set: { props: boolean; cards: boolean };               // props on/off, black cards
  camera: { mode: "studio" | "camera"; view: string; pose: CamPose; shot: string | null; aspect: "1:1" | "4:5" | "3:2" | "16:9"; ev: number };
  quality: "auto" | "low" | "medium" | "high" | "cinema";
}
```

*Changed 2026-11-28 from the planned shape:* `props: PropInstance[]` and `shots: SavedShot[]` are not in the document because neither exists yet; `subject`, `set` and `preset` hold what does. *Changed 2026-11-28 (Phase 2):* `subject` carries the product and its parameters, and the version is 2. A light's name and colour coding are constants, not document fields.

- **Commands.** Every change is a command applied by `reduce`: `applyPreset`, `setLight`, `moveLight`, `setBackdrop`, `setSet`, `setSpin`, `setProduct`, `setBottle`, `setWatch`, `setRing`, `setImport`, `setImportHeight`, `setPicture`, `setPictureOptions`, `setMood` (from the entry screen only), `setMode`, `setView`, `goShot`, `setPose`, `setAspect`, `setExposure`, `setQuality`. The reducer clamps values to the UI's ranges and ignores unknown keys, so it cannot produce an invalid document.
- **Undo and redo.** Whole-document history, 100 steps. Consecutive slider changes to the same control within 1 s are one step. Quality is a device setting: not an undo step, and undo keeps the current choice. Keys: ⌘Z / Ctrl+Z, ⇧⌘Z / Ctrl+Y. "Reset setup" is itself undoable.
- **Drags.** While a light is dragged, its position is a preview drawn on top of the document; release commits one `moveLight` (one undo step).
- **Saving.** Autosaved to local storage (`three-lab.studio.doc.v1`) 400 ms after a change, and loaded on start. A saved document is refused before parsing if over 32 KB, and validated field by field (type, range, enum); a bad one is moved to `three-lab.studio.doc.rejected`, the studio starts from the default setup, and a message names the problem. Not yet: export or import as a file.
- **Share links [built, Phase 5; ADR-004 "Share links as built"].** `/studio#s=1.<base64url(deflate-raw(JSON))>` (or `0.` uncompressed). The link carries the document without `quality`, and a user's own product only as its reference (key, name, size, settings) and only when it is on the turntable; never a picture or a model. At most 4,096 characters and 16 KB of JSON once decompressed (a setup is about 620 characters). Read strictly (exact format, current version only, `validateDoc`, no extra fields anywhere, clean names); a refused link leaves the setup unchanged and says why. Opened straight away in the remembered room, otherwise after the entry screen, which names the room it was made in; never changes the session's room. Opening is one undo step, and the user's own setup is kept aside (`three-lab.studio.doc.before-share`) until "Put my setup back" or "Forget it". The fragment is removed from the address once read.
- **Not in the document:** selected light, panel open or closed, a drag in progress, the camera's glide between shots, the slow sweep (until it stops), the auto tour, the orbiting camera's exact position (the document holds the named view) and first-person walking.

## 6. Camera [built]

- Shooting camera: `CamPose { az, h, dist, focal, aperture, ty }`. Position `(sin az · dist, h, cos az · dist)`, looking at `(0, ty, 0)`.
- Field of view from focal length on a 24 mm sensor height: `fov = 2·atan(12 / focal)`.
- Focus distance: camera-to-target distance minus the product's `focusCm` at the set's scale (0.45 for the bottle: its near face).
- Shots: Hero 3/4, Front, Low hero, High 45°, Label macro, Overhead. Poses glide over about 0.95 s with a shortest-path azimuth. **[built, Phase 2]** The poses in `SHOTS` are for the reference bottle; `shotPose` re-composes each for the product on the turntable (scaled to its size; the macro aims at its detail). Distance now goes down to 0.1.
- Studio views: Wide, Set, Tether, Plan, Sankofa (the gallery: key `gallery`, facing the framed pictures on the front wall from 7.2 m, added 2026-11-30, named 2026-12-01) and an auto tour; the camera is clamped inside the room. Field of view 45° (`STUDIO_FOV`).
- **Wide view [reframed 2026-11-29; ADR-007].** Camera at (1.25, 3.3, 12.3), against the front wall a little right of centre, looking at (−3.5, 1.25, 1.6): across the set toward the back-left corner. It shows **the whole Ghana flag** (cloth, rod, finials, cords, picture lamp) to the right of the open control panel, with the key light, the turntable and the props beside it. `flag.test.ts` projects the flag through this camera and fails if any of it leaves the picture or comes within 24 px of the panel at window sizes from 1100 × 700 up to 3440 × 1440 (`viewPoint` in `shots.ts`). In a window narrower than about 1100 px the open panel covers the flag's left edge. **No longer in the Wide view:** the studio sign, the US flag and the tether desk. With the panel open, no camera position in the room shows the whole Ghana flag together with the whole sign or the whole US flag (the angle between them is wider than the picture to the right of the panel), so the old view from beside the windows (−8.6, 3.5, 11.6) could not be kept. No named view now shows the sign or the US flag whole (the Tether view shows the US flag's lower part); they are seen by orbiting or walking.
- **First-person walk [built, Phase 5; ADR-005 "Item 7 as built"].** "Walk in first person" (Studio view) drives the Studio-view camera from a Rapier capsule (radius 0.3 m, 1.82 m tall, eye 1.6 m, field of view 70°): W A S D or the arrow keys (← → turn), the mouse to look (pointer lock; pitch ±1.35 rad), Shift to hurry (1.4 → 3 m/s). Esc frees the mouse and pauses ("Click to keep walking"); Esc again, "Stop walking", Camera view or a named view end it, and orbiting resumes looking ahead of where the walker stood. Starts where the camera is (the nearest spot with room around it). The panel slides away while walking. Collides with upright proxies of the walls, cyc, turntable, props, stands, softboxes, the camera's tripod and the furniture; steps over anything under 10 cm.

## 7. Lighting [built; planned changes in ADR-002]

- Three softboxes (key, fill, rim), each `RectAreaLight`; shapes rectangle, strip, octa.
- One shadow-casting spotlight for the key.
- Room **[built, Phase 4; ADR-002 "Phase 4 notes"]**: no live room lights. One baked lightmap per mood (2048², 2.0 cm per texel, 16.0 MB) on the floor, the four walls, the cyc and both flags' cloth, read through `uv1` and scaled by exposure. It holds the work lights, window light (Daylight), a shadowed fill and the flags' picture lights, mixed per mood from four baked components. Baked surfaces take no other room light. Everything not baked is lit by the softboxes and an image-based fill of three soft panels set by the mood.
- **Moods [built, Phase 4]:** Noir and Daylight. The entry screen (`MoodEntry`) shows when no mood has been chosen on this device or after "Change mood…"; otherwise the studio opens straight in the remembered mood. Only that mood's lightmap is fetched (`/studio/bake/<mood>.webp`, lossless, about 2.5 MB). The mood is fixed for the session: the store ignores any attempt to change it. "Change mood…" saves the setup, reloads and returns to the entry screen; the setup is kept (with storage blocked it is not, and the panel says so). In development only, `?mood=noir|daylight` starts in a mood without the entry screen (for the harness and the bake). **Loading [2026-12-03]:** while the code, the room and the scene load, the loading screen (`StudioBoot`) covers the studio and names the step under way; the entry screen is never covered, and after a mood is chosen there the loading screen takes over until the first frame is drawn.
- Reflections: PMREM map built from a stand-in scene (room, windows, LED battens, cyc, softboxes, black cards), rebuilt on change, centred at the subject. **[built, Phase 1]** At 64 px while a light is dragged or while changes come in a burst; one full-size rebuild (the tier's size, 256 or 128 at Low) on release or after 250 ms of quiet.
- Exposure: `2^EV` scale applied to light and reflection intensities.


## 8. Products [presets and Import built, Phase 2; Card and Revolve from a picture built, Phase 3; Relief planned; PRD-005, ADR-006]

**[built, Phase 2]** Every product is described the same way (`src/studio/products/catalog.ts`, `productOf`):

```ts
interface Product {
  id: "bottle" | "watch" | "ring" | "import" | "picture";
  name: string;
  rung: "preset" | "card" | "revolve" | "relief" | "import";   // relief is not built
  geometry: "procedural" | "glb" | "picture";                 // built from code, a validated GLB, or made from a picture
  materials: MaterialClass[];   // glass | metal | plastic | matte | paper | fabric | gem
  heightCm: number;             // real height
  pivot: "base";
  collision: { shape: "cylinder"; radiusCm: number; heightCm: number };
  category: "round" | "flat" | "tall" | "small";
  detailCm: number;             // what a macro looks at: height above the base,
  detailSizeCm: number;         //   its size,
  detailElevation: number;      //   and the angle it is best seen from (degrees above level)
  focusCm: number;              // how far in front of the turntable's axis the camera focuses
  credit?: string;              // the watch's tribute credit
}
```

- **Scale.** Products are in real centimetres. The set draws all of them at one magnification, `SET_SCALE` = 16 (`cmToSet`), so they are the right size relative to each other; the set as a whole is 16 times life size, as it always was (ADR-006 "Phase 2 notes"). The turntable's top is at y = 0.08 and its radius is 1.15 (7.2 cm of product).
- **Presets (procedural):**

| Preset | Real size | Parameters (in the scene document) | Draw calls | Triangles |
| --- | --- | --- | --- | --- |
| Bottle | 11.4 cm (10.5–15) | height, shoulder (sloping to square), glass tint, liquid colour. The label is the made-up "AURÉ" | 4 | 7,104 |
| Watch | 6.5 cm standing on its strap; 40 mm case | case metal (steel, gold, black), dial colour, strap colour. Case, bezel, crown, a printed dial (brushed in the chosen colour, gold numerals 12, 1–4 and 8–11, the maker's name and mark, and the Ghana coat of arms: `products/watchFace.ts`), thin hands at 10:10:35, one-piece strap with buckle. No applied hour markers and no minute track since 2026-11-30 | 6 | 5,468 |
| Jewellery | 2.55 cm; band 17.4 mm inside; 6.5 mm stone | metal (gold, platinum, rose), stone (diamond, ruby, emerald, sapphire). Band, six-prong setting, round brilliant | 3 | 8,382 |

  Triangles are counted from the geometry (one pass; a frame draws shadow casters more than once). The bottle's default shape is exactly the bottle the studio had before (tested).
- **The watch's credit** is `WATCH_TRIBUTE_CREDIT` in `products/credit.ts`: "Unofficial fan tribute to Caveman Watches. Not affiliated with or endorsed by the brand." That file is the only place in the code that names the brand (a test enforces it). It is shown in the panel's Product section and stays on screen above the picture whenever the watch is on the turntable.
- **Material library** (`materials.ts`, `materialsLib.tsx`): glass (bottle, crystal), metal (gold, rose gold, platinum, brushed and polished steel and gold, satin, black), plastic (acrylic, liquid), matte, paper, fabric (leather), gem (diamond, ruby, emerald, sapphire). Standard three.js materials only. The gem is two layers: mirrors with optical normals under a polished additive surface (ADR-006 "Phase 2 notes").
- **Picker.** The panel's Product section: Bottle, Watch, Jewellery, the last import, and "Import 3D model…". It shows the rung (Preset or Import), what that rung can and cannot do, and the real height (RULES 7). A file can also be dropped anywhere on the studio.
- **All products share** the turntable (and its spin), the reflection map, the key shadow, the baked contact shadow (re-baked per product) and the six shots, which are re-composed for each product (`shotPose`; §6).
- **Import (local only).** `.glb` or `.gltf` from disk. Limits and the order of checks are in ADR-006 "Import as built": 25 MB, 200,000 triangles, 48 parts, textures refused above 8192 px and reduced above 2048 px, nothing outside the file, Draco and KTX2 refused, scale sanity. Stored in IndexedDB (`three-lab.studio.products`), referenced from the document by content key, re-validated when read back.
- **Network:** none carries user content. Checked in Phase 2: during 16 imports the page made no HTTP request; the only requests were in-memory `blob:` reads of the file's own textures. Checked again in Phase 3 (see below).
- **[built, Phase 3] Products from a picture** (`src/studio/products/picture/`; details and measurements in ADR-006 "Phase 3 notes"):
  - **In:** PNG, JPEG or WebP, picked ("From a picture…") or dropped anywhere on the studio. Checked from its first bytes before decoding: 25 MB, 16,384 px a side, 50 megapixels, at least 32 px; GIF and SVG refused. Decoded by the browser, reduced to at most 1,536 px on its longer side.
  - **Cut-out:** the picture's own alpha if it has a real one; otherwise Remove background (flood fill from the border, tolerance 0–100, default 8), click to remove a colour, and an erase and restore brush, with undo.
  - **Suggestion:** Card or Revolve from the outline (pieces, holes, lean, mirror symmetry ≥ 0.97, gaps at the side, how the base curves) and, for round or pointed bottoms, the shading; the reasons are shown in plain words and the user can override. Test set 23/24; fresh hold-out 16/18.
  - **Revolve:** half-outline profile (at most 80 points) spun in 96 segments, the picture projected from the front, mirrored or plain on the back. **Card:** the outline traced with marching squares (with holes), extruded to its thickness (default 2 mm), picture on the front, mirrored or plain on the back. Both: 2–3 draw calls and one texture.
  - **Settings, in the scene document (`subject.picture`, §5):** rung (and the one suggested), material (plastic, glass, metal, matte, paper, fabric; from the library's `PICTURE_SURFACES`), real height in cm (capped so it is at most 13 cm wide), card thickness, picture on the back.
  - **Stored** in IndexedDB (`pictures`: the original and the cut-out, PNG), re-checked when read back; one picture product at a time. **Export** as a zip: `product.json`, `original.png`, `cutout.png`, `model.glb` (real size in metres; passes the studio's own import checks).
  - **Network:** checked in Phase 3 through the browser's network events over a whole session (upload, edit, place, reload, export, ten bad files): no request other than GET to the local dev server and in-memory `blob:` reads; nothing sent with a body. The dev server's socket carried only hot-reload messages and Next's forwarding of console messages, none with picture data or a picture's name.

**[planned]**
- **Relief** (Phase 8). Real photos in the test set. Per-region materials; a library of several stored products; importing an exported zip back; exporting an import; Draco and KTX2 decoders; a worker for the picture analysis if real photos prove slow.

## 9. The Ghana flag [built, Phase 0b; ADR-007]

| Property | Value |
| --- | --- |
| Proportion | exactly 2:3 (3.0 × 2.0 m) |
| Bands | three equal horizontals: red (top), gold (middle), green (bottom), each 2/3 m tall |
| Star | black, regular five-pointed, one point up, centred in the gold band, vertical extent equal to the band height |
| Colours (`GHANA_FLAG`) | red `#CF0921`, gold `#FCD20F`, green `#006B3D`, black `#000000`. One reference's choice; there is no official hex spec; change only this module |
| Texture | canvas-drawn vector, 2048 × 1365 px (bands at 455 and 910 px), with hem stitching. The weave bump is a separate 128 px tiling texture, so the flag uses **two** textures, not one |
| Geometry | subdivided plane, **48 × 20 quads (1,920 triangles)**, with static sine drapes from the top rod; no simulation. Folds move depth only (0.8–6.1 cm), so the outline stays exactly 3 × 2 m. *Changed 2026-11-28 from "about 48 × 32": 48 × 32 is 3,072 triangles and breaks the 2k cloth budget below; folds run vertically, so the rows were cut, not the columns.* |
| Hardware | dark wood rod with two finials, two cords to wall hooks at 5.70 m; slim picture light (1.8 m bar on two arms at 5.57 m, clear of the ceiling duct) with an emissive strip (not a real light). Merged by material: 4 meshes in total |
| Budget | ≤ 4 draw calls, ≤ 2k triangles for the cloth, one 2048 texture, no per-frame work |
| Lighting | **[changed, Phase 4; ADR-007 "Phase 4"]** baked: the cloth is in the room's lightmap, lit by the room and by its picture light (which is still not a live light). Never in the set lights' shadow pass. Nothing shadows it: its hardware casts no baked shadow; the cloth is shaded by its own folds and leaves a soft shadow on the wall. Roughness 0.9, so the softboxes give no visible highlight |
| Behaviour | present in both moods; not removable in v1 |
| Measured cost (2026-11-28) | 4 meshes, 3,202 triangles (cloth 1,920, wood 768, hardware 512, strip 2), 2 textures, no per-frame work. Per frame: Walk +2 draw calls / +3,840 triangles; Set +2 to +6 / +5,768; Shoot no change (not in frame). Frame time: no difference detectable above run-to-run noise. Details in PRD-002 |
| Not in the reflection map | The baked reflection scene (`envmap.tsx`) does not include the flag, so glossy products do not reflect it |
| Accessibility | screen-reader text in the panel's scene note (`GHANA_FLAG_DESCRIPTION`) |

Respect rules: RULES.md §1.5.

## 9a. The US flag [built; ADR-008]

| Property | Value |
| --- | --- |
| Proportion | 1.9:1 (Executive Order 10834); 3.8 × 2.0 m, the Ghana flag's hoist |
| Stripes | 13 equal horizontals, red at top and bottom, alternating (7 red, 6 white) |
| Union | blue, top hoist corner (top-left on the face, observer's left on the wall); 7 stripes tall, 0.76 of the hoist wide |
| Stars | 50 white, 9 rows alternating 6 and 5 starting with 6; diameter 0.0616 of the hoist; spacing is the union divided evenly (prints as 0.054 and 0.063) |
| Colours (`US_FLAG`) | red `#B31942`, white `#FFFFFF`, blue `#0A3161`. State Department values, found second-hand (weak source); change only this object |
| Texture | canvas-drawn vector, 2470 × 1300 px (stripes of exactly 100 px), hem stitching; plus the shared 128 px weave bump |
| Geometry | 48 × 20 quads (1,920 triangles), 8 swags, folds in depth only; same builder as the Ghana flag |
| Hardware and lighting | as §9, scaled to the width: rod, finials, cords, emissive picture light; baked room and picture light as §9 |
| Measured cost (2026-11-28) | Walk +7 draw calls (median; +8 at min and max) and +5,636 triangles; Set and Shoot no change (not in frame); +2 textures and +4 geometries in every scene. Details in PRD-002 |
| Accessibility | screen-reader text in the panel's scene note (`US_FLAG_DESCRIPTION`) |

Respect rules: RULES.md §1.5a.

## 9b. Play [built, Phase 6; PRD-003, ADR-010]

- **Sandbox (default).** Everything available, nothing scored. The panel's play card offers "Briefs…" and "Journal…", and the capture bar offers "Save to Journal".
- **A brief** is chosen from "Briefs…". Its card shows the client's ask, hints, best score so far and a Leave button. Starting it may put its product on the turntable (one undo step); nothing else changes, and the mood never does. "Capture for review" appears in Camera view.
- **Review.** Capture → fresh frame → viewfinder crop → 512 px copy → ID-pass masks → `analyse(shot, goals, facts)` → dialog. The dialog shows the capture, overall score and stars, each weighted metric's score, its reasons and one tip, plus "Save to Journal" and "Try again". The attempt is recorded in progress.
- **Metrics** (`analyse.ts`, thresholds in `T`):

| Metric | Measured on | Judged against |
| --- | --- | --- |
| Exposure | Product mask: brightness median, burnt-out share (a channel ≥ 250), pure-black share (≤ 8) | The brief's tone: dark, balanced or bright band |
| Label | Label mask: print contrast (p95 − p5), edge sharpness, glare share, label size and visibility | Readable or not; not scored without a label |
| Edge light | A band 8% of the product's width just inside each side: rows where its brightest pixel is bright (≥ 180) and well above the strip just inside it (by ≥ 70) | Both sides, one side or none |
| Separation | Brightness or colour difference across the outline, just inside vs just outside | Share of the outline that stands clear (≥ 22 of 255) |
| Composition | Mask: fill of the frame, centre, margins, cut-off sides | The brief's fill range and whether cropping is allowed |
| Colour | Setup: lights' mired average weighted by power. Frame: background brightness | Warm, neutral or cool; dark or light background |
| Technical | Focus: sharpness of the label's print, or of the outline. Noise: residual in flat areas | Sharp, soft; clean, grainy |
| Constraints | Scene document: lights on, product, aspect | The brief's rules |

- **Stars:** 5 / 4 / 3 / 2 at 88 / 74 / 58 / 40 or more, 1 below. Never 0.
- **Journal** (IndexedDB store `journal`, key = the PNG's content hash, at most 48): PNG, 320 px JPEG preview, scene document and the review's headline. Validated on read. Export PNG, "Use setup" (one undo step), Delete (confirmed).
- **Progress:** `localStorage["three-lab.studio.play.v1"]`, records only.
- **Dev hooks** (development only): `window.__play` (start, leave, act, capture, review, state, snapshot), `window.__screenOf` (project a world point with the live camera, for scripted drags).

## 9c. The photographer [built, Phase 7; PRD-004, ADR-005 "Phase 7 as built"]

*A human-looking v2 is proposed (2026-12-01; ADR-005 "Photographer v2", PRD-004 "Photographer v2"). Its spike was run on 2026-12-01 and the owner said no-go; **on 2026-12-02 the owner sent a reworked character and v2 became the photographer** (ADR-005 "Photographer v2 adopted"). This section describes v1, which is still the director's body (`body.ts`, the planner, the IK) under both, and is drawn with `?crew=v1` or while v2 loads.*

**v2 as drawn (2026-12-02).** `src/studio/crew/v2/`: `PhotographerV2.tsx` loads `public/studio/crew/photographer-v2.glb` (built by `scripts/crew-build.mjs` from the git-ignored `crew-incoming/`; one skinned mesh, one cut-out material, 12 face shapes), lazily, after the room; v1 stands in meanwhile and for good if it fails. Each pose: the idle and walk clips (clip time from the body's state: the walk from the feet's swings, the idle from the body's time plus the time he has spent idling in view), then `rigV2.applyPlanner` (pelvis, legs and feet from the planner; a lean from the lower spine when the grip is beyond his arm; the arm IK; the head's look), then the blinks from `alive.ts`. At rest an interval asks for a frame `IDLE_HZ` (12) times a second while `idleMayRun` (drawn, no job, tab in front, in view, ≤ 12 m, not "Reduce motion"); those frames are marked (`crew/idleFrame.ts`) so the screens' preview skips them. Development: `window.__crewV2.stats()` (posing cost, foot slip, wrist error, idle ticks) and `.info()`. Tests: `crewV2.test.ts`.

- **Body.** 22 bones (root, hips, spine, chest, neck, head, and per side shoulder, upper arm, forearm, hand, thigh, shin, foot, toe), 2,226 triangles, 1.77 m tall. One `SkinnedMesh`, no texture: vertex colours on the `CLOTH` surface (`materials.ts`). Marked to cast a shadow from the key light. A soft contact shadow under the hips (one more draw call). Not baked, not under `StaticBatch`.
- **At rest.** 1.05 m behind the shooting camera (away from the subject), facing the subject; if that spot is not free, the nearest free point. A function of the scene document (`homeOf`).
- **Visible** in Studio view, including its named views. Hidden in Camera view and while walking in first person.
- **Navigation.** Clearance 0.3 m (as the walker). The field caps distances at 0.9 m. After a change to the lights, camera, cards or props, it waits 250 ms for the change to settle, then re-plans.
- **Gait.** Brisk walk 1.4 m/s (accelerates at 1.4 m/s²); turns at up to 2.6 rad/s, on the spot first if more than 0.5 rad off course. The final steps up to a stand at 0.7 m/s.
  - Step time 0.40–0.60 s (0.34 s turning on the spot); double support at least 0.05 s; a stride of at most 1.45 m.
  - Heel lift up to 40° at toe-off, turning about the ball of the foot. The pelvis drops so that no leg stretches beyond 98.5% of its length.
- **The action.**

| Phase | What happens | Document |
| --- | --- | --- |
| toLight, approach, face | Walk to 1.02 m from the light's column, in the gap beside its rear leg (±60° from the rear leg); then 0.5 m from it; then face it | unchanged |
| reach | The near hand goes to the column at 0.8–1.08 m (0.45 s crossfade) | unchanged |
| carryTurn, carry | Turn toward the way the light goes; walk beside the stand at 0.75 m/s while it is drawn as a drag preview | unchanged (preview) |
| release | Let go (0.4 s); the command is applied | **one `moveLight`** |
| stepBack, home, homeTurn | Step back 0.5 m, walk back to the place at rest, face the subject | unchanged |

- **Requests.** Camera left or right: 15° round the subject, the way the shooting camera's left or right points. Closer or further: 0.5 m. Then clamped to `LIMITS.light` and the 1.9 m keep-out (`KEEP_OUT`, shared with dragging), and rounded to millimetres.
- **Conflicts** (`store.onBeforeChange`): `applyPreset`, `moveLight` or a drag of the same light, undo, redo, replace or opening a share link → the job finishes first (as Skip). Taking a picture or walking in first person also finishes it.
- **Reduced motion.** `localStorage["three-lab.studio.prefs.v1"] = { v: 1, reduceMotion }`, read strictly; the default comes from `prefers-reduced-motion`.
- **Dev hook** (development only): `window.__crew` (move, skip, status, doc, reduced, body, path, stats).

## 9d. Render: an optional path-traced still [built, Phase 8b; ADR-011]

- **Where.** A "Render…" button on the capture bar, in Camera view only, in the sandbox and in a brief. Nothing of it is loaded until it is pressed.
- **What it draws.** The set only, built from the scene document:

| Role | Built from | Surface |
| --- | --- | --- |
| product | `subject` and the live products' own geometry builders; a user's model or picture from this device's store | The material library's traced counterparts |
| turntable | `TURNTABLE_RADIUS`, `TURNTABLE_TOP` | Acrylic, no clear coat |
| backdrop | `cycGeometry.ts` (sweep, two end caps, two trims) in `backdrop.color` | Matte paint, no grain |
| prop (ball, cube, drum) | `SET_PROPS`, when `set.props` | `TRACED_SET` |
| card (two) | `CARDS`, when `set.cards` | Black board on its stand |
| softbox | Each light that is on: a rectangle or disc of `panelDims`, 6 cm in front of its position, facing (0, 0.85, 0), in its colour temperature and power | An area light (emitter only) |
| fill | The mood's three fill panels as an environment, at the mood's intensity | |
| behind everything | The mood's background colour | |

  Never: the room, either flag, the photographer, the softboxes' bodies and stands, the shooting camera's model, the tether.
- **Camera.** The shot's position and aim. Field of view: the viewfinder's share (0.78 of the height, less in a narrow window) of a 24 mm-high sensor behind the shot's lens. Focus at the product's near face (`focusDistance`). Lens opening `SET_SCALE × focal / f-number` millimetres, so the blur is the real lens's on the real product. Exposure 2^EV with ACES tone mapping, as the live view.
- **Size.** Longer side 1,024 px: 819 × 1,024 (4:5), 1,024 × 1,024, 1,024 × 683 (3:2), 1,024 × 576 (16:9).
- **Tracer.** WebGPU (`WebGPUPathTracer` in a `WebGPURenderer`) where the browser has a real WebGPU adapter; otherwise `WebGLPathTracer`, which needs WebGL 2 with `EXT_color_buffer_float`. Refused on software rendering, or when neither can start, with the reason on screen.
- **Samples.** Target 128 per pixel; never above 256. Ends when the least-sampled pixel reaches the target (WebGPU: `maxSamples`; WebGL: checked after every tile). Also ends if the average reaches 256, or if the least-sampled pixel has not advanced for 45 s. Bounces: 10, or 30 with the ring.
- **Dialog.** The picture forming; the label "Render (path traced, set only) · WebGPU|WebGL · N samples per pixel"; least-sampled count, average and elapsed time; Stop (keeps the picture so far); then Download PNG, Save to Journal, Close.
- **File name.** `render-path-traced-set-only-<product>-<aspect>-<N>spp-<tracer>[-stopped].png`. From the Journal: `journal-render-path-traced-set-only-<N>spp-<tracer>-<date>.png`.
- **Journal.** A record gains `render: { tracer, samples, target, stopped } | null`. A record with both `render` and `score` is refused on read. Records from before Phase 8b have no `render` and read as ordinary shots.
- **Never scored.** No review; no attempt recorded in a brief.
- **Memory and frames.** Its own canvas and renderer; freed when the Render ends. The turntable rests while the dialog is open. Figures in PRD-002 "Phase 8b results".
- **Dev hook** (development only, inside the Render's chunk): `window.__render` (progress, result, error, plan, png) and `window.__renderOptions` (`target`, `longSide`, `order`).

## 9e. The gallery [built 2026-11-30; PRD-006, ADR-013]

- **What.** Four historical photographs, each downloaded from the institution that holds the print (`ASSETS.md`), framed on the front wall in date order, with an engraved plaque (photographer; title and year) under each. The list is `gallery/works.ts`; empty it and the frames, the Walk card's list and the section in "Privacy and credits" are gone.
- **Pictures.** The holders' files scaled down whole to WebP in `public/studio/gallery/` (no crop or retouching; at most 1536 px and 200 kB each, tested). Fetched after the room is drawn; a frame shows its mat's paper until its picture arrives. Hung 0.62 to 0.70 m high, larger than the prints.
- **Geometry.** Built in code: moulding (3.2 cm face, 3.5 cm deep), mat (8 cm), picture, plaque (32 × 8 cm). Three merged meshes and one per picture: 7 draw calls and 240 triangles when the wall is in view. No glass.
- **Light.** Every part's `uv1` is the front wall's lightmap coordinate under it, so the frames take the wall's baked light and the set lights and nothing else. Materials carry `userData.borrowsLight`; the bake skips them as surfaces and as casters, and its output is byte-identical with the gallery hung (ADR-013). No atlas chart, no re-bake. The mouldings' faces carry a fixed drawn shade, since borrowed light has no direction.
- **Credit.** A card per work (click the picture in Studio view, or the list in the Walk card): picture and description, photographer, holder and accession number, licence as the holder states it and where it was read, a link to the holder's page. All four are declared in the entry screen's "Privacy and credits".
- **The maker's portrait [added 2026-12-01].** The last frame is the owner's own portrait, the list's one `kind: "maker"` entry: a present-day photograph toned in sepia at the owner's request, labelled as such on its card and in "Privacy and credits", with the owner's own words in place of a holder and licence. The only toned picture (tested).
- **The name [2026-12-01].** Sankofa, "Looking back to see forward." One constant, `GALLERY_NAME` in `works.ts`, the only source file that writes it (tested). Shown on the title plate (the first row of the plaques' texture, so part of their mesh), as the view's label, over the Walk card's list and in "Privacy and credits". Meaning and sources: ADR-013 "Named 2026-12-01".
- **Not part of.** The scene document, share links, a Render (RULES 28g; tested), the analyser. No collision proxy: inside the walls' 0.25 m band.
- **Cost.** PRD-002 "Gallery results"; ADR-013 "Cost".

## 9f. Video [stage 1 built 2026-12-02; PRD-007, ADR-014]

- **What.** In Camera view, "Video…" (beside Render…) records **one full turn** of the turntable as an MP4: 6, 8, 12 or 16 s; 30 or 60 fps; 1080p, 1440p or 4K by the short side, in the setup's aspect (16:9 1080p is 1920 × 1080; 4:5 is 1080 × 1350). It starts where the turntable is and loops. No sound.
- **How a frame is made.** The canvas is taken over (`VideoDriver.tsx`): R3F's frame loop `never`, the drawing buffer at the video's size and pixel ratio 1, the shooting camera's `setViewOffset` to the viewfinder's box (so the framing is a still's), the effects' time at 0. Frame *i* is drawn by `advance(i ÷ fps)` with the turntable at start + 2π · i ÷ N (`subject.tsx` reads `videoHold`). The canvas is hidden behind the dialog meanwhile. Undo and redo are ignored.
- **Quality.** The Cinema tier is held for the recording (`qualityRuntime.hold`, not a document change), except the turntable's mirror and see-through glass, which keep the live setting (ADR-014 "Stage 1 as built"). Depth of field's resolution, bloom's levels and the vignette's darkness are set so the video looks like the viewfinder at its own size (`recordingLook`). The contact shadow is baked on every frame drawn, and once more at the end.
- **Encoding.** WebCodecs H.264 High, the lowest level that fits (`avcLevels`; 4.0 for 1080p30, 5.2 for 2160p60), 0.15 bits per pixel per frame, a keyframe a second, through Mediabunny 1.66.5 (`ASSETS.md`). Saved straight to a file picked when Record is pressed (`showSaveFilePicker`, Chrome and Edge), with the index reserved at the front and the file kept only if the video finishes; elsewhere built in memory and downloaded.
- **Afterwards** (finished, cancelled or failed): frame loop `demand`, the canvas's size and pixel ratio, the camera's view, the quality, the turntable's angle; a few frames asked for (RULES 23).
- **File name.** `video-turntable-<product>-<aspect>-<size>-<fps>fps-<seconds>s.mp4`.
- **Not part of.** The scene document, share links, the Journal, the analyser, a Render; never scored (RULES 28i).
- **Cost.** ADR-014 "Stage 1 as built"; PRD-002 "Video results".

## 9g. The video editor [stage A built 2026-12-02, B and C 2026-12-03; PRD-008, ADR-015]

- **What.** Cut studio recordings together, with speed, filters, effects and transitions, add one song and titles, export one MP4. Opened from the Video dialog: "Edit video…" after a recording (it is added at the end), or "Open the editor".
- **Editor stage D [2026-12-03].** The edit's document is version 5 (`project.ts`): `clipSrc` and `clipLocal` map a clip's time to its recording (reverse, `hold`, `ramp`); `titlePose` animates titles; `soundParts` lists every sound for the preview and the export; `applyTemplate` takes a `Template` (`templates.ts`). `media.ts` reads frames backwards (`back`, `backAt`); `player.ts` plays through streams (forward, backward, still) and video overlays; `exporter.ts` makes MP4, WebM, GIF (`gif.ts`) and PNG; `voice.ts` records the microphone. ADR-015 "Stage D".
- **Video stages 2 and 3 [2026-12-03].** `video/plan.ts`: `movePose`, `movesAt`, `MoveSample`. `VideoDriver.cameraAt` says when the camera is at a pose; `StudioScene.runVideo` takes `at(i)` (a turn and a pose for each frame) and `startPerforming` samples the user's moves. ADR-014 "Stages 2 and 3 as built".
- **Toasts and type [2026-12-03].** `components/ui/toast.tsx` wraps Sileo (`toast.show({ id, tone, title, detail, action, lasts, openFor, icon, spin })`, `toast.dismiss`, `toast.clear`, `Toaster`); the editor says things with `say(tone, title, detail)` and `failed(title, error)` (`EditorPage.tsx`), and its export toast reads a signal (`ExportProgressLine`). The tones' colours are in `edit/theme.ts`. The app's typeface is `--font-sans` (Geist) and `--font-mono` (Geist Mono) in `app/globals.css`, loaded in `app/layout.tsx`. ADR-017.
- **Presets [2026-12-03].** The lists are in `studio/edit/project.ts` (`TRANSITIONS` 28, `LOOKS` 19, `MOTIONS` 10, `CLIP_AMOUNTS` 10, `STICKERS` 50); the project is version 4 (older versions upgraded in `validateProject`). `compose.ts` draws them: `drawMix` for transitions, `drawLayer` for a clip's look, wash and effects, with a pool of scratch canvases (`scratch`, released by `dropScratch`). The library's families are `TRANSITION_GROUPS`, `EFFECT_GROUPS`, `LOOK_GROUPS` (`panels.tsx`) and `STICKER_GROUPS` (`stickers.ts`). ADR-015 "More presets".
- **Previews [2026-12-03].** Library tiles under the pointer show their change in the viewer after 140 ms (`EditorPage.showPreview` → `Player.preview(p, at, stretch)`, planned by `studio/edit/preview.ts` `previewPlan`); clicking makes it (`commitPreview`, one undo step) and plays a moving change once. Tiles are drawn by `drawFrame` from the timeline's pictures (`components/edit/previews.tsx`). The canvas is resized through `Player.resize`, which draws again at once. The playhead's head and line take the pointer (`data-playhead-head`, `data-playhead-line`).
- **shadcn/ui and the floating layer [2026-12-03].** The editor's controls are presets over `src/components/ui` (`components/edit/ui.tsx`). Tooltips, menus, popovers, the select's list, dialogs and toasts are portalled into `[data-editor-layer]` (fixed, no size) through `components/ui/portal.tsx`. The root carries `dark` and shadcn/ui's tokens inline. No CSS module (`editor.module.css` is gone). ADR-015 "The shake, shadcn/ui in the editor, and alignment".
- **A modern editor [2026-12-03].** Colours inline on the root from `components/edit/theme.ts` (`rootStyle`); slider, scrollbar, tooltip and entrance styles in `editor.module.css`; nothing in `globals.css`. Properties in tabs and cards; clips drawn between `clipSeams`; a right-click menu; files dropped on the page routed by `studio/edit/dropped.ts` and checked as chosen ones; toasts instead of a status bar; the ⋯ menu holds Open, Save and the shortcuts. ADR-015 "A modern editor".
- **A page of its own [2026-12-03].** `/studio/edit` (`app/studio/edit/page.tsx` → `EditorClient` → `EditorPage`). The studio is mounted in the `/studio` layout (`StudioShell`), hidden, inert and resting while the editor is in front, and is started only once `/studio` itself is shown. The recording goes over in memory (`studio/edit/handoff.ts`). Layout: title bar, library | viewer | properties with splitters (sizes in `localStorage` `three-lab.studio.edit-layout.v1`), toolbar and timeline, status bar; export in a popover; tokens `.ed-root` in `globals.css`; controls in `components/edit/ui.tsx`; timecodes in `studio/edit/timecode.ts`; waveforms by `songPeaks` (100 peaks a second, kept per song). ADR-015 "The editor as its own page".
- **Layout [stage B, 2026-12-03].** A top bar (facts, status, project file, export size, Export); the library on the left (`panels.tsx`: Media, Audio, Text, Transitions, Effects, Filters, Adjust); the player in the centre (with the frame's shape); the selection's properties on the right; a toolbar over labelled tracks (Text, Video, Music) at the bottom.
- **Version 2 of the document [stage B].**
  - Clips also carry `speed`, `fit`, `look`, `brightness`, `contrast`, `saturation`, `vignette`, `blur`, `grain`, `motion`, `fadeIn`, `fadeOut` and `transition` (kind, duration).
  - Titles also carry `color` and `box`; the project carries `frame` (auto, 16:9, 9:16, 1:1, 4:5).
  - A clip lasts (out − in) ÷ speed; a transition overlaps it with the clip before (at most half of either). `layersAt(t)` gives the one or two clips on screen.
  - Version 1 projects are read and upgraded.
- **Version 3 of the document [stage C, 2026-12-03].**
  - Every clip, title and overlay carries a `transform`:
    - `x`, `y`: −1 to 1, a share of the frame from its centre;
    - `scale`: 0.05 to 5;
    - `rotation`: −360° to 360°;
    - `opacity`: 0 to 1.
  - Every clip, title and overlay also carries `keys`: up to 40 whole-transform keyframes, `smooth` or `linear`.
  - Key times:
    - a clip's keys are in its recording's time;
    - a title's or overlay's keys are seconds from its start.
  - With keyframes, a change at the playhead sets or adds the keyframe there.
  - `overlays` (up to 30), drawn above clips and below titles:
    - a logo: an `image` media entry, `checkPicture`ed whenever it is read;
    - a sticker: one of 12 in `stickers.ts`, drawn in code.
  - Versions 1 and 2 are upgraded.
  - `drawFrame` returns where it drew each item (`Box`), for the handles on the picture (`CanvasHandles.tsx`).
- **Copy, cut and paste [stage C].**
  - ⌘C, ⌘X, ⌘V and toolbar buttons, on a selection of several (Shift- or ⌘-click).
  - Clips are pasted after the clip under the playhead; titles and overlays from the playhead, keeping their spacing.
  - The clipboard is the page's own (`clipboard.ts`), never the system's.
  - Escape clears the selection before it closes the editor.
- **Drawing [stage B].** `drawFrame` draws each clip fitted, moved, filtered (the canvas's CSS-style filters), with its vignette, seeded grain and fades, and mixes two for a transition. No shaders.
- **The document.** `EditProject` (`studio/edit/project.ts`):
  - `media`: recordings and songs by SHA-256, with name, bytes, duration, and for video the size and fps;
  - `clips`: `id`, `media`, `in`, `out`;
  - `titles`: `id`, `text`, `start`, `end`, `style` sans|serif, `size` s|m|l, `place` top|middle|bottom;
  - `music`: `media`, `offset`, `volume` 0–1, `fadeIn`, `fadeOut` 0–10 s;
  - `nextId`.

  Limits in `EDIT_LIMITS`: 60 clips, 20 titles, 10 minutes, 0.2 s minimum clip, recordings up to 400 MB and 4096 px, songs up to 60 MB and 10 minutes. Commands clamp and land on whole frames; 100 undo steps.
- **The timeline.** Clips one after another; the first clip sets the export's size and frame rate, and other shapes are fitted whole on black. Titles sit on the timeline and fade over 0.25 s. The music runs the edit's length from `offset`, with the `musicGain` curve.
- **Interaction.**
  - Mouse: drag the selected clip's edges to trim, drag a clip to reorder, drag a title or its edges, click or drag the ruler to seek.
  - Inspector: typed times; Earlier and Later.
  - Keys: Space plays, S splits, Delete removes the selection, ←/→ step a frame, ⌘Z and ⇧⌘Z undo and redo, ⌘C ⌘X ⌘V copy, cut and paste [stage C], Escape clears the selection. Quick runs of one control fold into one undo step. The studio's undo keys are ignored while the editor is open.
- **Preview.** `player.ts`: real time, clocked by the music when there is music, may skip late frames; draws with `drawFrame`.
  - Playing draws each decoded frame straight into the preview.
  - Seeks run one at a time and keep only the latest request; the last frame read is kept and redrawn when only titles or music change.
  - The playhead's time is a small store (`components/edit/clock.ts`), not React state.
- **Timeline pictures.** `media.ts`, `thumbnailsFor`: keyframes only, one decoder a recording, one recording at a time, one sheet each, kept for the visit; a failure is retried once and then shown on the clip.
- **The studio behind it.** While the editor is open the turntable rests, so the live canvas draws nothing; it resumes on close.
- **Export.** `exporter.ts`:
  - every frame; H.264 at `video/support.ts`'s level and bitrate;
  - music mixed by `OfflineAudioContext` at 48 kHz, AAC 192 kb/s, or Opus 160 kb/s where AAC cannot be made (said in the dialog);
  - written beside the picture a second at a time;
  - a picked file (kept only if it finishes) or a download. `studio-edit-<W>x<H>-<fps>fps-<s>s.mp4`.
- **Storage.** Media in OPFS `studio-edit/media/<sha256>`, or in memory where there is no OPFS; the project in `localStorage` `studio-edit-v1`, validated on read. The project file `.studioedit` holds the JSON and every media file, checked by length and hash (`container.ts`).
- **Fonts.** Geist and Playfair Display (SIL OFL 1.1), built into the site by `next/font/google`. Playfair is not preloaded.
- **Not part of.** The scene document, share links, the Journal, the analyser, a Render, the live studio's renderer (no WebGL). Never scored.
- **Cost.** ADR-015 "Stage A as built", "Stage B as built", "Stage C as built"; PRD-002 "Video editor results".

## 10. Performance [measurement and tiers built; targets are placeholders, PRD-002]

Desktop tiers. **Still placeholders:** measured on one machine only, which is not enough to set them.

| Tier | Device | fps | Draw calls | Triangles | Texture memory |
| --- | --- | --- | --- | --- | --- |
| Low | integrated GPU laptop | 30 | ≤ 120 | ≤ 250k | ≤ 200 MB |
| Medium | laptop with a modest GPU | 60 | ≤ 200 | ≤ 400k | ≤ 300 MB |
| High | discrete GPU | 60 | ≤ 350 | ≤ 1M | ≤ 500 MB |
| Cinema | any, on demand | none | n/a | n/a | n/a |

**[built, Phase 1; ADR-009]** What each tier renders, Auto (the default), and the rules for heavy effects:

| | Low | Medium | High | Cinema |
| --- | --- | --- | --- | --- |
| Pixel ratio (max → adaptive floor) | 1 → 0.75 | 1.5 → 1 | 2 → 1.25 | screen's, fixed |
| MSAA | 0 | 0 | 4 | 4 |
| Camera view: transmission glass | off | half-size buffer | on | on |
| Camera view: mirror turntable | off | off | 512 | 1024 |
| Camera view: bloom | off | off | on | on |
| Camera view: depth of field | on; background blur's last pass at half size | on; background blur's last pass at half size | on | on |
| Key shadow map / reflection map | 512 / 128 | 1024 / 256 | 1024 / 256 | 2048 / 256 |

- **Depth of field's background blur [2026-11-29; ADR-009 "Performance pass"].** The effect library draws the last blur pass of what is behind the focus at the picture's full resolution (the foreground's at half). Low and Medium draw it at half (`dof.ts`; the tier field is `camera.dofBackground`). The focus map and the mask that keeps sharp things out of the blur stay full size, so in-focus edges are unchanged; small bright highlights in the blurred background are slightly softer. About 13 MB less memory in Camera view at Medium.
- **Studio view never draws** transmission, the mirror, depth of field or bloom, at any tier. The glass there is a cheap additive stand-in: same reflections and highlights, no refraction or tint.
- **Auto** ladder (2× screen): High 2 → 1.25, Medium 1.5 → 1, Low 1 → 0.75; starts on Medium 1.5. Cost is GPU time from `EXT_disjoint_timer_query_webgl2` where available (frame interval otherwise, step-down only). Hysteresis rules in ADR-009 §4.
- **On demand:** `frameloop="demand"`. Anything that animates calls `invalidate()`; idle is 0 frames per second.
- **Memory:** no canvas antialiasing; both cameras stay mounted (three.js keeps a transmission buffer per camera object and never frees it).
- **Static props** are merged by material (`StaticBatch`): 272 meshes → 73 draw calls.

Phase 1 numbers (PRD-002 "Phase 1 results"): Medium is at or under the Medium budget for draw calls, triangles and memory in all three scenes (Walk 182 / 56k / 140 MB, Set 143 / 49k / 140 MB, Shoot 100 / 55k / 252 MB). Medium's frame rate is not verified on a quiet machine.

### 10.1 Measured baseline [built, Phase 0]

Apple M3 MacBook (integrated GPU, 8 GB, 60 Hz), Chrome 158, renderer `ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)`, 2560 × 1600 drawing buffer, development build, Quality High, vsync on, measured 2026-11-28. Details, ablations and caveats are in PRD-002 "Baseline"; raw JSON is in `docs/studio/perf/`.

| Scene | p50 / p95 / p99 frame time (ms) | Mean fps | Draw calls | Triangles | Textures | Geometries |
| --- | --- | --- | --- | --- | --- | --- |
| Walk (Wide view) | 33.3 / 34.0 / 50.0 | 29.9 | 508 | 80,295 | 45 | 253 |
| Set (close view) | 33.3 / 50.0 / 50.3 | 28.5 | 351 | 71,975 | 46 | 265 |
| Shoot (Camera view, all effects) | 50.0 / 50.8 / 66.6 | 21.2 | 239 | 72,729 | 64 | 256 |

Texture memory in MB is **not measured**. Other device classes are **not measured**. Largest costs by ablation: transmission glass (33–45% of the frame in every scene), the reflection rebuild during a light drag, and depth of field in Shoot (about a quarter).

### 10.2 Measurement tools [built, Phase 0]

- **Overlay.** Development only; the backtick key (`` ` ``) toggles it. Shows fps, frame time, worst frame, main-thread time, draw calls, triangles, textures, geometries, shader programs, JS heap and the GPU renderer string. Counters cover the whole frame, all passes.
- **`window.__perf`.** Development only. `run({ scene, ablate?, lightDrag?, durationMs?, warmupMs? })` pins the scene state, flies the fixed camera path out and back once unrecorded and once recorded, and resolves with frame-time percentiles and counters. `info()` returns the renderer string and canvas size; `reset()` hands the camera back.
- **Scenes.** Walk tracks 4.6 m along the front of the room from the Wide view (since 2026-11-29 the reframed one, so Walk's numbers before and after that date are of different pictures). Set cranes across the set from the Set view. Shoot is Camera view on the hero shot with a 38° azimuth sweep. All use the app's default state.
- **Ablations.** `transmission`, `mirror`, `dof`, `bloom`, `shadows`, `envRebuild` (`pointLights` went with the lights in Phase 4). Each is a switch read by the scene that is permanently off outside development. One more switch puts a cost back instead of removing one: `dofFull` (depth of field as Medium and Low drew it before 2026-11-29); `npm run perf -- --with dofFull` applies it to every run, so old and new can be alternated in one session.
- **`npm run perf`.** Runs a vsync pass (baselines) and an uncapped pass (baselines, ablations, light drag), and writes JSON to `perf-results/`. Refuses software GL. Uses the installed Chrome through the DevTools pipe; no added dependency. **[built, Phase 1]** Options `--tier`, `--drag`, `--idle`, `--auto <ms>`, `--headless`, `--label`.
- **WebGL allocation ledger [built, Phase 1].** `scripts/perf-glmem.js`, injected before the app loads, counts every texture and renderbuffer allocation (format × size, until deleted) and frames that issued draw calls. Works on any version of the studio. Every harness run records it as `gpuMemory`.
- **`window.__perf` additions [built, Phase 1].** `run({ tier, resolution })`; `still(scene, { shot, ablate })` holds a scene's exact start pose (pixel-comparable screenshots); `autoLog()`; `counters()` (reflection rebuilds by size). Results add `tier`, `pixelRatio`, `gpuMs`, `envRebuildsBySize` and `batches`.
- **Production.** The overlay, the hook and the probe are loaded behind a build-time `NODE_ENV === "development"` check and are not emitted into production builds. Check after `npm run build`: searching `.next` for `__perf` finds nothing.

## 11. Acceptance tests [planned]

**Identity**
1. The flag exists in the scene in Noir and Daylight, at the position in §3. **[built, Phase 4]**
2. **[built]** `npm test`: band boundaries at thirds; star has five points, upright, centred, vertical extent equals the gold band; aspect ratio 2:3; colour constants match.
3. Screenshot test of the Wide view in both moods: flag visible, colours recognisably red, gold, green, not shifted toward other hues, star legible. **[checked, Phase 4]** Straight-on screenshots of both flags in both moods under all six presets, pixels measured (ADR-007 "Phase 4"). ~~The Wide view itself still shows only the flag's edge.~~ **[checked, 2026-11-29]** The Wide view was reframed and now shows the whole flag in both moods (§6; ADR-007 "Wide view reframed"): by test at ten window sizes, and by screenshot under all six presets with the bands' hues measured in that view (Noir 356° / 47° / 140°, Daylight 351° / 53° / 151°).
3a. **[built, Phase 4]** `npm test`: two moods fully specified; the lightmap's charts are real size, inside the square and a gutter apart; the document takes Daylight and upgrades older setups; the store shows the entry screen on a first visit, remembers the choice, never changes mood in a session (command, undo, redo, reset, harness) and keeps the setup across a change of mood.
4. The flag is never inside the set lights' shadow pass and does not glare under any of the six lighting presets.
4a. **[built]** `npm test`: US flag proportion 1.9, 13 stripes, union size and corner, 50 stars in rows of 6 and 5, same hoist and height as the Ghana flag, union at the observer's left. Both flags: same shadow and glare checks as item 4.

**Privacy**
5. With a product PNG loaded, the browser network panel shows no request carrying the image or model. **[checked, Phase 3]** §8.

**Products**
6. Each preset (Bottle, Watch, Jewellery) loads and holds the Medium budget. **[measured, Phase 2]** PRD-002 "Phase 2 results".
7. A synthetic set of studio-rendered product PNGs yields the expected best rung (round items → Revolve). **[built, Phase 3]** `npm test`: test set ≥ 90% (23/24 now) and hold-outs no worse than at the freeze (15/16, 16/18).
8. Broken, oversized or malformed imports are rejected with a plain message and never freeze the page. **[built, Phase 2; pictures, Phase 3]** `npm test` (hand-made good and bad files, and 300 randomly damaged ones) and a browser run of 16 files.
8a. **[built, Phase 2]** `npm test`: every preset is a valid product at a plausible real size that fits the turntable; all seven material classes exist and are used; the watch's credit is exactly the decided line and the brand is named in one source file; every preset survives every shot within the camera's limits; the reference bottle's shots and shape are unchanged; hands at 10:10; the brilliant cut has 57 flat facets and a closed surface.

**Performance**
9. Phase 0 harness produces JSON on real hardware; no claim is made from software GL. **[built]** `npm run perf`.

**Scene document and quality [built, Phase 1]**
- `npm test`: the reducer never mutates or produces an invalid document; undo/redo for light moves, backdrop and camera; slider drags coalesce; quality is not an undo step; validation names the bad field and never throws; Auto settles within 3 s and holds for 60 s on simulated fast, mid and weak GPUs, does not flip-flop at the edge, and ignores idle gaps.

**Quality gate (every change)**
10. `npx tsc --noEmit`, `npm run lint` and `npm test` clean; zero console errors by message type; screenshots of the changed views.

## 12. Non-functional

- Desktop only; mouse and keyboard; all controls keyboard-reachable. A device whose main input is touch is shown the "desktop only" screen at `/studio` and `/studio/edit` and nothing of the studio is loaded (`TOUCH_ONLY_QUERY`, `boot.test.ts`).
- Colour is never the only carrier of information in the UI.
- First interactive in about 5 s on a fast connection with the room shown progressively.
- Static hosting is sufficient (no server code).
