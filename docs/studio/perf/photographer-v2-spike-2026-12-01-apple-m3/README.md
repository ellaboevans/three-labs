# Photographer v2 spike: evidence, 2026-12-01, Apple M3

For PHASES "Phase 12" and ADR-005 "Photographer v2 spike: results". Development build (`next dev`), Chrome on the real GPU (ANGLE Metal, Apple M3). Nothing here is from software rendering. v2 is shown with `?crew=v2`; v1 is the studio as it is.

| File | What it is |
| --- | --- |
| `perf-crew-v1.json`, `perf-crew-v2.json` | `npm run perf -- --scenes walk,set,shoot,gallery --pass vsync --no-ablations --tier medium --idle --headless --duration 5000`, minutes apart, without and with `?crew=v2` |
| `measurements.json` | Foot slip as drawn, cost of posing him per frame, wrist-to-grip error (v2 and v1), frames asked for at rest, the served file, console |
| `photographer-v2-walk.mp4` | He walks to the key light (Daylight). Captured at 6.4 frames a second: it shows the motion, not the frame rate |
| `shots/rest-*-1m-5m-12m.jpg` | At rest from 1.25 m, 5 m and 12 m: v1 on top, v2 below. Noir and Daylight. The 12 m column in these two is blocked by a softbox; see the next file |
| `shots/rest-12m-…jpg` | At rest from 12 m, from a clear corner: v1 left, v2 right; Noir top, Daylight bottom |
| `shots/walk-v1-top-v2-bottom.jpg` | Four moments of the same walk from a fixed camera |
| `shots/carry-v1-left-v2-right.jpg` | Holding and carrying the key light's stand |
| `shots/walk-video-frames.jpg` | Four frames of the video |
| `shots/daylight-near-first-look.jpg` | v2 at rest behind the camera, 2.6 m |
| `shots/blender-*.jpg` | The owner's screenshots from Blender: front, three-quarter, side; the three face variations (b was exported) |
| `blender-report.json`, `assets-used.txt` | Written on the owner's machine: what is in the export, and every asset and version used |

Screenshots are 1280 × 800 at pixel ratio 1.
