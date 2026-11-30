# Project rules — Big Studio

These are standing rules for anyone (human or AI) working on `three-lab` and the studio. They come from decisions in `README.md` and the ADRs, and from mistakes already made on this project. If a rule and a task conflict, say so and ask; do not quietly break the rule.

## 1. Product rules (non-negotiable)

1. **Desktop only.** No phone or tablet layouts, touch controls or mobile budgets.
2. **Everything stays on the user's device.** No backend, no accounts, no analytics that carry user content, and no network request containing a user's image, model or setup. Verify in the browser's network panel.
3. **Procedural first.** Presets (Bottle, Watch, Jewellery) and props are built in code. Imported GLBs are for users who bring them; we do not depend on any.
4. **The Ghana flag is permanent studio identity** (ADR-007). It is on the back wall in both moods and is not gated, removed or restyled.
5. **Respect the flag.** Correct colours and band order (red over gold over green), black star upright and centred, 2:3 proportion. Never mirror, tilt, recolour, stretch, overlay with text or logos, put it on the floor, use it as a rug or backdrop, or put it on products. Colours come from the one constants module (`GHANA_FLAG`); never hard-code them elsewhere.
5a. **Respect the US flag** (ADR-008). 1.9:1 proportion, 13 stripes red at top and bottom, 50 stars, union at the observer's left on the wall; same hoist and height as the Ghana flag. Same prohibitions as rule 5. Colours come from `US_FLAG`; never hard-code them elsewhere.
6. **The watch is an unofficial fan tribute.** **Amended 2026-11-30 at the owner's request:** the dial carries the maker's name and mark ("CAVEMAN", "ACCRA", a shield with a C) and the Ghana coat of arms, as the real watch does, drawn by hand from product photographs; the rest of the watch (case, strap, hands, numerals' layout) is a design of its own. The coat of arms is the national emblem: whole, upright, in proportion, with its motto, in one engraved colour, on the dial only, and never elsewhere (a test fails if the drawing is used anywhere else). Credit line: see `src/studio/products/credit.ts`, shown in the "Privacy and credits" note on the entry screen (the owner removed the on-screen banner and the panel card on 2026-11-30, because that note says it). The brand mention and mark live in one place so they can be removed in one edit: `src/studio/products/credit.ts` (a test fails if any other source file names the brand).
7. **Honest about what the product can do.** A PNG is one view. Always show which fidelity rung a product got (Card, Revolve, Relief, Import) and what its limits are.
8. **Sandbox first.** No failure states, no money that runs out, no timers that punish. Briefs are optional invitations; core play is never locked.
9. **Moods are picked once on entry** (Noir or Daylight). No live switching. The store enforces it: only the entry screen sets the mood (`chooseMood`); commands, undo, redo, reset and the harness cannot change it. Changing mood means "Change mood…", which saves the setup, reloads and returns to the entry screen.
10. **Respect brand and copyright.** No real logos or trademarks without permission. Fictional brands only (the bottle's "AURÉ" is made up). **Owner's exception, 2026-11-30 (Phase 9):** the equipment on the tether desk (a monitor, a laptop and keyboard, the tether cable and its extender, the apple boxes) is modelled on real products with their names and marks drawn, in this non-commercial learning project, so the studio feels real. The conditions: every such name and mark lives in the one file `src/studio/workstation/brands.ts` (a test fails if any other source file names them); the marks are hand-drawn from pictures, never copied files; and the entry screen has a "Privacy and credits" note saying they are unofficial and not affiliated. The watch (rule 6) stays a generic design with one named credit. Anything else real still needs the owner's say-so.

## 2. Engineering rules

### Next.js and React
11. **Read the Next.js docs in `node_modules/next/dist/docs/` before writing Next code.** This is a newer major version with breaking changes (see `AGENTS.md`).
12. Canvas code is client-only: a `*Client.tsx` wrapper using `dynamic(..., { ssr: false })`.
13. **React Compiler lint rules apply.** Do not mutate values returned from hooks or `useMemo`; write via refs or the `state` argument of `useFrame`. `useMemo` takes an inline function. No impure calls (`performance.now`, `Math.random`, `Date.now`) during render; read the time inside effects or animation callbacks.
14. React 19 refs: `useRef(null)` is `RefObject<T | null>`; cast where a library demands `RefObject<T>`.
15. Keys must be distinct. Two siblings sharing a key triggers the Next "Issues" badge.
16. Do not create a React root per label (drei `<Html>` per item caused unmount errors). Use in-canvas text.
17. Pointer handlers go on meshes, not groups. During pointer capture use `e.ray` plane intersection, not `e.point`.

### Rendering and performance
18. **Measure before optimising, and never on software GL.** Headless Chromium with SwiftShader gives about 0.5–1 fps and says nothing about real hardware. Use a real GPU for any performance claim.
19. **Budgets are law** (PRD-002): draw calls, triangles, texture memory and p99 frame time per tier. A change that breaks a budget is not done.
20. **Static things are merged or instanced.** No new per-prop meshes for repeated objects. Share materials from the material library.
21. **Effects belong to the mode that needs them.** Depth of field, mirror turntable, transmission and bloom run in Camera view only (or the tier that allows them).
22. **No allocation in per-frame code.** Preallocate vectors in refs; no `new` inside `useFrame`.
23. **The canvas renders on demand** (`frameloop="demand"`, since Phase 1). Anything that animates must call `invalidate()` for as long as it moves (camera glides, the tour, the turntable); never leave an unconditional heavy loop. Clamp `dt` in per-frame code: after an idle spell the first delta can be seconds long. **A change that resizes or rebuilds what is drawn into (the pixel ratio, the MSAA sample count) must also ask for frames afterwards:** the resize clears the canvas, and with nothing moving it stayed black (found in Phase 2). Check a change of this kind with the canvas idle, not through the harness, which keeps frames coming.
23a. **Never re-create a camera to switch modes** (no `key` swaps on cameras). three.js keeps one transmission buffer per camera object and never frees it; re-creating the camera on every Studio↔Camera switch leaked about 515 MB per round trip. Keep cameras mounted and switch `makeDefault`.
23b. **Static meshes go under `StaticBatch`**; anything that moves or changes after mount stays out (or is marked `userData={{ noBatch: true }}`).
24. Light moves must not trigger full-resolution reflection rebuilds during a drag (ADR-002).
25. Everything that moves carries no baked light; everything baked never moves (ADR-002).
25a. **Re-bake after changing anything static.** The room's light is a saved lightmap per mood. If the room's shape, a prop under `StaticBatch`, the cyc, a flag or a mood's mix in `mood.ts` changes, run `npm run bake` (with `next dev` running) and commit the new files in `public/studio/bake/` and `src/studio/bake/bakeMeta.ts`. Nothing detects a stale bake. *Proposed with ADR-002's Phase 4 notes.*
25b. **No live room lights.** The room is lit by its lightmap; things that are not baked get the mood's fill light. Do not add point, hemisphere or ambient lights for the room (ADR-002). A new baked surface needs a chart in `bake/atlas.ts` and `useBaked()` on its material. *Proposed with ADR-002's Phase 4 notes.*
25c. **Every prop that stands in the room has a collision proxy** (`walk/proxies.ts`), placed from the same numbers the prop is drawn from (`layout.ts`), so the first-person walker cannot walk through it. After adding or moving a prop, `window.__walk.coverage()` (development, while walking) must report 0 uncovered points. Things under 10 cm are stepped over and need none. *Proposed with ADR-005's "Item 7 as built".*
25d. **Every cable has two real ends and goes through nothing.** A cable is a route in `workstation/cables.ts` with both ends on a declared port, plug or socket; `workstation.test.ts` checks it (ends within 1.5 mm, nothing in the floor or in a solid) for the desk, every light in every preset, and the tether in every shot. A new cable, light or product that changes where one runs adds its route and keeps the test passing. A new fixed prop gets its solid in `workstation/layout.ts`. *Proposed with ADR-012.*
26. Keep the studio WebGPU-ready: no new raw GLSL in studio code; isolate light and post setup in small modules (ADR-001).

### State and data
27. **One scene document is the source of truth** (ADR-004, built in Phase 1). UI state is ephemeral; changes go through commands (`store.dispatch`), never by editing the document. New document fields need a reducer case, a range in `LIMITS`, a check in `validateDoc` and tests.
28. **Validate everything untrusted:** imported files, shared URLs, saved data. Enforce size limits; never load external URLs from imported files. Imports go through `inspectGlb` before any loader sees them, and stored files go through it again when read back (ADR-006 "Import as built"). Pictures go through `checkPicture` before they are decoded, and again when read back (ADR-006 "Phase 3 notes").
28a. **Products are in real centimetres.** Everything on the turntable is drawn at the one magnification `SET_SCALE` (ADR-006 "Phase 2 notes"); never scale a product by hand. A product's materials come from the material library (`materials.ts`), never from numbers written into the product. *Proposed with ADR-006's Phase 2 notes.*
28b. **Never guess a material from the pixels** (ADR-006 §5). A picture product's material is the user's choice; the starting value comes from the rung. *Proposed with ADR-006's Phase 3 notes.*
28c. **Share links carry the scene document and nothing else** (ADR-004 "Share links as built"): never a picture, a model or any bytes of them, and not quality. A product the user brought appears only as its reference, and only when it is on the turntable. Links are read only through `decodeShare` (size limits first, exact format, current version, `validateDoc`, no extra fields), and opening one never changes the session's mood. *Proposed with ADR-004's "Share links as built".*
28d. **Play never locks, times or punishes** (ADR-010). Briefs are JSON read by `parseBrief`, which refuses unknown fields; never add a field for a time limit, an unlock, a currency, the mood or the flag. A brief may change only the product, as one undo step. Progress records; it gates nothing. The sandbox is never scored. *Proposed with ADR-010.*
28e. **The analyser runs once per reviewed capture, never per frame**, on pixels and the scene document only (ADR-010). A new product tags its label meshes `userData.region = "label"` and its see-through parts `userData.seeThrough = true`. After changing tone mapping, the film grain, a product's materials or the analyser's thresholds, re-render the references (`node scripts/play-references.mjs`, with `next dev` running) and keep `analyse.test.ts`'s calibration and hold-out checks passing. Never tune a threshold on the hold-out set. *Proposed with ADR-010.*
28f. **The photographer only visualises a command** (ADR-005 "Phase 7 as built"). Each directed action decides its one command when it is asked for, applies it as one undo step, and Skip applies the same command at once: watching and skipping must end in the same document (tested). The photographer is never in the scene document, rests in a place that is a function of the document, is hidden in Camera view, and never walks with reduced motion. Planted feet must not move (tested on the solved skeleton). A new character or animation from outside the repository needs its source and licence recorded in `ASSETS.md` and the owner's go-ahead first. *Proposed with ADR-005's "Phase 7 as built".*
28g. **A Render is the set only, labelled, and never scored** (ADR-011). The traced set is built from the scene document by `render/plan.ts` and `render/tracedSet.ts`, which are given no live scene: never add a role for the room, a flag or the photographer, and never import their modules into `src/studio/render/` (a test fails if one is). Every picture it makes carries "Render (path traced, set only)" in the dialog, the file name and the Journal, and never goes to the analyser. The tracer loads only when Render is pressed: no static import of `render/session`, `render/tracedSet` or the path tracer from the studio's main path. A new material class needs a traced counterpart in `materials.ts`. A change to the tracer, its version or the sample rule is re-measured on a real GPU, never on software rendering. *Proposed with ADR-011.*
29. Determinism: the same scene document renders the same image. Use seeded randomness (`mulberry32`), never `Math.random`, in anything visible.

## 3. Quality and verification rules

30. Before calling work done: `npx tsc --noEmit`, `npm run lint` and `npm test` are clean.
31. **Look at it.** Verify visual work with screenshots (Playwright) in the views and shots that changed, and check the browser console for errors **by message type**, not text matching. Report honestly which views were not checked.
32. Do **not** run `npm run build` while the dev server is running; it overwrites `.next` and breaks the running server. Stop the server first.
33. Never fabricate numbers. If something is unmeasured, say so and label any target as a placeholder. When the GPU is shared with other work, frame times are only comparable within the same session (alternate before and after); counters and the memory ledger are exact regardless.
34. Report what was and was not verified, plainly, including failures.
35. Keep the flag verified in **both moods** after any lighting, tone-mapping or colour change (SPEC §11), **and after every re-bake**: the flags' light is in the lightmap.

## 4. Documentation rules

36. **Decisions are ADRs.** A new technical decision, or a change of one, gets an ADR (or an edit with the date and reason). Product decisions go in a PRD. Both are Proposed until the owner says otherwise.
37. When a decision changes, update every affected document in the same change: `README.md`, PRDs, ADRs, `SPEC.md`, and this file.
38. Cite sources for researched facts; mark weak or conflicting sources as such. Do not state a licence as safe without reading it.
39. Third-party assets and models are recorded in `ASSETS.md` with source, author, licence and date before use.
40. No private personal details in documents, commits or external requests.

## 5. Scope guards

- Out of scope: phones and tablets, server-side anything, accounts, multiplayer, real-money features, learned background removal (until a licence is confirmed), server-side image-to-3D.
- Later, not now: ~~Relief mode (Phase 8a)~~ *(built 2026-11-30 at the owner's approval, awaiting acceptance; it is opt-in and never suggested).* *(Updated 2026-11-29: scoring (PRD-003) was built in Phase 6 and the photographer (PRD-004) started in Phase 7, both at the owner's request; their later stages stay out of scope until asked for. The path-traced Render (Phase 8b) was approved by the owner on 2026-11-29 and is no longer on this line; it is built to its Definition of Done in `PHASES.md` (ADR-011).)*
