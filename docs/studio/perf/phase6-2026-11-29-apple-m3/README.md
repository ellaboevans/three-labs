# Phase 6 evidence (2026-11-29, Apple M3, ANGLE Metal, Chrome)

All runs went through the dev server with real GPU rendering (no software GL), each in a fresh browser profile.

- **`repeat-noir.json`, `repeat-daylight.json`:** five captures for review of the same setup per brief, in both moods.
  - Scores per brief, with spread: Noir 84×5, 89×5, 91×5, 66×5 (spread 0). Daylight 88/88/88/89/89, 87/87/88/87/87, 93×5, 89×5 (spread 0–1).
  - Click-to-review time per capture.
  - Then `tips`: each brief's tip followed three times, doing what the tip says through the panel's own commands.
- **`glass-edge-tips.txt`:** the Glass edge brief re-checked metric by metric. With any two of the setup's three lights something is lost, so the brief scores higher when its two-light rule is broken (ADR-010 "Consequences").
- **`tutorial.json`, `shots/tutorial-*.jpg`:** the First light tutorial with real mouse events.
  - 6 actions, about 5.4 s scripted, every step recognised, `tutorialDone` saved.
  - The drag used `window.__screenOf` to find the softbox on screen.
  - A person's time was **not** measured.
- **`journal.json`, `shots/journal-run-*.jpg`:** the Journal with real clicks.
  - Sandbox "Save to Journal", with no score shown anywhere. A reviewed shot saved.
  - The Journal opened from the brief card. "Export PNG" downloaded `journal-catalogue-….png`: 464,103 bytes, valid PNG signature, 499 × 624.
  - Delete with its confirmation. A reload keeps the rest.
  - Two damaged records written straight into IndexedDB are left out ("2 stored shots were damaged and left out.").
  - 114 requests, all GET to localhost, none with a body. 0 console errors.
  - The file's own "use setup" lines are inconclusive (both shots were the bottle); see the next item.
- **`journal-use-setup.json`, `shots/journal-run2-use-setup.jpg`:** a Watch shot kept, Bottle picked, "Use setup" brings back the watch, and one Undo returns the bottle. Mood unchanged. 55 requests, all GET to localhost, none with a body. 0 errors.
- **`flagbrief.json`, `shots/flagbrief-*.jpg`:** Wide view with a brief active (Glass edge) and with the tutorial active (First light), in Noir and Daylight.
  - The Ghana flag is whole, upright, in place and with nothing over it. No fixed-position element overlaps the flag's area. 0 console errors.
  - The US flag is not in the Wide view (unchanged since the performance pass) and was not rechecked here; nothing in Phase 6 touches either flag, the lighting or tone mapping.
- **`review-capture-memory.json`:** GPU memory ledger (`scripts/perf-glmem.js`) in Camera view at Medium: sandbox, brief active, and after each of three reviewed captures.
  - 190.8 MB, 44 textures and 18 renderbuffers every time, so the ID pass frees what it makes.
  - 0 frames drawn while idle. Click to review 321–347 ms.
  - The draws-per-frame column is empty: the probe's forced frame did not register. Draw counts are in `ab/` instead.
- **`tier-switch-idle.json`:** idle canvas, Camera view, Low → Medium → High → Medium → Studio → Camera → Watch → Bottle.
  - The picture is there after every step, and 0 frames are drawn in 2 s idle after each.
  - Memory at each step is no higher than the performance pass's recording (`../pass-2026-11-29-apple-m3/tier-switch-idle.json`). Window size may differ between the runs, so this is "no increase", not an improvement claim.
- **`lap-noir.json`:** the scripted lap: 14 of 14 props placed exactly, 0 of 4,094 frames overlapping. The share-link test also passed again: malformed links refused, 0 of 522 requests carrying a share code or a body. Its output was not copied.
- **`ab/`:** `npm run perf` (Walk, Set, Shoot at Medium, vsync, 8 s each), alternating the previous commit (`ab-head-*`, served from a copy on port 3331) with Phase 6 (`ab-p6-*`), two pairs per mood.
  - **Counters are identical** on both sides in every scene and mood:
    - Walk: 155 draw calls, 53,945 triangles, 136.08 MB.
    - Set: 152, 52,135, 137.08 MB.
    - Shoot: 102, 59,442, 235.22 MB.
  - **Frame times say nothing either way.** Load averages ran from 3.5 to 70 (other work on the machine), and the pairs flip direction. In the one quiet pair (Noir, load 3.5–4.6), Walk and Set p99 were 17.6 ms before and 18.4–18.5 ms after, both at 60 fps. Shoot was disturbed in every pair.
  - Phase 6 adds nothing per frame, so no change is expected. That is the code's argument, not a measurement.

Not checked here: Cinema and High in Camera view with a brief; imported and picture products in a brief (the ID pass treats them as a product without a label); the Set, Tether and Plan views with a brief active; keyboard-only play (the controls are buttons, but no keyboard run was recorded); a real person doing the tutorial.
