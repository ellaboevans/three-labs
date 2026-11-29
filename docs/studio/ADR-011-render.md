# ADR-011 — Render: an optional path-traced still of the set

Status: **Accepted** by the owner on 2026-11-29 (built in Phase 8b). The tracer order, the sample targets and the stop rule in §2 and §3 are the owner's decisions of 2026-11-29. How they are built, and everything else here, is proposed.

## Context

ADR-002 §6 planned an optional path-traced still ("progressive path tracing for stills, using a library such as `three-gpu-pathtracer`. Not yet evaluated"). PHASES "Phase 8b" approved it as an opt-in, labelled extra that must never change the live view.

The 8b spike (evidence: `perf/phase8b-spike-2026-11-29-apple-m3/`) ran both of the library's tracers on the owner's Apple M3 with real GPU rendering, and the owner approved the result. What the spike found shapes this decision:

- **Both tracers run.** The library's author has deprecated the WebGL tracer and marks the WebGPU tracer "not yet stable".
- **Neither reads a lightmap or a bump map.** The baked room cannot be traced as it is.
- **The WebGPU tracer samples unevenly.** Left to itself, its least-sampled pixels had about half the average (18 to 36 samples where the average was 65).
- **The WebGL tracer draws a clear-coated surface black whenever its shader is freshly compiled** on Chrome with the M3, and correctly once the browser has that program cached. The cause is below the library and was not established.
- **A cut diamond traces black with 10 bounces.** It needs about 30.

The rules that bear on it: nothing leaves the device (RULES 2); budgets (19); effects belong to the mode that needs them (21); the canvas draws on demand (23); no new raw GLSL in studio code (26, ADR-001); materials come from the material library (28a); the analyser is calibrated on the live picture (28e); determinism (29); the flags (5, 5a, 35).

## Decision

### 1. What is traced: the set only

A Render draws the product on its turntable, the cyc backdrop, the props and the black cards when they are out, lit by the softboxes as real area lights and by the mood's fill. It never draws the room, either flag or the photographer.

- **Built from the scene document.** `render/plan.ts` turns the document into plain data: the camera, one area light per softbox that is on, and a list of things by role (`product`, `turntable`, `backdrop`, `prop`, `card`). There is no role for a flag, the room or the photographer.
- **The builder is given no live scene.** `render/tracedSet.ts` takes the plan and the tracer's own camera and light classes, and builds each role with its own code. It has nothing to copy a wall or a flag from. A test reads the Render's source files and fails if any of them imports the flag, room, crew, bake or walk modules, or looks anything up in a scene that is on screen.
- **Products are rebuilt, not copied.** The bottle, watch and ring use the same geometry builders and placements as the live products (now exported from `Bottle.tsx`, `Watch.tsx` and `Ring.tsx`). A model or picture the user brought is read from this device's store by the key the document holds, as the live view reads it; a model's geometry is copied first, so the tracer never touches what the live view draws.
- **The softboxes are their emitting panels only.** A rectangle, or a disc for an octabox, of the softbox's size, facing the subject. The softbox's body and stand are not traced. The live view's shadow-casting spotlight is a stand-in for the key's shadow and is not traced either: a traced area light casts its own.
- **What is behind the cyc is the mood's background colour.** There is no room for a ray to hit.
- **The black cards are in the picture if the lens sees them.** The live Camera view hides them and keeps only their reflections; a Render shows what is on the set.
- **The turntable is traced at rest.** Its spin is a preview aid and its angle is not in the document.

### 2. Which tracer (the owner's decision)

**WebGPU first, with the WebGL tracer as the fallback where WebGPU is missing.** Both are real path traces of the same traced set, and the label says which one made the picture.

- **Order.** `render/rules.ts` `chooseTracer` decides from two facts read once, when Camera view is first opened: the name of the GPU the live canvas already draws with, and whether the browser has a real WebGPU adapter. WebGPU is tried first; if it is missing, or will not start, the WebGL tracer is tried; the dialog says when a tracer was passed over, and why.
- **Refusal.** Render is refused only on software rendering, or when neither tracer can start. The button is switched off and the reason is on screen in one sentence. There is no other fallback: nothing else is ever shown as a Render.
- **Versions.** `three-gpu-pathtracer` 0.0.28 and `three-mesh-bvh` 0.9.17, pinned exactly (`ASSETS.md`). The WebGPU tracer runs in three.js's `WebGPURenderer`, in a canvas of its own. **The studio itself stays on `WebGLRenderer`** (ADR-001 is unchanged); the Render is the first WebGPU code in the project and is isolated in its own chunk.

### 3. Samples and stopping (the owner's decision)

**128 samples per pixel is the standard still, with a hard cap of 256 so it always ends. It stops when the least-sampled pixel reaches the target, not when the average does.**

- **WebGPU.** The tracer is told to stop sampling a pixel once it has the target (`maxSamples`). The pixels that were ahead stop, the work goes to the ones behind, and the Render ends when the least-sampled pixel arrives. Every pixel then has exactly the target, so no part of the picture is noisier than another.
- **WebGL.** It samples every pixel equally, a tile at a time. Its count is checked after every tile, so it stops exactly on the target.
- **The cap.** A target is never above 256 (`clampTarget`). Independently, a Render ends if its average ever reaches 256 before its least-sampled pixel reaches the target, and says so. With the per-pixel stop this cannot happen on either tracer today; it is kept as the guarantee.
- **A stall guard.** A Render whose least-sampled pixel has not advanced for 45 seconds ends with what it has, and says so.
- **Progress and Stop.** The dialog shows the least-sampled pixel's count against the target, the average, and the time taken, a few times a second. Stop is available throughout and keeps the picture so far, labelled "stopped at N of 128 samples per pixel".
- **Size.** The picture's longer side is 1,024 pixels (819 × 1,024 at 4:5), whatever the window's size, so the same setup gives the same picture size.
- **Bounces.** 10, or 30 when a cut stone is on the turntable (`TRACED_BOUNCES`).

### 4. What the live view never pays

With Render never pressed, the studio is as it was in Phase 7.

- **Nothing of the tracer is loaded.** The dialog, the plan, the traced set, both tracers and three.js's WebGPU build are one lazy import, fetched when Render is pressed.
- **Nothing is drawn or created for it.** The availability check (§2) asks the browser two questions once and creates no context.
- **The main bundle gains only:** the button, the availability check, the label and sample rules (`render/rules.ts`), and the traced counterparts in the material library, which are plain numbers.
- **While a Render is made,** the tracer draws into its own canvas with its own renderer. The live canvas is not touched; the turntable is held at rest so the live canvas is idle and the GPU is the tracer's.
- **When a Render ends, for any reason,** the tracer, its renderer and everything it put on the GPU are freed at once. The finished picture has already been copied into an ordinary canvas, which is what is shown, downloaded or kept. Closing the dialog leaves nothing behind.
- **Memory while rendering is over the tier's budget, as Cinema's is.** It is on demand and released when the Render ends (PRD-002 "Phase 8b results").

### 5. Materials: a traced counterpart for every class

Every class in the material library has a traced counterpart in `materials.ts` (`tracedMetal`, `tracedGlass`, `tracedPlastic`, `tracedMatte`, `tracedPaper`, `tracedFabric`, `tracedGem`, `tracedPicture`), and the set's own surfaces are in `TRACED_SET`. A product writes no numbers for the Render (RULES 28a). A test fails if a class or an entry has none.

Where the live look is a trick, the traced surface is the physical thing, and the two pictures differ on purpose:

| Surface | Live view | Render |
| --- | --- | --- |
| Bottle glass | A refraction pass in Camera view; an additive stand-in elsewhere | A thin wall: reflects, and passes light straight through, tinted a little |
| Watch crystal | An additive reflective pane | A thin wall with a weak reflection (it is coated) |
| Gem | Inner mirrors with invented normals under a reflective shell; index capped at 2.33 | A solid stone that refracts at its true index (2.42 for diamond), tinted with depth |
| Liquid, acrylic turntable, picture plastics | Clear-coated | **No clear coat** (the WebGL tracer's defect, above). Plain glossy surfaces, on both tracers, so both make the same picture |
| Leather, paper, the cyc | A grain from a bump map | Smooth: the tracers read no bump maps |
| An imported model | Its own materials | Its own colour, picture and finish; no clear coat or bump |

### 6. Labelled, and never scored

- **One label:** "Render (path traced, set only)". It is in the dialog with the tracer's name and the sample count, in the downloaded file's name (`render-path-traced-set-only-bottle-4x5-128spp-webgpu.png`), and on the Journal entry and its exported file.
- **Never scored.** The Render dialog has no review. In a brief, "Capture for review" still captures the live picture; a Render made during a brief records no attempt. A Journal record that claims to be both a Render and scored is refused when read back (RULES 28). The analyser's thresholds are calibrated on the live picture (RULES 28e) and say nothing about a Render.
- **The Journal keeps a Render** with its tracer, its sample count and whether it was stopped, validated on read like every stored record.

### 7. The same setup, the same picture?

A Render is a second, labelled picture of the same setup. It is not expected to match the live picture (§5, and real soft shadows and depth of field). RULES 29 is about the live view, which is unchanged.

Between two Renders of the same setup: the WebGPU tracer restarts its random sequence each time and, with every pixel stopped at the same count, gives the same picture. The WebGL tracer does not: its two pictures differ at the level of their noise. The measured amounts are below.

### 8. The development hook

The spike's hook and its code are deleted. What remains for browser checks is inside the Render's own chunk and exists only in a development build: `window.__render` (read the progress, the result, the plan and the picture) and `window.__renderOptions` (ask for fewer samples, a smaller picture or one tracer). A production build has neither (checked in the built files).

## Measured

MEASURED_PLACEHOLDER

## Consequences and limits

- **Two pictures of one setup.** The Render differs from the live picture on purpose (§5): real refraction, real soft shadows, real depth of field, no leather or paper grain, and the black cards visible if the lens sees them. The label is what tells them apart.
- **The room does not light the Render.** The mood reaches it only as its fill light and its background colour. A Daylight Render is brighter than a Noir one by the fill alone; it has no window light, no wall bounce and no reflections of the room in the product. Tracing the room would need the room's real lights rather than its lightmap, and would bring both flags into a picture whose colours have never been checked (RULES 5, 35).
- **The WebGL tracer's pictures are not repeatable** beyond their noise (§7), and the library's author has deprecated it. It is kept as the owner's fallback for browsers without WebGPU.
- **The WebGPU tracer is marked "not yet stable"** by its author. The version is pinned; an upgrade is re-measured on a real GPU before it is taken (RULES 28g).
- **No clear coat, no bump maps, in any Render.** Liquid, acrylic and lacquered picture surfaces are plain glossy; leather, paper and the cyc are smooth.
- **Memory while rendering is above the tier's budget,** as Cinema's is, and is released when the Render ends.
- **The watch strap is wound inside out in the live watch** (found while building this: every triangle faces inward, and the live view draws the tube's inner wall, 2.4 mm behind where it should be). The Render turns its own copy round (`render/winding.ts`), because the WebGPU tracer shades both sides and drew the strap black. **The live watch is unchanged**: correcting it would change the live picture and needs the analyser's references re-rendered (RULES 28e). It is listed in "Open questions".
- **One Render at a time,** and the turntable is held at rest while it is made.

## Alternatives considered

- **WebGL tracer only.** It samples evenly and its counts are exact, but it is deprecated, slower on this machine, not repeatable, and has the clear-coat defect. Kept as the fallback only (the owner's decision).
- **WebGPU tracer only.** Simpler, but the Render would be refused in every browser without WebGPU, where a real path trace is possible.
- **Stop on the average sample count.** What the spike did. It leaves the slowest pixels at about half the average on WebGPU, so parts of the picture are visibly noisier. Rejected by the owner.
- **Trace the live scene (hand the tracer the scene on screen).** Less code, but the room and both flags would be in it unless filtered out by name, and one missed name would put a flag in a picture with untested colours. Building from the document makes "set only" a property of the code instead of a filter.
- **Trace the room too.** See "Consequences": needs real room lights, and flag colours checked under a second renderer.
- **A denoiser.** The library ships one (a BSD 2-Clause shader). Not used: it would change what "128 samples" means, and its notice would have to ship. The Render is honest about its noise instead.
- **Keep the tracer alive between Renders** to save the start-up time. Rejected: the DoD asks for memory to return when Render is left, and a second Render of a changed setup rebuilds most of it anyway.

## Open questions (for the owner)

1. **Correct the live watch strap's winding?** A one-line change in `shapes.ts`. It would change the live watch's picture slightly (the strap's lit face moves 2.4 mm outward), so it needs the analyser's references re-rendered and the calibration checks re-run. Not done in this phase.
2. **Is the WebGL fallback worth keeping** once WebGPU is everywhere the studio is used? It carries the deprecation, the non-repeatability and the clear-coat restriction that shapes §5 for both tracers.
3. **A larger still.** The picture is 1,024 pixels on its longer side. Time and memory grow with the pixel count; a 2,048 still was not measured.
4. **Should a Render of a Daylight setup say that the window is not in it?** Today the label says "set only" in both moods.
