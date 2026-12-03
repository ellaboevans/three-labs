# ADR-014 — Video: frame-by-frame rendering, WebCodecs H.264, Mediabunny MP4

Status: **Proposed** (2026-12-02). The owner approved the direction ("your recommendations are fine", 2026-12-02): offline frame-by-frame rendering, H.264 in MP4 through the browser's encoder, Mediabunny to write the file, the turntable first, 1080p and 1440p from the start and 4K after a memory check, no sound. Product side: PRD-007. **Stage 1 (the turntable) is built, awaiting the owner's acceptance:** see "Stage 1 as built" at the end, including two changes to §1 found while building it.

## Context

The owner asked for video of the product spinning and of the camera's angles, in high resolution (PRD-007). The rules that bear on it: nothing leaves the device (RULES 2); budgets (19); effects belong to Camera view (21); the canvas draws on demand (23, 23a); no new GLSL (26); one scene document (27); determinism (29); look at it, and check the console by type (31); never fabricate numbers (33); third-party code in `ASSETS.md` before use (39).

### Research (2026-12-02; sources at the end)

- **Two ways to make a video in a browser.** Record the canvas as it plays (`canvas.captureStream()` with `MediaRecorder`): real time only, so a frame the GPU is late with is dropped or repeated, the size is the window's, and Chrome's keyframes and bitrate are barely controllable. Or **render frame by frame**: set the time to frame *i* ÷ fps, draw, hand the picture to the browser's encoder (WebCodecs `VideoEncoder`), wait for it, repeat. Slower than real time, every frame exact. The three.js editor's video export, Remotion's web renderer and Spline's video export work the second way.
- **WebCodecs** is in Chrome and Edge 94+, Firefox 130+ (desktop) and Safari 16.4+ (sources disagree on the Safari and Firefox versions; weak). H.264 High is encodable on about 99% of desktop Chrome, Edge and Safari sessions (webcodecsfundamentals.org's dataset, what `isConfigSupported` reports; moderate).
- **A support check can say yes and the encoder then fail** (w3c/webcodecs #604; single reports for 4K). So the real test is that encoding works; on failure, stop and offer a smaller size.
- **Mediabunny** (Vanilagy, successor of his `mp4-muxer` and `webm-muxer`, both now deprecated) writes MP4 from WebCodecs in the browser, with no dependencies, streaming to a file or into memory, and passes the encoder's and the writer's backpressure back to the caller. Licence **MPL-2.0**, read in the repository and in the installed package: weak copyleft per file, so using it unmodified in this project is fine; a change to one of its files would have to be published.
- **ffmpeg.wasm** was considered and rejected: its core is GPL-2.0-or-later (it carries x264), about 30 MB, and runs at 0.04–0.08× native speed (its own benchmark).
- **Saving a large file.** `showSaveFilePicker` (Chrome and Edge 86+) writes straight to disk; Firefox and Safari do not have it, so there the file is built in memory and downloaded. A 20 s 4K clip at YouTube's recommended 35–68 Mbps is about 90–170 MB (arithmetic).

### Measured on the owner's machine (Apple M3, Chrome 158, headless on Metal, 2026-12-02)

- **Encoding is not the bottleneck.** `isConfigSupported` says yes for H.264 and HEVC in hardware at 1080p, 1440p and 2160p; VP9 and AV1 in software only. A synthetic WebGL canvas encoded with H.264 in hardware at **113 fps (1080p), 116 fps (1440p), 54 fps (2160p)**; making a `VideoFrame` from the canvas took under 0.1 ms. `readPixels` of a 4K frame took 24.5 ms, so frames are handed over as canvases, never read back.
- **Drawing the studio is the bottleneck.** Camera view, Cinema tier, bottle, uncapped: 1080p p50 25–34 ms, 1440p 58–73 ms, 2160p 144 ms per frame (the 2160p figure under a load average of 13–16 from other work, with 1080p measured at 59 ms in the same spell, so it is an upper bound).
- **GPU memory** (the WebGL allocation ledger, exact): 629 MB at 1080p, 904 MB at 1440p, **1,690 MB at 2160p**, Cinema tier, Camera view. At 2160p, 760 MB of it is four-sample anti-aliasing buffers at full size (the effects' input and three's glass buffer, with their depth), 380 MB eight full-size effect textures, 87 MB half-size blur buffers, 84 MB the glass buffer's mip chain, 63 MB the canvas.
- **Colours survive.** Ten patches (the Ghana flag's red, gold, green and black, white, grey, a dark skin tone, maroon, blue, tan) drawn in WebGL, encoded through Mediabunny and decoded by ffmpeg came back within **3 levels in 255** per channel (4:2:0 rounding). The file is tagged BT.709 primaries and matrix, limited range, sRGB transfer: true to what the canvas holds.
- **Mediabunny's automatic codec string is not always right:** for 3840 × 2160 at 60 fps it asked for H.264 level 5.1, which allows only about 32 fps at that size; the hardware encoder wrote 5.2 instead. So this project chooses the level itself.

## Decision

### 1. Frame by frame, on the studio's own canvas

- A recording takes over the live canvas for its length: R3F's frame loop is set to `never` and each frame is drawn by `advance(t, false)` with **t = i ÷ fps**, so every `useFrame` sees the same fixed step and nothing depends on the clock. The global per-frame hooks (Auto quality's GPU timer, the idle mark) do not run.
- **The drawing buffer is the video's size exactly**, at pixel ratio 1; the effects composer follows the renderer's size by itself. The canvas is hidden behind the dialog while it is the wrong shape.
- **Framed as the viewfinder is.** The shooting camera's field of view is for the whole canvas, and a still is cut from the canvas through the viewfinder frame (78% of the height, centred). A recording keeps the camera exactly as it is and draws only the viewfinder's part of its view (`camera.setViewOffset`), so a video frame and a still of the same shot have the same edges.
- **Recorded at Cinema quality.** For its length the quality runtime holds the Cinema tier (`qualityRuntime.hold`), which is not a document change: the setup, its undo history and its share link are untouched. Afterwards the previous rung returns. *As built: the turntable's mirror and whether glass is see-through keep the viewfinder's setting; switching either on for a recording leaves memory behind that nothing can free ("Stage 1 as built").*
- **The turntable** is set, not spun: angle = start + 2π · i ÷ N for N frames, so one whole turn loops without a repeated frame. It starts where the turntable is and turns the way it spins. Afterwards it goes back to where it was.

### 2. The look matches the viewfinder at the new size

Some effects are measured in pixels, so drawn at 4K they would look different from the viewfinder. For a recording (`video/plan.ts`, `recordingLook`, tested):

- **Depth of field's blur** is drawn at the resolution it has in the viewfinder (its resolution scale is set from the viewfinder's pixels and the video's), so the bokeh has the same size in the picture and the same sampling density.
- **Bloom** gets one more mip level for each doubling of resolution over the viewfinder's, so the glow spreads as far across the picture.
- **The vignette** is set so the video's corners darken as a still's corners do. A still takes its vignette from the whole canvas, a video draws it over its own frame.
- **The grain is reset** at the start (the effects' time goes back to 0), so the same setup records the same video, grain included (RULES 29).
- **The contact shadow is drawn every frame** (live, it is baked once per product), so it turns with the product. It is baked once more at the end, at the turntable's own angle.

### 3. Encoding and the file

- **WebCodecs H.264 High** (`avc1.6400xx`), the level chosen by `video/plan.ts` from the frame size and rate (4.0, 4.2, 5.1, 5.2); **bitrate 0.15 bits per pixel per frame** (1080p30 9.3 Mbps, 2160p30 37 Mbps, in line with YouTube's recommendations), capped at the level's maximum; a keyframe every second; latency mode `quality`.
- **Mediabunny 1.66.5** writes the MP4 (pinned; `ASSETS.md`). Where `showSaveFilePicker` exists, the file is picked when Record is pressed and written as it is made, with the index reserved at the front (`fastStart: 'reserve'`, the frame count is known); cancelling discards it. Elsewhere the file is built in memory with the index at the front and downloaded at the end.
- **The browser's colour tags are kept** (BT.709 primaries and matrix, sRGB transfer): measured to round-trip within 3 levels.
- **The recorder and Mediabunny load only when Record is pressed** (`import()` from the dialog). A test fails if the studio's main path imports them statically.

### 4. 4K

On the M3 a 2160p recording needs about 1.7 GB of GPU memory, almost half of it anti-aliasing buffers. It is offered where `isConfigSupported` says the size can be encoded; a recording that fails (an encoder error, or the WebGL context lost) stops, puts the studio back, and says to try 1440p. **Not built, kept as the next lever if 4K fails on other machines:** two anti-aliasing samples instead of four at 2160p (saves about 380 MB), and the glass buffer at half size (about 350 MB). **Rejected:** drawing 4K in tiles. Depth of field, bloom and the vignette reach across tile edges and would leave seams.

### 5. Kept out

Videos are never scored, never go to the analyser, the Journal or a share link, and never carry the room, a flag or the photographer (Camera view already hides them). No path-traced video. No sound.

### 6. Restore

After a recording, finished, cancelled or failed: the frame loop back to `demand`, the renderer's size and pixel ratio and the camera's view as they were, the quality hold released, the turntable at its angle, the contact shadow re-baked, and a few frames asked for, since a resize clears the canvas (RULES 23).

## Consequences

- One new dependency, loaded only on demand.
- While recording, the studio is behind a modal dialog: nothing else can change the setup mid-video.
- A still and a video of the same shot agree on framing, depth of field and colour. The vignette is matched at the corners, not everywhere: in a portrait frame the still's vignette is stronger at top and bottom than at the sides, and the video's is round.
- Determinism: the same setup, window and quality give the same video, grain included.

## Stages

Stage 1 (turntable) is this ADR's build. Stage 2 (camera moves) reuses the same frame loop with the glide's easing as a function of time (`StudioScene`'s glide is already one). Stage 3 (record my moves) records the camera pose and turntable angle against time while the user works, and replays them through the same loop. Both stage 2 and stage 3 are for the owner to start.

## Sources (read on 2026-12-02; weak sources marked)

- WebCodecs: [W3C draft](https://www.w3.org/TR/2026/WD-webcodecs-20260708/); [MDN, Using the WebCodecs API](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Using_the_WebCodecs_API); [webcodecsfundamentals.org codec tables](https://webcodecsfundamentals.org/datasets/codec-support-table/) (moderate); [w3c/webcodecs #492](https://github.com/w3c/webcodecs/issues/492), [#598](https://github.com/w3c/webcodecs/issues/598), [#604](https://github.com/w3c/webcodecs/issues/604); H.264 level limits from [Wikipedia's AVC article](https://en.wikipedia.org/wiki/Advanced_Video_Coding) (the ITU-T H.264 Table A-1 values).
- Mediabunny: [repository, LICENSE and README](https://github.com/Vanilagy/mediabunny); [output formats](https://mediabunny.dev/guide/output-formats); [StreamTarget](https://mediabunny.dev/api/StreamTarget); the installed package's type definitions. [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) (deprecated in favour of Mediabunny).
- Frame-by-frame exporters: [three.js editor, `Menubar.Render.js`](https://github.com/mrdoob/three.js/blob/dev/editor/js/Menubar.Render.js); [Remotion web renderer](https://www.remotion.dev/docs/web-renderer/); [Spline, exporting as video](https://docs.spline.design/exporting-your-scene/files/exporting-as-video); [CCapture.js](https://github.com/spite/ccapture.js).
- MediaRecorder's limits: [w3c/mediacapture-fromelement #28](https://github.com/w3c/mediacapture-fromelement/issues/28); [Chrome 126 release notes](https://developer.chrome.com/release-notes/126) (MP4 recording); [WebKit, MediaRecorder API](https://webkit.org/blog/11353/mediarecorder-api/).
- Saving files: [web.dev, save a file](https://web.dev/articles/files/save-a-file). Bitrates: [YouTube recommended upload encoding settings](https://support.google.com/youtube/answer/1722171).
- ffmpeg.wasm: [repository, LICENSE, core package and performance page](https://github.com/ffmpegwasm/ffmpeg.wasm).
- WebGL limits: [web3dsurvey, MAX_RENDERBUFFER_SIZE](https://web3dsurvey.com/webgl2/parameters/MAX_RENDERBUFFER_SIZE).

*2026-12-02: the recorder's result now always carries the video (read back from the picked file when one was used), and writing to a picked file moved to `video/save.ts`, shared with the video editor's export (ADR-015 §5).*

## Stage 1 as built (2026-12-02)

Evidence: `perf/video-2026-12-02-apple-m3/`. Code: `src/studio/video/` (`plan.ts`, `support.ts`, `recorder.ts`, `VideoDriver.tsx`, `hold.ts`, `video.test.ts`) and `src/components/video/VideoDialog.tsx`; wired in `StudioScene.tsx` (the Video… button beside Render…, `runVideo`), `subject.tsx` (the turntable set, not spun) and `qualityRuntime.tsx` (`hold`).

### What the user sees

In Camera view, **Video…** opens a dialog: one full turn, in 6, 8, 12 or 16 s, at 30 or 60 fps, at 1080p, 1440p or 4K (sizes the browser says it cannot encode are disabled). It shows the size in pixels, the frame count, an estimate of the file's size and the H.264 level. **Record** asks where to save where the browser can (Chrome, Edge), otherwise makes the file in memory and offers **Download MP4**. While recording: a small picture of the latest frame, the frame count, the time so far and an estimate of the time left, and **Cancel** (Escape and a click outside do nothing, so a long recording is not lost by accident). Undo and redo keys are ignored meanwhile.

### Changed from the decision while building it

1. **The mirror and the glass keep the viewfinder's setting.** Holding Cinema switched the turntable's mirror on (Medium and Low draw none) or to 1024 px (High draws 512), and that left about **100 MB of GPU memory behind on every recording**. drei's `MeshReflectorMaterial` never frees its four buffers, and three keeps a glass (transmission) buffer for the reflector's own camera that is never freed either (RULES 23a). Likewise on Low, where glass is opaque, a recording drew see-through glass and three kept the shooting camera's glass buffer at the video's size afterwards (+87 MB after a 1080p recording). Both now keep the live setting, which also keeps the video looking like the viewfinder. Everything else is Cinema's: four-sample anti-aliasing, full-size depth of field, bloom, and glass at full resolution where glass is on. **The same reflector leak happens when the quality is changed by hand** (Medium → Cinema → Medium in Camera view left +100 MB, measured). That is older than this work: found, not fixed (PRD-002 "Video results").
2. **The picked file is committed only when the video is finished.** Mediabunny closes its output stream when it is cancelled, and closing a file stream saves it, so a cancel would have kept half a video. The recorder writes through its own stream, which saves on close only after a finish and otherwise discards; the empty file the save dialog made for a new name is removed (never a file that was there before).

### Measured (Apple M3; the numbers are the same session's, alternating where compared)

| Recording (bottle unless named; Noir unless named) | Live tier | Frames | Time | File | GPU memory: live → peak → after |
| --- | --- | --- | --- | --- | --- |
| 1080 × 1350, 30 fps, 6 s | Medium | 180 | 3.8–4.6 s | 4.1 MB | 188.2 → (not sampled) → **188.2 MB**, twice in a row |
| 1920 × 1080, 30 fps, 6 s / 12 s | Medium | 180 / 360 | 4.6 s / **9.2 s** | 5.5 / 12.7 MB | 188.2 → 188.2 |
| 3840 × 2160, 30 fps, 6 s | Medium | 180 | **16.0 s** (89 ms a frame) | 14.5 MB | 188.2 → **1,538** → 188.2 MB |
| Watch, 2160 × 2700, 30 fps, 6 s, written to a file | High | 180 | 8.0 s | 14.4 MB | 256.1 → 801 → 256.1 MB |
| Daylight, 1080 × 1350, **60 fps**, 6 s | High | 360 | 7.8 s | 9.8 MB | — |
| 1080 × 1350, 30 fps, 6 s, twice | Low | 180 | 2.8–3.8 s | 4.1 MB | 160.9 → 160.9 → 160.9 MB |
| 1080 × 1350, 60 fps, 16 s, **cancelled at frame 126 of 960** | High | — | — | none kept | 325.0 → 325.0 MB |

- **The files** (ffprobe): H.264 High, the level chosen here (4.0, 4.2, 5.1 as expected), constant frame rate, exactly the frame count and duration asked for, a keyframe every second, BT.709 primaries and matrix with the sRGB transfer, limited range. A file written as it is made has its index at the front (`ftyp`, `moov`, `free`, `mdat`). Every file decodes in full.
- **No dropped or repeated frames:** 180 distinct frames (no two consecutive frames identical).
- **It loops:** the step from the last frame back to the first is 1.77 grey levels on average, against 1.39 to 1.64 for the steps beside it.
- **Framed as the viewfinder:** the first frame beside the viewfinder, in both moods, by eye: the same edges.
- **The same setup records the same video:** 179 of 180 decoded frames bit-identical between two recordings; the last frame differs in 55 of 2,073,600 pixels by at most 2 levels (the hardware encoder's last packet).
- **Everything goes back:** after every recording and the cancel, GPU memory returned to its value before (to 0.1 MB, the ledger's rounding), the canvas to its size, the turntable to its angle (the viewfinder before and after a cancel differs by at most 6 levels, the film grain), and the studio drew **0 frames a second** at rest.
- **Loading** (production build): the dialog is its own 8,150-byte chunk (3,268 gzipped), fetched when Video… is pressed; Mediabunny is a separate 242,647-byte chunk (64,273 gzipped), fetched when Record is pressed. It includes Mediabunny's other container formats, which are not used. No request left this site. A video downloaded from the production build played back with 180 frames, 6.000 s.
- **Console:** no errors in any run, by message type; the one warning (three.js's `THREE.Clock` deprecation) is there without video too.

### Not checked

- A real person using the browser's save dialog (it was stood in for by a file handle from the browser's private storage, which writes the same way); Firefox and Safari (their path, a download, was run in Chrome with the save dialog removed); any other machine or GPU, Windows, a GPU with little memory.
- 4K at 60 fps and 1440p end to end (the encoder accepts both; neither was recorded); a lost WebGL context (the stop and the message are written, not provoked); resizing the window or hiding the tab mid-recording; power and heat.
- By eye: the contact shadow turning with the product (the watch shot's black turntable hides it), the vignette and bloom matching (the formulas are tested, the look was not compared side by side), whether the loop's seam shows when the video repeats (measured, not watched).
- Playback in QuickTime, on phones or on social sites (only ffmpeg decoded the files). Some players ignore the sRGB transfer tag and show it as BT.709, a little darker in the shadows.

## Stages 2 and 3 as built (2026-12-03)

The owner asked for the two stages that were left. Evidence: `perf/editor-2026-12-03-stage-d/` (the studio's pictures are there too).

### What the user sees

The Video dialog offers three kinds of video: Turntable, Camera move, My moves.

- **Camera move.** Choose shots in order (two to six; a shot may come twice). The camera rests on each (0, 0.5, 1 or 2 s) and glides to the next (1.5, 2.5 or 4 s) with the studio's own glide. The turntable rests or makes one turn.
- **My moves.** "Record my moves" closes the dialog. A bar at the top says it is recording. The user chooses shots, moves the sliders and starts or stops the turntable, for up to 60 s. Stop brings the dialog back, and Record draws those moves frame by frame.

The owner's two open questions (PRD-007) are answered with choices, not one fixed way: a rest of none to 2 s, and a minute.

### How

- **A frame's pose is a function of its time** (`plan.ts`, tested): `movePose` for a camera move, `movesAt` for the user's moves (between the two samples either side).
- **The user's moves are samples of the camera's pose and the turntable's angle**, taken once a frame while they work. Never the screen (tested: no screen or stream capture in the code).
- **The setup is never changed.** A recording sets the pose on screen, not the document's, and puts the document's back afterwards (tested: no command is sent).
- **A frame waits for the camera.** The pose reaches the canvas through React, and the canvas's own React commits a moment later. The driver draws a frame only once the camera is at the pose asked for (`cameraAt`).

### Measured (Apple M3, Chrome on Metal, 1080 × 1350)

| | Result |
| --- | --- |
| Camera move: three shots, 0.5 s rests, 1.5 s glides | 135 frames at 30 fps in 4.2 s; 3.6 MB |
| Frames while resting on a shot | Nearly the same picture (PSNR 52.6 dB; the grain differs) |
| My moves: about 6 s with two changes of shot | 182 frames at 30 fps |
| GPU memory before, at the peak of, and after two camera moves in a row | 179 MB, 355 MB, 179 MB each time |
| The setup's camera after a camera move | Unchanged |
| Production build | All three kinds made through the real interface |

### Not checked

- 1440p and 4K camera moves; 60 fps.
- A performance of the full 60 s.
- The Daylight mood; products other than the bottle.
- Safari and Firefox; the owner's own hand.
- WebGL warnings ("Program object expected") are logged during the first turntable recording of a visit. They were there before this work (a live glide and the camera moves log none); their cause was not looked into.
