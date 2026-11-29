# Phase 8b step 4 — Render checks (2026-11-29, Apple M3, real GPU)

Machine load (1-minute average) was 2.4 to 9.4 during the runs, so **times are slower than a quiet machine and are not a benchmark**. Counters and pixel differences are exact.

- `check-noir.json`, `check-daylight.json`: the bottle in all six shots, plus the watch and the ring at the hero shot, WebGPU tracer, 819 × 1024, target 128 samples. Every run ended on the target with min = avg = max = 128. PNGs beside them.
- `repeat-a/`, `repeat-b/`: the same setup (bottle, hero, Noir) rendered twice in fresh browsers.
- `webgl/`: the WebGL tracer (forced with `window.__renderOptions = { order: ["webgl"] }`) on the three presets, hero, Noir.
- `live/`: `npm run perf` (Walk, Set, Shoot, Medium, vsync, idle) on the working tree (`p8b-now`) and on the committed HEAD 44d8325 run from a copy on port 3341 (`p8b-head`), both moods.
- `tools/`: the drivers. `check8b.mjs` presses Render and reads `window.__render`; `livepix.mjs` takes live screenshots; `pngdiff.mjs` / `pngcrop.mjs` compare two PNGs.
- `bottle-six-shots-...jpg`: contact sheet of the six bottle shots, Noir on top, Daylight below.
- `stop/`: Stop pressed after 6 s on the ring: ended "stop" with the least-sampled pixel at 11 of 128 (average 35), picture kept, ledger +0.00 MB.
- `cap/`: a target of 400 (set through `window.__renderOptions`, 256 px long side) was clamped to the 256 cap and ended there, least-sampled pixel 256.
- Production build (`npm run build`, dev server stopped, then restarted): the chunks that hold Render code and are not in `/studio`'s initial load are 4 files, 605 KB raw, 177 KB gzip (an upper bound: it includes any shared three.js code in them). The development hook `window.__render` is not in the production bundle (the only match for the text `__render` is three.js's own `__renderTarget`).
