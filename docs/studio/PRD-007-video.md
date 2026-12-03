# PRD-007: Video (a turntable, camera moves, and your own moves, recorded in high resolution)

Status: **Proposed.** Asked for by the owner on 2026-12-02 (people the owner works with suggested it). The owner read the research and the recommendations on 2026-12-02 and said "your recommendations are fine": the stages below in this order, 1080p and 1440p from the start and 4K after a memory check, no sound, and Mediabunny for writing the file. How it is built: ADR-014. Stage 1 is built (see "Built" at the end); stages 2 and 3 were built on 2026-12-03 at the owner's request (ADR-014 "Stages 2 and 3 as built"), awaiting acceptance.

## Problem

The studio makes stills. A product is often shown better moving: turning on its turntable, or with the camera travelling round it. The owner's colleagues asked for video, "in a high resolution", of the product spinning and of the angles as they are worked.

## Who it is for

The same people as the stills (PRD-001): someone lighting and shooting a product in the browser, who wants a clip they can post or send.

## What it does (each stage ships alone)

| Stage | What | Ships |
| --- | --- | --- |
| **1. Turntable** | One full turn of the product, as the viewfinder frames it, in Camera view with its effects. It loops: the last frame leads straight back into the first. | Built 2026-12-02 |
| **2. Camera moves** | The camera glides through shots chosen in order (for example Hero, Front, Low hero), with the studio's own glide, while the turntable turns or rests. | Built 2026-12-03 |
| **3. Record my moves** | The studio records what you do with the camera and the turntable (not the screen) and then renders that performance frame by frame. You work live; the video is still full resolution with no dropped frames. | Built 2026-12-03 |

## Requirements

- **V1. Every frame is drawn, none dropped.** A video is rendered frame by frame at its own frame rate, whatever the computer's speed. Making it may take longer than the video lasts; the dialog says so and shows the progress.
- **V2. High resolution.** 1080p, 1440p and 2160p (4K), named by the picture's short side, in the setup's aspect (1:1, 4:5, 3:2, 16:9). 30 or 60 frames a second. 4K is offered where the browser says it can encode it, and a recording that fails at 4K stops cleanly and suggests a smaller size.
- **V3. It is what the viewfinder shows.** The same framing as a still of that shot, the same depth of field, vignette, grain and glow, judged against the viewfinder. Recorded at the Cinema tier's quality for its length, whatever the live setting (it is not live, so it can afford it), without changing the setup. *As built: the turntable's mirror and see-through glass stay as the viewfinder shows them (switching them on leaks memory; ADR-014 "Stage 1 as built"), and the dialog says so.*
- **V4. A turntable video loops.** One whole turn in the chosen length (6, 8, 12 or 16 s), starting where the turntable is, in the direction it spins.
- **V5. A file that plays anywhere.** MP4, H.264 (High profile), tagged with its colours (BT.709). No sound.
- **V6. Everything stays on this device** (RULES 2). Encoded in the browser; saved straight to a file the user picks where the browser allows it, otherwise downloaded. Nothing is uploaded, and no video goes into a share link, the Journal or a review.
- **V7. Honest.** The dialog shows the size in pixels, the frame rate, the length, an estimate of the file size, that it is recorded at Cinema quality and slower than real time, and what it does not include (sound, the room outside the shot). The file name says what it is: `video-turntable-<product>-<aspect>-<size>-<fps>fps-<seconds>s.mp4`.
- **V8. Cancel at any time.** Nothing half-made is left behind where the browser can discard it; the studio returns to exactly where it was.
- **V9. Sandbox first** (RULES 8). Video is never scored or required by a brief, and nothing is locked behind it.
- **V10. Cost.** Nothing of the encoder loads until Record is pressed. At rest, the studio still draws nothing (RULES 23). The live studio's budgets (PRD-002) are unchanged; a recording is an on-demand job like the Cinema tier, with its memory measured and stated.

## Non-goals

Sound and music; editing, trimming or titles; GIF; transparent backgrounds; a path-traced video (a Render takes about a minute a frame; a video would take hours); video of the room or the photographer; upload or sharing services; phones.

## Success measures

- A 12 s, 30 fps turntable at 1080p is made in well under a minute on the owner's M3 (measured, not guessed).
- The video's first frame matches a still of the same shot by eye; its colours round-trip within a few levels (measured).
- No dropped or repeated frames (checked frame by frame); the loop has no visible jump.
- After a recording or a cancel, GPU memory returns to where it was and the canvas rests (measured).

**Editing (2026-12-02):** a finished recording can be opened in the video editor ("Edit video…"), which cuts recordings together and adds music and titles: PRD-008, ADR-015.

## Open questions for the owner

1. ~~For stage 2: should a camera move hold on each shot for a moment, or glide continuously?~~ Built as a choice: a rest of none, 0.5, 1 or 2 s on each shot. The owner may fix one.
2. ~~For stage 3: how long may "Record my moves" record (a minute)?~~ Built as a minute.

## Built

**Stages 2 and 3, camera moves and "Record my moves", built 2026-12-03, awaiting the owner's acceptance.** The Video dialog offers Turntable, Camera move and My moves. Details, measurements and what was not checked: ADR-014 "Stages 2 and 3 as built".

**Stage 1, the turntable, built 2026-12-02, awaiting the owner's acceptance.** "Video…" in Camera view (beside Render…). Details, measurements and what was not checked: ADR-014 "Stage 1 as built"; evidence `perf/video-2026-12-02-apple-m3/`.

| | Status |
| --- | --- |
| V1 every frame | Met: rendered frame by frame; 180 distinct frames, constant rate, exact durations (ffprobe) |
| V2 high resolution | Met on the M3: 1080p, 1440p (offered; not recorded end to end), 4K (3840 × 2160 at 30 fps in 16 s for 6 s; 1.5 GB of GPU memory at its peak). 60 fps recorded at 1080p |
| V3 the viewfinder | Met for framing and colour (by eye in both moods; colours within 3 levels in 255, measured). Mirror and glass as the viewfinder's |
| V4 loops | Met: the seam is a step like its neighbours (measured) |
| V5 plays anywhere | MP4, H.264 High, BT.709 tags; decoded in full by ffmpeg. QuickTime, phones and social sites not tried |
| V6 on this device | Met: no request leaves the site; saved to a picked file in Chrome and Edge, downloaded elsewhere |
| V7 honest | The dialog shows size, rate, length, frames, size estimate, level, "no sound", Cinema quality, the mirror and glass, and that nothing is uploaded |
| V8 cancel | Met: nothing kept, memory and the studio as before (measured) |
| V9 sandbox | Never scored or required; offered in and out of a brief |
| V10 cost | Met: dialog 3.3 KB and encoder 64 KB gzipped, each loaded only when needed; 0 frames a second at rest afterwards |

Success measures: a 12 s 1080p turntable took 9.2 s (target: well under a minute). The first frame matches a still of the shot by eye. No dropped or repeated frames. Memory back to where it was after every recording and after a cancel.
