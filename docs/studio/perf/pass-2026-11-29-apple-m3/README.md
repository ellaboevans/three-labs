# Performance and framing pass: evidence (2026-11-29, Apple M3, ANGLE Metal, Chrome)

Results and what they mean are in PRD-002 "Performance and framing pass". Every frame-time file records the 1-minute system load when each run ended (`loadAvg1m`). Runs were started only with the load under 4.5 and no other measurement browser rendering; a run during which either changed is marked below.

**`harness/`**: `npm run perf`, Medium, vsync on. p50 / p95 / p99 frame time, draw calls, triangles, memory.
- `09-18…09-19 before-vsync-*`: the previous commit (`550e52c`), Camera view (Shoot), bottle, watch, ring.
- `vsync-OLD-*` and `vsync-NEW-*`: Camera view, old depth of field (`--with dofFull`) and new, alternated. **Spoilt by a load spike from a system service, not by the studio:** `10-21-46 vsync-NEW-bottle-r1` (load 23) and `10-28-58 vsync-OLD-watch-r2` (load 23). `vsync-NEW-bottle-r4` (load 11) was discarded and is not here.
- `final-*`: the finished code, all four scenes (Walk, Set, Shoot, Lap), each product, both moods. The watch five times in Noir. `final-watch-r4` was slow in every scene at a low load average: something else was using the GPU. A first `final-ring-noir` (load 31) was discarded; `final-ring-noir-r2` is its repeat.
- Memory in the `final-*` files is lower than in the Shoot-only files for the same code (for example 235.2 against 254.3 MB for the bottle) because the new Wide view does not look at the US flag, so its texture (about 17 MB with mipmaps) is not on the GPU until it is seen. It is not a saving.

**Cap off (true cost per frame)**
- `cost-breakdown-bottle.json`: each cost removed between two baselines. Its first round is clean; later rounds are not (the cap-off pass slows the machine after about 20 s).
- `ab-watch-noir.json`, `ab-bottle-noir.json`, `ab-ring-noir.json`: new against old depth of field in four short browser sessions each, 3 s per run, rests between sessions. The ring's first two sessions ran during a load spike (9 to 27).
- `bottle-adaptive-noir.json`: the bottle at Medium with the resolution free to adapt, as the app runs a pinned tier, against pinned at the top resolution.

**Pictures and checks**
- `wide.json`, `shots/wide-*.jpg`: the Wide view on a fresh load in both moods at four window sizes, and the flag at 3×. `shots/wide-before-noir.jpg` is the old view. `wide-presets.json`, `shots/wide-six-presets-both-moods.jpg`: all six lighting presets.
- `flags-noir.json`, `flags-daylight.json`: both flags straight on under all six presets, colours measured (same method and same values as Phase 4).
- `dof-old-vs-new.json`, `shots/dof-*.jpg`, `shots/depth-of-field-*.jpg`: old against new depth of field in the app at Medium, Low and High; 2× crops of the built variant and the two rejected ones.
- `tier-switch-idle.json` (and `…-previous-commit.json`): Low, Medium, High and back with the canvas idle: picture present, 0 frames drawn while idle, memory after each step.
- `lap-*.json`, `user-walk.json`, `share.json`, `shots/share-notice-wide-view.jpg`: the walk and share links still work.
