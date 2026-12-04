# Big Studio — vision, feasibility and roadmap

Status: **Proposed.** Nothing here is ratified until you say so. Decisions are written as ADRs so they can be accepted, changed or rejected one by one.

## 1. What this is

A photography studio that runs in the browser (Next.js + react-three-fiber), starting from a bottle on a cyc wall and growing into a believable studio where **people shoot their own products**, with a photographer character as a later layer. It is a studio only: one room, many setups, many products.

## 1a. Decisions made (your answers)

| Topic | Decision | Consequence |
| --- | --- | --- |
| Purpose | A **portfolio piece** and an **exploration** | Polish and a clear story matter more than breadth; no commercial obligations yet, but avoid choices that block them |
| Privacy and hosting | **Everything stays on the user's device** | No backend, no accounts, no uploads. The site can be fully static. Server-based features are out of scope |
| Devices | **Desktop only** (non-negotiable) | No phone tier. Budgets assume laptops and desktops. Mouse and keyboard first |
| Look | **Users choose dark or bright** | Two baked room moods, loaded one at a time (ADR-002) |
| Assets | Users can bring Blender models, free libraries and commissioned work. **You are not making GLBs yet** | We build the presets procedurally and use free-licence props; import stays as a feature for users who can model (PRD-005, ADR-003) |
| Game tone | **Our pick: relaxed sandbox, with optional briefs and soft progression, no failure states** | Rationale in PRD-003 |
| Products | **Variable.** Presets: Bottle, Watch, Jewellery. Users upload a PNG and we make it 3D where possible, **on-device only** | PRD-005 and ADR-006. Honest fidelity ladder, no server-side generation |
| Watch | A **fan tribute** to a Ghanaian heritage brand, with no relationship with the brand | Parametric watch of its own design; since 2026-11-30 the dial carries the maker's name and mark and the Ghana coat of arms (owner's decision, RULES 6), with a clear unofficial label and a "Privacy and credits" note (PRD-005) |
| Background removal | Start with transparent PNGs, a manual brush and simple tools; no learned model | No licence risk. Learned model only if we later confirm a safe licence (ADR-006) |
| Mood | **Picked once on entry** (Noir or Daylight) | Only one lightmap set loads, no live switching cost (ADR-002) |
| Modelling | **Everything procedural for now**; no Blender work. *Changed 2026-12-01 for the photographer only:* Blender work on the owner's other machine (not this one), from a written brief | Props and presets built in code; baking needs a code-based route (ADR-002: script bake, accepted). The photographer v2 spike builds his body in Blender with MPFB2 (CC0): `briefs/photographer-v2-blender.md` |
| Test images | **Renders captured from the studio itself** first | Exact alpha; tests the geometry steps cleanly (ADR-006) |
| Watch credit | **Named, small, clearly unofficial** | "Unofficial fan tribute to Caveman Watches. Not affiliated with or endorsed by the brand." (PRD-005) |
| Start | **Phase 0 (measure), then Phase 1 (fast)** | No new features before real numbers exist |
| **Identity** | **The Ghana flag on the studio wall** | Permanent, both moods, back wall left of the cyc (ADR-007, SPEC §9) |
| Flag details | **Keep** colours `#CF0921 / #FCD20F / #006B3D / #000000`, size 3.0 × 2.0 m, hung **right after Phase 0** | Phase 0b (PHASES.md) |
| **Second flag** (2026-11-28) | **The flag of the United States on the right wall**, between the back corner and the roll-up door | Same height and hoist as the Ghana flag, built the same way (ADR-008, SPEC §9a) |
| **Studio name** (2026-11-28) | **SMALL GOD’S STUDIO** on the back-wall sign, replacing "AURÉ STUDIO" | The bottle's label brand stays "AURÉ" (made up) |
| Controls (2026-11-30, replaces the 2026-11-28 collapsible side panel) | **A dock** | A bottom-centre dock of categories (Product, Lighting, Set, Camera, Walk in Studio view, Play, Share) plus the Studio/Camera switch; in Camera view the capture buttons sit beside it. Choosing a category opens a card of its tools above its icon; choosing a tool shuts the card, while sliders, switches and the light and share groups stay open for adjusting. Escape or a click outside shuts it. Nothing else covers the picture. Dark-tinted glass (blur and saturation behind it) so white text keeps its contrast over a bright room, with an opaque fallback where blur is missing or "reduce transparency" is set. Cards grow out of their icon and fold back into it; their contents rise in one by one; all motion is off under "reduce motion". The title sits in a small glass chip whose hint line shows once per view (remembered on this device), then folds away. Sliders, checkboxes, tabs and choice rows are shadcn/ui components (2026-11-30), themed to the glass; tabs are real tabs (product, Key/Fill/Rim, Studio/Camera), one-of-a-few choices are toggle groups, and ticking or sliding never shuts a card. UI state only, not saved |
| Baking spike | **Approved** | Phase 1b; settles ADR-002 before Phases 2–4 |
| Quality (2026-11-28) | **Low / Medium / High / Cinema tiers with Auto (the default)**; heavy effects in Camera view only | ADR-009. Studio view looks slightly different from before (glass, no bloom); Camera view at High is unchanged |
| Saving (2026-11-28) | **Setups save on this device automatically**, with undo and redo | ADR-004, SPEC §5. No file export yet |
| Sharing (2026-11-29) | **Share links carry the setup in the address's fragment**, never pictures or models; read strictly; nothing is uploaded | ADR-004 "Share links as built", SPEC §5. Built in Phase 5, accepted |
| Performance and framing pass (2026-11-29) | **Wide view reframed to show the whole Ghana flag** (it no longer shows the sign or the US flag); **depth of field's background blur at half size on Medium and Low**; Camera view at Medium measured on a quiet machine | ADR-007 "Wide view reframed", ADR-009 "Performance pass", PRD-002 "Performance and framing pass". Built and accepted; the bottle in Camera view at Medium is still open |
| Walking (2026-11-29) | **First-person walk with a Rapier capsule** against upright collision proxies built from the props' own placements | ADR-005 "Item 7 as built", SPEC §6. Built in Phase 5, accepted |
| Play (2026-11-29) | **Optional briefs, an analyser that explains its score, and a Studio Journal; no Credits, unlocks or gear gating** | ADR-010 (Proposed), PRD-003 "Built so far", SPEC §9b. Colour is judged from the setup's light, not the frame's hue (a deviation from PRD-003). The Progression section of PRD-003 is not built: it contradicts RULES 8. Built in Phase 6, accepted |
| Photographer (2026-11-29) | **Made in code, no third-party character or animation; grid navigation; a hand-written state machine; planted feet with leg IK; one directed action, "move a light"** | ADR-005 "Phase 7 as built" (Proposed; three deviations from ADR-005 stated there), PRD-004 "Built so far", SPEC §9c, `ASSETS.md`. At rest behind the shooting camera; hidden in Camera view. Built in Phase 7, accepted |
| Photographer v2 (2026-12-01) | **A human-looking photographer: "a good game character", not GTA V close-ups.** Body from MPFB2 (CC0), base motion from Quaternius UAL (CC0), his own motions captured from the owner later; the v1 footstep planner and IK keep authority | ADR-005 "Photographer v2" (Proposed), PRD-004 "Photographer v2", PHASES "Phase 12". **Spike approved by the owner;** step 1 (the body, in Blender on the owner's machine) is the brief `briefs/photographer-v2-blender.md`. Proposed budget ≤ 35k triangles, ≤ 90 bones, ≤ 30 MB. **Spike run 2026-12-01** (development only, `?crew=v2`): reads as a person from 5 m and when walking, not yet good at 1 m; zero foot slip; inside budget except draw calls (8). **The owner's decision: no-go (2026-12-01).** **Reversed 2026-12-02 with the owner's reworked character, modelled on the studio's maker at their request: v2 is the photographer, accepted by the owner the same day** (one draw call, blinks, the owner's idle at 12 frames a second only when seen, leans to reach the stand); `?crew=v1` shows v1 (ADR-005 "Photographer v2 adopted") |
| Video (2026-12-02) | **Video of the product, rendered frame by frame on this computer: no dropped frames, up to 4K, MP4 (H.264), no sound, nothing uploaded.** In stages: a turntable turn (built), camera moves, then your own moves replayed. The owner's decisions: these recommendations ("your recommendations are fine"): frame-by-frame rendering, Mediabunny for the file, 1080p and 1440p first and 4K after a memory check | PRD-007, ADR-014 (Proposed), SPEC §9f, `ASSETS.md` (Mediabunny, MPL-2.0). **Stage 1 built 2026-12-02, awaiting acceptance:** Cinema quality except the mirror and glass, which stay as the viewfinder shows them; 12 s at 1080p in 9 s and 6 s at 4K in 16 s on the M3; memory back to where it was after each |
| Video editor (2026-12-02) | **An optional editor for studio recordings, in the browser and on this computer: trim, split, delete, reorder, one song with volume and fades, titles, undo, a preview with sound, MP4 export (H.264 + AAC, or Opus where AAC cannot be made).** Built on Mediabunny, Canvas 2D and Web Audio; no editor adopted (licences, telemetry, maintenance). The owner's decisions: these recommendations ("Let's go with your recommendations asap!"): no bundled music, studio recordings only, Opus labelled, two OFL fonts | PRD-008, ADR-015 (Proposed), SPEC §9g, `ASSETS.md` (Playfair Display, Geist). **Stage A built 2026-12-02 and stage B on 2026-12-03, accepted by the owner 2026-12-03.** Stage B: a standard layout (library, player, properties, labelled tracks), transitions, speed, filters, colour adjustment, effects, the frame's shape, export sizes. **Stage C built and accepted by the owner 2026-12-03:** logos (the user's own pictures, at the owner's request), 12 stickers drawn in code, keyframes on clips, titles and overlays, moving, sizing and turning on the picture, and copy, cut and paste of several items (the page's own clipboard). **Its own page, a sharper layout and one icon set, 2026-12-03, awaiting acceptance:** `/studio/edit`, with the studio waiting behind it as it was; resizable panels, frame timecode, scrubbable numbers, a drawn ruler, a music waveform, an export popover, a status bar (ADR-015 "The editor as its own page") |
| Modern editor (2026-12-03) | **A more modern, sleek, minimal editor, at the owner's request** (their screenshot had shown a stale stylesheet). Soft panels, a ⋯ menu, tabbed properties, clips meeting at transitions, right-click menu, file drop, toasts; the colours now live on the editor itself | ADR-015 "A modern editor", awaiting acceptance |
| Editor stage D; video stages 2 and 3 (2026-12-03) | **The editor gains reverse, freeze frame, speed ramp, crop, markers, snapping, a second video layer, a voice-over and more sounds, title animations, WebM, GIF and still export, and templates. The studio records camera moves and the user's own moves** | ADR-015 "Stage D", ADR-014 "Stages 2 and 3 as built"; awaiting acceptance |
| Toasts and type (2026-12-03) | **The editor's toasts are Sileo (the owner's choice), one variant per kind of message; the whole app is set in Geist (the studio was in Arial)** | ADR-017, awaiting acceptance; Sileo publishes no licence text (the owner's to accept) |
| Editor: more presets (2026-12-03) | **28 transitions, 21 effects, 19 filters and 50 stickers, all drawn in code, in families in the library** | ADR-015 "More presets", awaiting acceptance |
| Editor: previews, playhead grab, steady picture, panels that fit (2026-12-03) | **Effects, filters and transitions preview in the viewer on hover and play once when applied; tiles show them on the user's clip; a grab cursor on the playhead; no flash on a shape change; panels fit any width** | ADR-015 "Previews…", awaiting acceptance |
| Editor: shake, shadcn/ui, alignment (2026-12-03) | **The up-and-down shake was a tooltip taking room in the page; fixed. The editor's controls are now shadcn/ui components; icons sit centred on whole pixels** | ADR-015 "The shake, shadcn/ui in the editor, and alignment", RULES 16b, awaiting acceptance |
| Icons (2026-12-03) | **One icon set across the app: Phosphor, built into the site** (not Iconify's component, which fetches icons from its servers). Replaced lucide-react, the dock's hand-drawn icons and characters used as icons | ADR-016 (Proposed), RULES 16a, `ASSETS.md` |
| Render (2026-11-29) | **An optional path-traced still of the set only, labelled "Render (path traced, set only)" and never scored.** The owner's decisions: WebGPU first with the WebGL tracer as the fallback; 128 samples per pixel with a hard cap of 256; stop on the least-sampled pixel; refuse only on software rendering or when neither tracer can start | ADR-011 (Accepted), SPEC §9d, PRD-002 "Phase 8b results", `ASSETS.md`. The live view is unchanged when Render is never pressed. The room, both flags and the photographer are never traced. Built in Phase 8b, accepted 2026-11-29 |
| Studio realism (2026-11-30) | **A real tether workstation and exit door: real-sized equipment modelled on real products with their names and marks, every cable a checked route with two real ends, and a "Privacy and credits" note on the entry screen saying the equipment is unofficial.** The owner's exception to RULES 10 | ADR-012 (Accepted), RULES 10 (amended) and 25d, `ASSETS.md`. Brands live in `workstation/brands.ts` only. Built in Phase 9, accepted 2026-11-30 |
| Gallery (2026-11-30), named **Sankofa** (2026-12-01) | **Four framed historical photographs on the front wall, each from the institution that holds the print, with a plaque naming the photographer, a credit card and a declaration in "Privacy and credits"** | PRD-006, ADR-013 (Accepted), SPEC §9e, `ASSETS.md`. Cameron, Muybridge, Lutterodt and Son (Accra), Hine. The works live in one list (`gallery/works.ts`); the frames take the wall's baked light, so no re-bake. Built 2026-11-30 at the owner's request, **accepted 2026-12-01**; the fourth frame (*Five Men*) confirmed by the owner on 2026-12-01. **2026-12-01: a fifth frame, the owner's own portrait** ("The Art of Becoming, 2020–present"), toned in sepia at the owner's request and labelled as a present-day photograph. The originals are kept locally, not committed. **Named Sankofa** (Akan, "go back and get it"; "Looking back to see forward"), on a brass title plate at the left end of the wall and as the view's name (ADR-013 "Named 2026-12-01") |
| Dialog motion (2026-12-01) | **Every dialog fades and rises in, and eases back out, instead of appearing and vanishing** | The backdrop fades while the panel rises 14 px and settles from 96.5% size in 0.34 s; closing takes 0.2 s, during which the dialog can no longer be clicked or focused. The dock's curves. All eight: Privacy and credits, the gallery card, Briefs, Review, Journal, Render, and the picture editor. Off under the system's reduced-motion setting and under the studio's own "Reduce motion" switch. `components/ui/presence.tsx`, `globals.css`; a test keeps every dialog on it. UI only, not saved |
| Front door (2026-12-03) | **A phone or tablet at `/studio` is shown a "desktop only" screen, and the studio's loading is one designed screen that says what is happening**, at the owner's request | *Desktop only:* a device whose main input is touch (`(hover: none) and (pointer: coarse)`; the window's width and the browser's name are not asked) gets a drawing of the studio on a monitor, "The studio needs a computer", "Copy the link" and a way back to the home page. Neither the studio nor the editor is started, so none of their code or the room is fetched; there is no "continue anyway" (RULES 1). *Loading:* the studio's own capture of the Bottle (not a picture of the room: those show the flag, RULES 5) under a dark gradient from the bottom right, with three real steps reported by the code that does them (opening the studio, loading the chosen room, building the set), no timer and no percentage; it stays as one screen from the server's first paint until the room's first frame is drawn, then fades and the studio is there. It stands down for the entry screen and comes back once a mood is chosen. `studio/boot.ts` (tested), `components/StudioBoot.tsx`, `DesktopOnly.tsx`, `StudioShell.tsx`. **Accepted by the owner 2026-12-03.** Checked in Chrome's phone emulation only, not on a real phone. **2026-12-04, at the owner's request: the video editor opens behind the same screen** (it had a line of grey text). The screen is now one component, `components/LoadingScreen.tsx`, used by both; the editor's steps are opening the editor, opening your project (or "Adding your recording" when the studio handed one over), loading titles and sound, over the first frame of the studio's turntable clip (`studio/edit/boot.ts`, tested; `components/edit/EditorBoot.tsx`; ADR-015 "The editor's loading screen"). **Accepted by the owner 2026-12-04** |
| Building | **Phase 0 (Measure) built and accepted (2026-11-28). Phase 0b (Flag) built, awaiting acceptance; Wide view framing is an open question. Phase 1 (Fast and foundations) built, awaiting acceptance; Medium's frame rate is not verified on a quiet machine.** Nothing later has started. Per-phase definitions of done and prompts are in [PHASES.md](./PHASES.md) | You send one prompt per phase |

## 2. Where we are today (baseline, honest)

| Area | State |
| --- | --- |
| Room | 24 × 16 × 7 m warehouse: brick, concrete, windows, roll-up door, ceiling grid, cyc wall |
| Lighting | 3 `RectAreaLight` softboxes and 1 shadow spotlight, live, plus a PMREM reflection map rebuilt from the real setup. **Since Phase 4 (2026-11-28):** the room itself is lit by a baked lightmap per mood (Noir or Daylight, chosen on an entry screen); the hemisphere light and 5 point lights are gone |
| Subject | **Since Phase 2 (2026-11-28):** a choice of three procedural presets (parametric bottle, watch, ring with a gem material) or the user's own imported `.glb`, all at one real-world scale on the acrylic or mirror turntable. The bottle has transmission glass in Camera view and a cheap stand-in in Studio view |
| Props | All procedural boxes and cylinders: C-stands, V-flats, cases, tether desk, lounge, paper rolls |
| Camera | Studio view (orbit, named views, auto tour) and Camera view (6 shots, DOF, viewfinder, PNG capture) |
| Verified | Types, lint, unit tests, zero console errors, screenshots. **Phase 0 (2026-11-28):** real-GPU frame time, draw calls and triangles on one machine (Apple M3 MacBook). **Phase 1 (2026-11-28):** before/after draw calls, triangles and GPU memory (allocation ledger), idle rate, reflection rebuilds, Auto log, save/load |
| **Not** verified | Any other machine (integrated-GPU Windows laptop, discrete-GPU desktop), load time, Low and High tiers' frame rates. *(Medium on a quiet machine was measured on 2026-11-29: PRD-002 "Performance and framing pass".)* |

Measured on the M3 MacBook at 2560 × 1600 (full numbers in PRD-002 "Baseline"):

- About 30 fps in the Wide and Set views and about 20 fps in Camera view. That is below the placeholder targets.
- 508 draw calls in the Wide view, 351 in the Set view, 239 in Camera view; 72–80k triangles.
- The limit is the GPU's per-pixel work. The main thread uses about 3 ms of each frame.

After Phase 1 (PRD-002 "Phase 1 results"), at the Medium tier: 182 / 143 / 100 draw calls and 140 / 140 / 252 MB GPU memory in the Wide, Set and Camera views, all inside the placeholder Medium budget; 0 frames rendered when idle; a 515 MB-per-switch memory leak fixed. Frame rates improved 2–3× under the same contention, but Medium's 60 fps target is not yet verified.

Cost centres before Phase 1, from ablation runs (not guesses):

- Glass transmission is the largest: a third to almost half of every frame, in Studio view as well as Camera view.
- Rebuilding the reflection map on every frame of a light drag is the largest part of a drag's cost.
- Depth of field is about a quarter of the Camera-view frame. The five point lights are roughly 10–18%.
- The mirror turntable, shadows and bloom are small on this machine, which is not what we expected.

## 3. How far can we go

| Tier | What it means | Feasible in a browser? |
| --- | --- | --- |
| **T1 Believable** | Today's look, but fast and stable. Merged props, baked room lighting, quality tiers | Yes. This is plumbing, not research |
| **T2 Convincing** | Authored glTF props and a baked room (lightmaps or probes) with 3–4 live lights on the set | Yes. Needs an asset pipeline and a bake step |
| **T3 Playable** | Client briefs, scoring from the rendered frame, gear unlocks, progression | Yes. Mostly game design, plus a small image-analysis module |
| **T4 Inhabited** | A photographer character who walks, moves lights, checks the laptop and shoots | Yes, if scope is held to a clip library, grid navigation and simple IK |
| **T5 Photoreal live** | Live path tracing, true caustics through glass, multi-bounce refraction at 60 fps | **No**, not on the web today. Fake it with baking and probes. Offer an optional "Render" button for slow, progressive stills (`three-gpu-pathtracer` is a candidate, not yet evaluated) |

Our recommendation: commit to T1 to T4 and treat T5 as a single opt-in feature.

## 4. Documents

| Doc | Question it answers |
| --- | --- |
| [PRD-001 Real studio](./PRD-001-real-studio.md) | What makes it look and feel like a real studio |
| [PRD-002 Performance](./PRD-002-performance.md) | Budgets, quality tiers, how we measure |
| [PRD-003 Game layer](./PRD-003-game-layer.md) | Briefs, scoring, progression, modes |
| [PRD-004 Photographer character](./PRD-004-photographer.md) | The cameraman: what they do and in what order |
| [PRD-005 Products](./PRD-005-products.md) | Presets and "upload your own product" |
| [PRD-006 Photographers' frames](./PRD-006-photographer-frames.md) | The framed historical photographs: which, from where, under what licence |
| [ADR-001 Renderer](./ADR-001-renderer.md) | WebGL now, WebGPU later? |
| [ADR-002 Lighting](./ADR-002-lighting.md) | Baked room, live set lights |
| [ADR-003 Assets](./ADR-003-assets.md) | glTF pipeline, compression, licensing |
| [ADR-004 Scene state](./ADR-004-scene-state.md) | One serialisable scene document |
| [ADR-005 Character](./ADR-005-character.md) | Skeletal animation, navigation, IK |
| [ADR-006 Product pipeline](./ADR-006-product-pipeline.md) | Ladder of fidelity, client-side first |
| [ADR-007 Ghana flag](./ADR-007-ghana-flag.md) | Identity element: what, where, how, and respect rules |
| [ADR-008 US flag](./ADR-008-us-flag.md) | The second national flag: where, how, and protocol |
| [ADR-009 Quality tiers](./ADR-009-quality-tiers.md) | Low / Medium / High / Cinema, Auto quality, on-demand rendering |
| [ADR-010 Play](./ADR-010-play.md) | Briefs, the frame analyser and its calibration, the Studio Journal |
| [ADR-011 Render](./ADR-011-render.md) | The optional path-traced still: what is traced, which tracer, when it stops, what the live view never pays |
| [ADR-012 Workstation](./ADR-012-workstation.md) | The tether desk, real equipment and its brands, cables that are checked |
| [ADR-013 Gallery](./ADR-013-gallery.md) | The framed photographs: which wall, borrowed light and no re-bake, cost, credit |
| [PHASES](./PHASES.md) | What "finished" means for each phase, and the prompt to send |
| [SPEC](./SPEC.md) | Technical specification: layout, code map, schemas, acceptance tests |
| [RULES](./RULES.md) | Standing project rules (also loaded via `CLAUDE.md`) |

## 5. Roadmap

Each phase ends with something you can open and judge. Reordered after your answers: **products come before the real room**, because a portfolio is judged on what is on the turntable.

| Phase | Goal | Exit criteria |
| --- | --- | --- |
| **0 Measure** | Stats overlay, a perf script, a baseline on real desktop hardware | Numbers recorded in PRD-002. Nothing else starts before this |
| **0b Flag** | Hang the Ghana flag (ADR-007) | Flag on the wall, tested, cost recorded |
| **1 Fast and foundations** | Merge static props, quality tiers, adaptive resolution; move state into the scene document (ADR-004) | Target frame rate on a mid laptop; a setup saves and reloads |
| **1b Baking spike** | Decide how to light a code-built room (ADR-002) | Numbers, recommendation, ADR-002 updated |
| **2 Products v1** | Product abstraction, material library, **Bottle, Watch and Jewellery as parametric presets**, GLB import with validation | Switch between the three presets; a test GLB imports cleanly; each holds the budget. **Built and accepted 2026-11-28** (PHASES "Phase 2"; numbers in PRD-002 "Phase 2 results") |
| **3 Your product** | PNG upload: cut-out, **Card and Revolve**, material picker, scale | A round product photo becomes a shootable object in under a minute. **Built and accepted 2026-11-28** (PHASES "Phase 3"; ADR-006 "Phase 3 notes") |
| **4 Real room** | Room lit in two moods (**Noir, Daylight**), picked once on entry; compression; **procedural props, no Blender** | User picks a mood at the door; same or better look at lower cost. **Built and accepted 2026-11-28** (PHASES "Phase 4"; ADR-002 "Phase 4 notes") |
| **5 Walk and share** | First-person walk with collision, shareable setup URL | Walk to the tether desk; open a shared setup. **Built and accepted 2026-11-29** (PHASES "Phase 5") |
| **6 Play** | Optional briefs, frame-based scoring, gentle progression (PRD-003) | A new player finishes one brief and understands the score. **Built and accepted 2026-11-29** (PHASES "Phase 6"; ADR-010). Gentle progression is local best scores only: no unlocks (RULES 8) |
| **7 Inhabit** | Photographer character, diegetic actions (PRD-004) | Character moves a light on command and takes a shot. **Built and accepted 2026-11-29** (PHASES "Phase 7"): moves a light on command; taking a shot is not built |
| **8 Stretch** | Relief mode (in-browser depth), progressive path-traced "Render" | Each is opt-in and honestly labelled. Server-side 3D generation is **not planned**. **8b Render: built and accepted 2026-11-29** (PHASES "Phase 8b"; ADR-011). **9 Studio realism: built at the owner's request, accepted 2026-11-30** (PHASES "Phase 9"; ADR-012). **8a Relief: built 2026-11-30, awaiting the owner's acceptance** (PHASES "Phase 8a"; ADR-006 "Phase 8a notes") |

Phases 5 and 6 can swap. Phases 0 and 1 cannot be skipped: every later phase adds cost.

## 6. Open questions

None blocking. Answered: baking spike (yes), flag colours (keep), flag size (keep), flag timing (after Phase 0). Details and next steps are in [PHASES.md](./PHASES.md).

## 7. Sources used while writing this

Search results were mostly secondary articles and forum threads. Treat numbers as starting points and verify against official docs before relying on them.

- [three.js manual: WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer)
- [WebGPU + Three.js migration guide (Utsubo)](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
- [WebGPU baseline 2026 (vr.org)](https://vr.org/articles/webgpu-baseline-2026-three-js-webxr-default)
- [three.js scene optimisation thread](https://discourse.threejs.org/t/three-scene-optimization-texture-size-calculation-in-gpu-compression-merge-meshes-what-the-limits/23972)
- [Needle: optimisation guide](https://engine.needle.tools/docs/how-to-guides/optimization/)
- [react-three-lightmap](https://github.com/pmndrs/react-three-lightmap)
- [Light probes from Blender to three.js (forum)](https://discourse.threejs.org/t/light-probes-from-blender-4-x-to-three-js-r177/83891)
- [Crossfading animations in three.js](https://salivity.github.io/three.js/article/how-to-crossfade-animations-in-three-js)
- [Best image-to-3D tools 2026 (3D AI Studio)](https://www.3daistudio.com/3d-generator-ai-comparison-alternatives-guide/best-image-to-3d-tools-2026)
- [Best AI 3D generators 2026 (Krea)](https://www.krea.ai/blog/best-ai-3d-model-generators-2026)
- [img3d: depth map to GLB in the browser](https://github.com/da-troll/img3d)
- [Depth Anything V2 on Transformers.js (model card)](https://huggingface.co/Xenova/depth-anything-base-hf)
- [BRIA RMBG-1.4 model card (licence terms)](https://huggingface.co/briaai/RMBG-1.4)
- [Flag of Ghana (Wikipedia)](https://en.wikipedia.org/wiki/Flag_of_Ghana)
- [Flags of the World: Ghana](https://crwflags.com/FOTW/FLAGS/gh.html)
- [How We Made It In Africa: Caveman Watches](https://www.howwemadeitinafrica.com/p/made-in-ghana-watch-brand-how-the-founder-of-caveman-watches-built-his)
