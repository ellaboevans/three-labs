# Phase 9 — studio realism (2026-11-29 and 2026-11-30, Apple M3, real GPU)

Machine load (1-minute average) was 2.6 to 4.4 during the counters runs, so frame times are placeholders. Counters and the cable checks are exact.

- `shots/`: screenshots from the development build. `station2`, `monitor`, `lapfront`, `lapback`, `lapside`, `chair`, `boxes`: the new equipment (Noir); `back`, `strip`, `monports`, `grommet`, `distro`, `stand`, `run`: the cables (Noir); `door`: the exit door (Noir); `d-*`: Daylight; `n-wide`, `d-wide`: the Wide view with the Ghana flag in both moods; `entry` and `privacy`: the entry screen and its Privacy and credits dialog.
- `live/`: `npm run perf` (Walk, Set, Shoot, Medium, vsync, idle) on the committed HEAD (`p9-head`, from a copy on port 3341) and on the working tree (`p9-now`, `p9-final`), both moods.
- `lap/`: the frame-timing lap runs. The placement and overlap results (37 of 37 steps, 0 overlapping frames) were read from `window.__walk` by `tools/walklap.mjs` and printed, not saved to a file.
- `tools/`: the drivers. `views.mjs` takes screenshots from given camera positions; `walkcov.mjs` runs `__walk.coverage()`; `walklap.mjs` runs the lap; `memview.mjs` reads the GPU texture ledger with the station in view; `entry.mjs` opens the entry screen's dialog and tests Escape.
- Texture memory with the station in view: 111.07 MB on HEAD, 123.39 MB now (+12.3 MB, 12 textures). Out of view, the textures are never uploaded.
- The reference pictures the owner supplied are not stored here (their licences are not ours).
