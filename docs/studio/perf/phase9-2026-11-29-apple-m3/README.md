# Phase 9 — studio realism (2026-11-29 and 2026-11-30, Apple M3, real GPU)

Machine load (1-minute average) was 2.6 to 4.4 during the counters runs, so frame times are placeholders. Counters and the cable checks are exact.

- `shots/`: screenshots from the development build. `station2`, `monitor`, `lapfront`, `lapback`, `lapside`, `chair`, `boxes`: the new equipment (Noir); `back`, `strip`, `monports`, `grommet`, `distro`, `stand`, `run`: the cables (Noir); `door`: the exit door (Noir); `d-*`: Daylight; `n-wide`, `d-wide`: the Wide view with the Ghana flag in both moods; `entry` and `privacy`: the entry screen and its Privacy and credits dialog.
- `live/`: `npm run perf` (Walk, Set, Shoot, Medium, vsync, idle) on the committed HEAD (`p9-head`, from a copy on port 3341) and on the working tree (`p9-now`, `p9-final`), both moods.
- `lap/`: the frame-timing lap runs. The placement and overlap results (37 of 37 steps, 0 overlapping frames) were read from `window.__walk` by `tools/walklap.mjs` and printed, not saved to a file.
- `tools/`: the drivers. `views.mjs` takes screenshots from given camera positions; `walkcov.mjs` runs `__walk.coverage()`; `walklap.mjs` runs the lap; `memview.mjs` reads the GPU texture ledger with the station in view; `entry.mjs` opens the entry screen's dialog and tests Escape.
- Texture memory with the station in view: 111.07 MB on HEAD, 123.39 MB now (+12.3 MB, 12 textures). Out of view, the textures are never uploaded.
- The reference pictures the owner supplied are not stored here (their licences are not ours).

## Follow-up, 2026-11-30: the watch's face and the screens
- `shots/watch-front.png`, `shots/watch-macro.png`: the watch's new printed dial in Camera view (Noir). `render-watch/`: the same watch path-traced (WebGPU, 128 samples), which carries the dial's picture.
- `shots/screen-monitor-daylight.png`, `shots/screen-laptop-daylight.png`: the two screens straight on.
- Texture memory with the station in view: 135.9 MB (111.1 MB before Phase 9). The reference pictures of the watch and Caveman's product photographs are not stored here.

## Second follow-up, 2026-11-30: the coat of arms, the dial's typography, the camera and the preview
- `shots/watch-macro-final.png`: the dial with the real coat of arms, the squared numerals and the finer name and place.
- `shots/preview-monitor-watch.png`, `preview-monitor-ring.png`, `preview-laptop-bottle.png`: the screens showing the camera's own picture of whichever product is on the turntable.
- `shots/camera-side.png`, `camera-wide.png`: the Canon body and lens on the tripod with the tether plugged into its side, and the desk behind.
- `live/*p9-camera*`: counters after the camera and the preview (Medium Walk 171 calls, 84,755 triangles).

## Third follow-up, 2026-11-30: the strap and the camera's back
- `shots/strap-leather-close.png`, `watch-hero-new-strap.png`: the padded strap with its grain, burnished edges and stitching.
- `shots/camera-back-screen.png`: the camera's rear screen showing the same picture as the monitor and the laptop.
- `live/*p9-strap-lcd*`: counters after these changes (Medium Walk 173 calls, 84,747 triangles).

## Fourth follow-up, 2026-11-30: real time, the strap, the camera passing, the dialog
- `shots/monitor-spin0.png`, `monitor-spin2.png`: the monitor while the watch spins (the picture has turned). `camera-screen-live.png`: three frames of the camera's rear screen, zoomed, as the watch spins. `preview-vs-viewfinder.jpg`: the real viewfinder (top) and the screens' picture (bottom) at four settings.
- `shots/strap-held-between-lugs.png`, `strap-held-side.png`: the strap pinned between the lugs; `render-watch2/`: the same watch path-traced.
- `shots/camera-close-complete.png`, `camera-passed-through.png`: the camera whole at 0.8 m, and stepped aside when the studio camera is 0.3 m behind it.
- `shots/dialog-1280x800.png`, `dialog-700x360.png`: the privacy dialog, in shape at two sizes.
- `tools/spin.mjs`, `framing2.mjs`, `dialogtest.mjs`, `spin4.mjs`: the drivers (spin and frame rate; viewfinder against preview; the dialog at five sizes; the rear screen with the photographer hidden).
- `live/*p9-realtime*`: counters (Medium Walk 175 calls, 84,751 triangles; Set 158, 76,131; Shoot 104, 93,914).
