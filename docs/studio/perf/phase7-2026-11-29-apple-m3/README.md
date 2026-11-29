# Phase 7 evidence (2026-11-29, Apple M3, ANGLE Metal, Chrome)

All browser runs used my dev server on port 3340, with real GPU rendering (no software GL) and a fresh browser profile each time. Port 3330 was in use by another checkout's server, so I didn't use it.

- **`ui-noir.json`, `shots/ui-panel-*.jpg`:** the Photographer section driven with real mouse clicks.
  1. "← Camera left" on the key light: the status reads "Walking to the key light…" with Skip. The key light ends at (−2.939, 1.697) as one undo step.
     - Posing cost per frame: p50 0.2 ms, p95 0.5 ms, p99 1.0 ms, max 6.8 ms. Planted-foot slip on the drawn bones: 0.000 mm.
  2. The same request, skipped at once: **the document equals the watched one**, and the photographer is back at rest.
  3. Undo mid-job: the key light ends where it began.
  4. The "Reduce motion" checkbox:
     - The change is in the document at once, and the photographer appears 6.5 m away beside the light.
     - They are back at rest after 1.1 s, with 0 steps taken. The preference is saved as `{"v":1,"reduceMotion":true}`.
  - 217 requests, all GETs to localhost, none with a body. 0 console errors.
- **`video/walk-daylight.mp4`, `video/feet-daylight.mp4`, `video/*-sheet.jpg`, `video/feet-steps.jpg`:** CDP screencasts of whole jobs from two fixed cameras: a wide one, and one at foot height near the key light. The screencast captured only 12–15 fps; the page drew at 60. I looked at the contact sheets and at consecutive frames: the planted shoe stays put while the other leg moves. On the drawn bones during these recordings, slip was 0.000 mm.
- **`shots/close-*.jpg`:** close looks in Daylight, at rest and while approaching, carrying and stepping back. `close-01` and `close-02` were taken **before** the hair cap was made smaller (it showed lines on the forehead); `close-03-*` likewise.
- **`shots/where-plan.jpg`:** the Plan view: the photographer behind the camera's tripod at rest.
- **`shots/wide-*.jpg`:** the Wide view on a fresh load, both moods.
  - The Ghana flag is whole and uncovered; the 3× crops are unchanged from Phase 6. 0 console errors at all four window sizes in each mood.
  - At 1920×1080 the photographer stands at the right edge, partly cut off; at 1280×800 they are out of frame.
- **`ab/`:** `npm run perf` (Walk, Set, Shoot at Medium, vsync, 6 s each, idle check), the previous commit (`ab-head-*`, from a copy on port 3341) against Phase 7 (`ab-p7-*`), both moods.
  - **Counters (exact):**
    - Walk: 155 → 157 draw calls, 53,945 → 56,173 triangles.
    - Set: 152 → 153 draw calls, 52,135 → 54,361 triangles.
    - Shoot: unchanged at 102 and 59,442 (hidden in Camera view).
    - GPU memory: +0.02 MB.
    - Idle: 0 frames per second on both sides.
  - **Frame times: meaningless here.** Load averages ran from 33 to 132 during these runs (other work on the machine). No frame-time claim is made.
- **`tier-switch-idle.json`:** idle canvas, tier switches in Camera view, then Studio view and products.
  - The picture is there every time.
  - The photographer asked for **0 frames in every window**. 0 frames idle after Studio view, Camera view, Watch and Bottle.
  - After switching to Medium or High the canvas drew 5–14 frames in the 2 s window (two runs differed: first 5–6, then 8–14), where Phase 6 recorded 0 at lower load. They are not the photographer's. I didn't run the previous commit under the same load, so I can't tell whether it predates this phase.
- **`lap-noir.json`:** the scripted first-person lap: 14 of 14 placed exactly, 0 overlapping frames. The share-link test also passed again: malformed links refused, 0 of 522 requests carrying a share code or a body. Its output was not copied.

**Not checked:**
- Low, High and Cinema with a job running.
- Imported and picture products.
- A job in Camera view (the photographer is hidden; the light moves).
- Keyboard-only use of the new section (they are ordinary buttons and a checkbox).
- A person watching the video for foot sliding (I looked at it myself).


**Hair fix, checked afterwards:** `shots/close-04-rest-front-noir-after-hair-fix.jpg` (Noir, at rest, after the production build check, on the restarted dev server). The cap no longer crosses the forehead. Stylised; seen from below, it reads as hair over a forehead. 0 console errors.
