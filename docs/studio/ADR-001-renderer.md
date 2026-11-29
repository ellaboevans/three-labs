# ADR-001 — Renderer: stay on WebGL, prepare for WebGPU

Status: **Proposed**

## Context

We use `WebGLRenderer` through react-three-fiber with `postprocessing` and `RectAreaLight`. three.js also ships a `WebGPURenderer` that uses WebGPU by default and falls back to a WebGL 2 backend, with materials written in TSL (a node-based shading language that compiles to WGSL or GLSL).

From our research (mostly secondary sources, to be checked against the official manual and release notes):

- Browser coverage is broad in 2026 but uneven: Safari needs the 26-series OS releases; Firefox is partial (Apple Silicon yes; Linux, Intel Mac and Android unclear in stable).
- Sources disagree on maturity: some say production-ready with a WebGL 2 fallback, others call the renderer and TSL experimental and advise pinning the three.js version.
- Compute shaders do not work on the WebGL fallback.

Our code also depends on things that may not carry over cleanly: custom GLSL `ShaderMaterial`s (the shader lab and data-viz, not the studio), `postprocessing` (pmndrs) effects, `RectAreaLightUniformsLib`, and `PMREMGenerator.fromScene`.

## Decision

1. **The studio stays on `WebGLRenderer` for now.** The visual work that matters (props, baking, lighting, character) is renderer-independent.
2. **Keep the studio WebGPU-ready:** no new raw GLSL in the studio; prefer built-in materials; isolate post-processing and light setup behind small modules so they can be swapped.
3. **Run a time-boxed spike (Phase 1)** to try `WebGPURenderer` on the studio scene: does it load, what are the frame times, which effects break. The spike decides whether to migrate. *Not done in Phase 1 (2026-11-28): the Phase 1 scope in PHASES.md does not include it. Still open; it needs a phase of its own.*
4. **Migrate only if** the spike shows a clear gain on real devices and every feature we use has a working equivalent on both backends.

*Note (Phase 8b, 2026-11-29; Proposed with ADR-011).* The optional path-traced Render uses three.js's `WebGPURenderer` where the browser has WebGPU, in a canvas of its own, loaded only when Render is pressed. **This does not change the decision above:** the studio's live view is still drawn by `WebGLRenderer`, and nothing in it depends on WebGPU. It is the project's first working WebGPU code, and it answers one of the open questions in part: three.js's rectangular area lights work under the WebGPU path tracer. It says nothing about the live view's effects under `WebGPURenderer`; that spike is still not done. The path tracer's WebGL fallback is GLSL inside the library, not studio code (RULES 26).

## Consequences

- No big-bang rewrite; risk stays low.
- Some potential speed gains wait until the spike result.
- Pin three.js, drei, fiber and postprocessing versions together and upgrade deliberately.
- Studio-only code must avoid WebGPU-only features if we ever want the fallback.

## Alternatives considered

| Option | Why not (now) |
| --- | --- |
| Migrate to WebGPU immediately | Unclear support for our post stack and area lights; nothing yet proves it is the bottleneck |
| Move to another engine (Babylon, PlayCanvas) | Large rewrite; loses the r3f component model; no evidence it solves our problem |
| Native or a streamed server render | Defeats "runs in the browser" |

## Open questions

- Does `RectAreaLight` have a working equivalent on the WebGPU path?
- Which of our post effects exist for the new renderer?
- Is the r3f WebGPU story stable enough at the pinned version?
