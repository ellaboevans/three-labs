# ADR-015 — The video editor: built on Mediabunny, Canvas 2D and Web Audio, its own document, kept on the device

Status: **Proposed** (2026-12-02). The owner approved the direction ("Let's go with your recommendations asap!", 2026-12-02):
- build rather than adopt;
- stage A first;
- no bundled music;
- studio recordings only;
- Opus where AAC cannot be made, labelled;
- two OFL fonts.

Product side: PRD-008. **Stages A, B and C are built and accepted by the owner (2026-12-03).** Since 2026-12-03 the editor is its own page, with a sharper layout and one icon set (see "The editor as its own page"; ADR-016), awaiting acceptance. see "Stage A as built", "Stage B as built" and "Stage C as built" (2026-12-03: logos, stickers, keyframes, copy and paste; the user's own pictures let in as logos at the owner's request).

## Context

The owner asked for an in-browser editor "like CapCut or After Effects" for the studio's recordings: cut, join, add music and titles before exporting (PRD-008). The rules that bear on it:
- nothing leaves the device (RULES 2);
- budgets (19);
- the canvas draws on demand (23);
- no new GLSL (26);
- one scene document is the source of truth for the set (27);
- validate everything untrusted (28);
- determinism (29);
- third-party assets recorded before use (39).

### Research (2026-12-02; sources at the end)

- **No editor to adopt.** Every full browser editor found is either GPL, source-available with telemetry, or stale:
  - **Remotion:** a source-available licence, free only to companies of up to 3 people. Its client-side renderer "sends a telemetry event even if no `licenseKey` is set", which breaks RULES 2.
  - **etro:** GPL-3.0.
  - **Twick:** a "Sustainable Use License" that is not open source; its timeline depends on `posthog-js` analytics.
  - **Diffusion Studio core:** MPL-2.0 and close to what is needed, but a year without a commit.
  - **Omniclip:** MIT, but heavy, and it pulls a 28 MB machine-learning package.
  - **VideoContext:** Apache-2.0, dormant since 2022.
  - The maintained ones are built on Mediabunny themselves, the library the studio already ships (ADR-014).
- **Audio in the browser:**
  - **AAC:** `AudioEncoder` is in Chrome and Edge 94+, Firefox 130+ and Safari 26+. AAC encoding is not supported in Firefox on any platform, or in any browser on desktop Linux (MDN, "Codec selection"); Opus is.
  - **Opus playback:** Opus in MP4 plays in browsers, but reportedly not in QuickTime, Photos or Instagram uploads (weak: forum and blog reports).
  - **Mixing:** `decodeAudioData` reads MP3, AAC, WAV and FLAC widely; `OfflineAudioContext` mixes offline, limited only by memory.
- **Mediabunny** does the pieces:
  - reading MP4 (`Input`, `BlobSource`);
  - frames at a time or in order (`CanvasSink`);
  - writing picture and sound (`CanvasSource`, `AudioBufferSource`);
  - checking encoders (`canEncodeAudio`).

  It has no concatenation API and no editor example, so the timeline is ours.
- **Music sources:** none of the stock libraries suits an app that ships tracks: Pixabay forbids standalone redistribution, Mixkit forbids games and broadcast, and the YouTube Audio Library and Uppbeat are unclear. So users bring their own (the owner's choice), with a rights warning in Instagram's terms ("the more full-length recorded tracks in your video, the more likely the video may be limited").
- **Fonts:** the SIL OFL 1.1 allows fonts to be "bundled, embedded, redistributed … with any software" (read in `google/fonts`). `next/font/google` downloads them at build time and self-hosts them: "No requests are sent to Google by the browser" (Next's docs, read locally).
- **Storage:**
  - OPFS (the browser's private file storage) is in Chrome 86, Firefox 111 and Safari 15.2, with quotas up to about 60% of the disk.
  - Safari may clear a site's script-written storage after 7 days without a visit (WebKit; whether OPFS is included was not confirmed). So a project file backs it up.

### Measured before building (Apple M3, Chrome 158, from earlier recordings, in a page outside the studio)

- **Decoding a whole clip to canvases:** 659 fps at 1080p; 1,379 fps for a 1080 × 1350 60 fps clip; 314 fps at 4K; 198 fps at 4K scaled to 1080p.
- **A random seek:** 15 ms at the median and 24 ms at the 95th percentile (1080p); 46 and 85 ms at 4K, with one of 1.2 s.
- **Twelve thumbnails:** 0.1 s (1080p), 0.3 s (4K).
- **A trim without re-encoding:** 2 to 40 ms.
- **OPFS:** a 14.5 MB file written in 87 ms and read in 12 ms. Quota 10.7 GB.
- **A 7 s 1080p edit** (two clips, a 0.5 s crossfade, a title, music with fades), exported to H.264 + AAC in 1.2 to 2.2 s. Its music's loudness rose and fell as set.

## Decision

### 1. Build on what the studio has

- Mediabunny (already a dependency, MPL-2.0, unchanged) reads, decodes and writes.
- Canvas 2D draws each frame and Web Audio mixes the music.
- The timeline UI is our own (no new dependency). No WebGL, no shaders (RULES 26); nothing of the live studio's renderer is used.

### 2. The edit is its own document

`studio/edit/project.ts`: media (keyed by the SHA-256 of their bytes), clips (in and out within a recording), titles, music, and a counted `nextId`.
- **Commands** clamp into range rather than refuse, and land on whole frames. A command that changes nothing returns the same object, so it is not an undo step.
- **Undo** keeps 100 steps; the dialog folds a quick run of changes to one control into one step.
- **Not the scene document.** The scene document is never touched from the editor (tested), and the studio's undo keys are ignored while the editor is open.
- **Strict reading.** `validateProject` reads any stored project strictly: the exact shape, every number in range, clips pointing at recordings and music at songs, no unused media, no unknown fields.
- **Byte-stable.** A project writes and reads back byte for byte (tested), so a saved project file is the same file each time.

### 3. One drawing function and one volume curve

- **`compose.ts`, `drawFrame`:** black, the recording fitted whole inside the frame, then the titles (white, a soft shadow, shrunk to fit 90% of the width). The preview and the export both call it.
- **`project.ts`, `musicGain`:** the music's curve, a piecewise-linear ramp up over the fade in and down over the fade out, with fades that would overlap sharing the length. Both the preview's live gain and the export's offline mix use it.
- **Titles** are drawn in Geist (sans) or Playfair Display (serif), loaded before drawing (a canvas silently uses a fallback otherwise).

### 4. Kept on the device

- **Clips and songs** live in OPFS under `studio-edit/media/<sha256>`. The same recording is kept once. A media file is removed when the closed editor's project no longer uses it. Lasting storage is requested. Without OPFS they are kept in memory for the visit, and the dialog says so.
- **The project** lives in `localStorage` (`studio-edit-v1`), validated on read. Clips whose media the browser no longer has are taken out, and the dialog names them.
- **The project file** (`container.ts`, `.studioedit`):
  - `"STUDIO-EDIT\n"`, the version, the JSON's length, the JSON, then each media file's bytes.
  - Read strictly: sizes before reading, the JSON through `validateProject`, the length to the byte, every media file's hash against its key.

### 5. Export

- **Picture:** every frame at t = i ÷ fps, at the first clip's size and rate. For each clip, one decoder pass reads exactly the source times it needs.
- **Codec:** H.264 High at the level and bitrate `video/support.ts` chooses for recordings (ADR-014 §3).
- **Sound:** the music, mixed once by `OfflineAudioContext` at 48 kHz, encoded to AAC 192 kb/s or, where the browser cannot, Opus 160 kb/s. It is written beside the picture a second at a time, so neither waits in memory for the other.
- **Saving:** to a picked file through the recorder's own "keep only if it finishes" stream (`video/save.ts`, moved out of the recorder for both), or built in memory.
- **Loading:** the editor's code loads only when it is opened (`lazy()` in `StudioScene`; tested).

### 6. Validated on the way in (RULES 28)

- **Recordings** (`media.ts`, `probeRecording`): at most 400 MB, an MP4 with an H.264 track, at most 4096 pixels a side, 0.2 s to 10 minutes, a readable frame rate.
- **Songs** (`probeMusic`): at most 60 MB, checked before reading; then the browser must decode it; then 0.1 s to 10 minutes.
- **Media from a project file:** checked by hash.

## Consequences

- No new dependency. Two fonts are now built into the site (recorded in `ASSETS.md`); Geist was already there.
- **Size:** Mediabunny's lazy chunk grows from 64 KB to 140 KB gzipped, because the editor also reads and decodes. It still loads only on Record or when the editor opens.
- **Frames:** the first clip decides the export's size and frame rate. A recording of another shape is letterboxed, never cropped.
- **Clips:** a clip's in and out are times in its recording; splitting makes two clips on the same recording, stored once.

## Stage A as built (2026-12-02)

Evidence: `perf/editor-2026-12-02-apple-m3/`. Code: `src/studio/edit/` (`project.ts`, `container.ts`, `compose.ts`, `fonts.ts`, `library.ts`, `media.ts`, `player.ts`, `exporter.ts`, `credit.ts`, `edit.test.ts`), `src/components/edit/` (`EditorDialog.tsx`, `Timeline.tsx`); `video/save.ts` (moved); `components/play/PlayUI.tsx` (`Dialog` gains `full`); `app/layout.tsx` (Playfair Display, not preloaded); the Video dialog gains "Edit video…" and "Open the editor".

### Checked in the browser (dev, Noir and Daylight; production, Noir)

**Building an edit:**
1. Recorded a 16:9 clip, then "Edit video…"; the editor opened with it.
2. ⌘Z undid the add and ⇧⌘Z redid it, and the studio's setup was unchanged both times.
3. Closed the editor, recorded a 4:5 clip, "Edit video…" again: appended.
4. Added an MP3 and set the volume to 60%; added a title and typed "AURÉ — Eau de Parfum".
5. S split at 2 s; selected the piece after the cut with the mouse; Delete removed it, leaving the title.
6. Dragged the 4:5 clip's start edge right by one second's width: its in point became exactly 1.000 s.
7. Dragged it in front of the other clip: reordered. ⌘Z and ⇧⌘Z undid and redid the move.
8. Played: 1.33 s of the edit in 1.6 s of wall time on the first play, which decodes the song first. Paused.

**Exporting:**
- Cancelled an export at 0.35 s: "cancelled", nothing kept.
- Exported in full: 1080 × 1350, 30 fps, 210 frames, 7.000 s, H.264 High with AAC LC stereo 48 kHz (7.039 s), 3.2 MB, in 0.86 s. A second edit: 330 frames in 1.28 s.
- The file's frames: no title at 0.2 s, the title in Playfair Display at 1.5 s, gone at 4.0 s, and the 16:9 recording letterboxed in the 4:5 frame at 6.0 s.
- The sound's loudness rises over the first second and falls over the last two.

**Keeping and opening:**
- Saved the project: one 10.3 MB file.
- Reloaded the page and opened the editor: the project was **identical, byte for byte**.
- Removed the music and opened the saved file: the edit came back **identical, byte for byte**, music included.
- Refused, each with a message and the project left as it was: random bytes named `.mp3`, and a project file with one byte changed ("does not match its record").

**Production build:**
- The editor's chunk (52,832 bytes, 17,436 gzipped) loaded on "Edit video…".
- Mediabunny's (522,897 bytes, 139,754 gzipped) loaded on Record.
- The serif font loaded when the editor opened, from this site.
- No request outside the site. A recording, an edit with music and a title, an export and a download all worked.

**Console**, by message type: no errors in any run. The one warning is three.js's own `THREE.Clock` deprecation, there without the editor too.

### Found and fixed while building it

1. **The preview threw when it was resized or closed mid-draw.** A seek still reading a frame when the canvas changed size, or the editor closed, found its recording closed under it ("Input has been disposed", an unhandled rejection in the dev log). Now work started before a resize or close stops quietly; the newer work draws.
2. **A project read back with its music's fields in another order,** so a saved project was not the same bytes as the one in memory (it compared equal, but not as text). Now the reducer writes fields in the order the reader reads them (tested).
3. **The first browser run's script was wrong, not the editor.** It assumed the piece after a split would have id 3, but the title already had it. So the script's "select clip 3" found nothing, and Delete removed the selected title, which is right. The second run looked ids up.

### Not checked

- **Other browsers:**
  - Firefox and Linux, where the export uses Opus: the label is there, the Opus file was not made or played.
  - Safari.
  - The real save dialog (the runs used the download path).
- **Playback elsewhere:** in QuickTime, on phones or on social sites (only ffmpeg decoded the exports).
- **Long or large edits:** a 10-minute edit, 60 clips, a 60 MB song, 4K recordings in the editor (decoding 4K was measured before building, not in the editor), and memory over a long session.
- **Storage limits:** the browser clearing storage, or a full disk.
- **By eye:** the preview's sync with the music over a long edit.

## Performance pass (2026-12-03)

The owner tried stage A and reported two things: the timeline showed no pictures (blank clips, though the preview played), and the editor was "not performant at all". Measured first, with what the first check lacked: a large high-resolution window (1440 × 900 at 2×), four 8 s 60 fps recordings, 4K 60 fps recordings, and the turntable spinning. Work was counted in the page (video decoders made, frames decoded, long tasks, frame gaps, the studio's draws). Evidence: `perf/editor-2026-12-02-apple-m3/performance-pass-2026-12-03.txt`.

### What was wrong

1. **The studio kept drawing behind the open editor.** With the turntable spinning, Camera view drew 47 frames a second at full quality behind the dialog, and the editor's preview fell to 17 fps (29 fps with 4K clips).
2. **Timeline pictures did many times the work, and hid failure.**
   - Every recording's pictures started at once, and whenever one finished the others were thrown away and started again.
   - Each picture decoded every frame up to its time, not just a keyframe.
   - Four clips cost 13 decoders and 2,482 decoded frames.
   - A failure was swallowed: no message, no retry, a blank clip for good.
3. **Dragging the playhead made a decoder for every mouse move** and queued them all: 121 decoders and 3,653 frames for one drag. At 4K, a two-second drag took 21.6 s to settle, with 51 long tasks (10.9 s) and the page frozen for up to 2.3 s.
4. **Every change to the edit re-decoded the frame under the playhead**: 26 decoders and 424 frames to type one title.
5. **Every frame of playback re-rendered the whole editor**, because the playhead's time was React state.
6. **Playing 4K copied each frame twice** (decoder to a canvas, canvas to the preview).
7. **Play could hang** when the browser held sound back (no click on the page yet): it waited for the sound to start, forever.

**The blank timeline was not reproduced:** pictures appeared in every run here, headless and in a visible Chrome window. Item 2 is the likely cause (many decoders competing with a studio drawing at full quality, and a failure never retried), but that is an inference.

### What changed

- **The studio rests while the editor is open** (the Render dialog's rule): the turntable stops, so nothing is drawn. It starts again when the editor closes (`subject.tsx` asks for the first frame when spin comes back). The full-window dialog has a plain backdrop, with no blur.
- **Timeline pictures** (`media.ts`, `thumbnailsFor`):
  - keyframes only, found in the file's index, so one decoded frame a picture;
  - one decoder for a recording, one recording at a time;
  - made once and kept for the visit;
  - drawn into one sheet a recording, not a canvas a picture;
  - one retry, then a warning in the console and "Pictures unavailable (the clip still plays)" on the clip, never a blank block.
- **Seeking** (`player.ts`): the playhead moves at once; frames are read one at a time, and only the latest request is kept while one is being read. The frame last read is kept, so a title or music change redraws it without decoding.
- **The playhead's time** is in a small store (`components/edit/clock.ts`): only the time code, the playhead and the Split button follow it.
- **Playing** draws each decoded frame straight into the preview.
- **Sound** waits 0.3 s for the browser at most, then the picture plays without it.

### Measured, before → after (Apple M3, Chrome 158 headless on Metal, same scenarios)

| | Before | After |
| --- | --- | --- |
| Timeline pictures, four 8 s 60 fps clips | 1.2 s; 13 decoders, 2,482 frames decoded | 0.1 s; made as each clip was added, at one frame a second of video |
| Timeline pictures, two 4K 60 fps clips, turntable spinning | 3.2 s; 560 frames decoded | 0.1 to 0.6 s |
| Studio draws behind the open editor, turntable spinning | 47 a second | 0 (60 again after closing) |
| Playing, 1080p 60 fps clips, turntable spinning | 17 fps; frame gaps 50 ms median, 100 ms p95 | 60 fps; 16.7 and 16.8 ms |
| Playing, 4K 60 fps clips, turntable spinning | 29 fps; gaps 33 and 67 ms | 60 fps; 16.7 and 16.8 ms; no long tasks |
| Dragging the playhead, 4K (120 moves in 2 s) | settled after 21.6 s; 51 long tasks, 10.9 s; worst gap 2.3 s | settled 0.2 s after; no long tasks; worst gap 16.8 ms; 59 decoders (latest-wins) |
| Dragging the playhead, 1080p | 121 decoders; settled 0.6 s after | 121 decoders (each finishes before the next move); settled 26 ms after; 60 fps |
| Typing a 26-character title | 26 decoders, 424 frames decoded | 0 and 0 |
| Play before any click on the page | never started | plays |
| Export, 32 s at 1080p 60 fps with music | 15.3 s | 9.2 s (not changed; the machine was busier in the first run) |

Checked again afterwards: clicking the ruler (playhead, time code), S to split there, a one-second trim drag (in point exactly 1.000 s), drag to reorder, → to step a frame, export (330 frames, 11.000 s); pictures on every clip; no console errors.

### Not checked

- The "Pictures unavailable" fallback (no failure could be provoked).
- The owner's own browser and recordings.
- Clips longer than 16 s, and more than four clips at once.
- A drag at 4K still makes a decoder a seek (59 for one drag). One long-lived decoder would cut that; not done, since the page no longer stalls.

## Stage B as built (2026-12-03): a standard layout, and transitions, speed, filters, effects

The owner asked for the editor to look and work like standard editors ("so our own doesn't look too basic"), with effects and the rest, and sent a CapCut screenshot for the layout. The article sent with it could not be read (the site answers automated readers with a "verify you are human" page; not worked around). Evidence: `perf/editor-2026-12-02-apple-m3/stage-b-2026-12-03.txt` and the `stage-b-*.png` pictures.

### The layout (from the reference: structure only, no brand, logo or colours copied)

- **Top bar:** the video's facts (size, rate, length, sound), what is happening (export progress, notices), Open project, Save project, the export size, Export.
- **Left, the library** (`panels.tsx`), seven tabs, each one click to add or apply:
  - Media: the project's recordings, to add again.
  - Audio: the song.
  - Text: four presets (Title, Subtitle, Lower third, Headline).
  - Transitions: None, Cross-dissolve, Dip to black, Dip to white, Wipe, Slide, and "use this one at every cut".
  - Effects: Vignette, Blur, Film grain, Fade in, Fade out, Zoom in, Zoom out, Pan left, Pan right.
  - Filters: None, Vivid, Warm, Cool, Black & white, Vintage, Faded, each shown on the clip's own picture.
  - Adjust: brightness, contrast, saturation.
- **Centre, the player:** the frame outlined on a lighter surround (so an upright frame's shape shows), the time code, transport, and the frame's shape (Original, 16:9, 9:16, 1:1, 4:5).
- **Right, properties** of the selection, with exact values: a clip (times, order, duplicate, speed, fit or fill, colour, effect strengths, motion, fades, the transition in and its length), a title (text, typeface, size, position, colour, box, timing), the music, or the video itself.
- **Bottom:** a toolbar (undo, redo, split, duplicate, delete, add title, zoom) over labelled tracks (Text, Video, Music). Clips carry badges for what was done to them; every cut has a marker that opens its transition; overlapping titles get rows of their own.
- A library tile applies to the selected clip, or to the clip under the playhead when none is selected; a transition to the cut before the selected clip, or the cut nearest the playhead.

### The document, version 2 (`project.ts`)

- **Clips** gained `speed` (0.25 to 4), `fit` (contain or cover), `look`, `brightness`, `contrast`, `saturation` (−1 to 1), `vignette`, `blur`, `grain` (0 to 1), `motion`, `fadeIn`, `fadeOut` (0 to 2 s) and `transition` (kind and 0.2 to 2 s; never on the first clip).
- **Titles** gained `color` (five) and `box`. **The project** gained `frame`.
- **The timeline:** a clip lasts (out − in) ÷ speed. A transition overlaps a clip with the one before by its length, capped at half of either clip, so the video is that much shorter. `layersAt(t)` gives the one or two clips on screen and how far a transition has got.
- **New commands:** `clip` (a patch), `transition`, `transitionAll`, `frame`, `duplicateClip`; `addTitle` takes a preset. All clamp, land on frames, and change nothing when nothing changes.
- **A version 1 project is read and upgraded** (every new field at its "unchanged" value); version 2 writes and reads back byte for byte (tested).
- **Export size** (`exportSize`): full size, or 2160p, 1440p, 1080p, 720p by the short side, never larger than the edit.

### Drawing (`compose.ts`, still one function for preview and export, still no shaders)

- Each clip: black, the picture fitted (whole or filling), moved by its motion (at most 1.15×), through its filter, then its vignette (a radial gradient), grain (one seeded 128 px tile, moved by the frame's number, overlaid) and fades.
- **Looks and adjustments are the canvas's own CSS-style filters** (`ctx.filter`: `saturate`, `sepia`, `grayscale`, `hue-rotate`, `brightness`, `contrast`, `blur`). The blur is a share of the frame's height, so the preview and a 4K export blur alike (tested).
- **Transitions** mix two clips drawn the same way: cross-dissolve (the second at rising opacity), dips (the first, a colour, the second), wipe (the second through a growing clip rectangle), slide (both translated). Progress is eased.

### Preview and export

- **The player** keeps one decoder for each clip on screen (two during a transition), brings each up to now, then draws them together. The next clip's decoder is started 0.75 s early: starting it at the cut showed as a 0.2 s hitch.
- **Paused,** it keeps the frames last read (two during a transition), so a filter, slider or title change redraws without decoding.
- **The export** gives each clip one decoder pass over exactly the source times its output frames need, two clips at once during a transition.

### Checked in the browser (dev at 1440 × 900 at 2×; production)

- Through the editor's own controls: a cut's marker opened Transitions and Cross-dissolve was applied to that cut; Vintage, Vignette and Zoom in went on the selected clip; speed 2× and brightness came from the properties; a Lower third title was added and coloured amber; music added; the shape set to 9:16 (the summary read 1080 × 1920) and back.
- **The exported file** (1920 × 1080, 255 frames, 8.500 s, H.264 + AAC, decodes in full) shows, at the right times: the boxed amber title; both clips mixed halfway through the dissolve; the vintage look with the vignette; the picture larger at the end of the zoom than at its start. A 720p export of the same edit: 1280 × 720, the same frames.
- ⌘Z undid a run of slider changes as one step. After a reload the project was identical, byte for byte.
- **Production build:** record, duplicate, Slide at the cut, Warm, a Headline, 9:16, music, export (345 frames, 11.500 s, AAC), download; no request left the site. The editor's chunk is 90,713 bytes (29,449 gzipped), loaded when it opens.
- **Console,** by message type: no errors in any run.

### Measured (Apple M3, Chrome 158 headless on Metal)

| | Result |
| --- | --- |
| Playing 1080p 60 fps with each effect alone (look, vignette, grain, blur, zoom), first and second time | 60 fps, worst frame gap 16.8 ms, every one |
| Playing 1080p with every effect at once | 57.7 fps, worst gap 83 ms |
| Playing 4K 60 fps through a 1 s cross-dissolve, plain | 58.9 fps, worst gap 83 ms (217 ms before the early start) |
| Playing 4K 60 fps through the dissolve with looks, vignette, grain, zoom and blur, twice | 60 fps, worst gap 16.8 ms |
| Playing 4K 60 fps at 2× with effects | 58.3 fps |
| Changing a slider three times, paused | 1 decoder and 16 frames once (the frame under the playhead after playing), then none |
| Export, 8.5 s at 1080p with a transition, effects, a title and music | 1.4 s (1.1 s at 720p) |
| Export, 8 s at 4K 60 fps (480 frames) with a transition and effects | 15.9 s |

**Seen once, not reproduced:** one 4K run with every effect stalled for 1.8 s (no long task on the page); seven later runs of the same and harsher mixes held 60 fps. The cause was not found.

### Not built (and why)

- **Keyframes** (stage C), masks, motion tracking, green screen: the After Effects end; a stage of its own. *Keyframes, stickers and logos were built in stage C (2026-12-03).*
- **Stickers, overlays, the user's own pictures or videos:** the owner chose studio recordings only (PRD-008). *Pictures as logos were let in at the owner's request on 2026-12-03; videos are still studio recordings only.*
- **Stock music, AI tools, captions from speech:** licences, or a server (ADR-015 "Research").
- **More than one video or music track; free placement and rotation of a clip or a title.**

### Not checked

- Safari and Firefox: `ctx.filter` is what looks, adjustments and blur rest on, and it was run in Chrome only. Where a browser lacks it, a clip would draw without them, in the preview and the export alike.
- The owner's own browser; real mouse use of the new panels beyond the scripted clicks and drags; long edits; many clips with transitions.
- Wipe, the dips and Slide by eye in an exported file (Cross-dissolve was looked at; Slide was exported in production and not looked at frame by frame).
- Speed with music by ear.

## Stage C as built (2026-12-03): logos, stickers, keyframes, copy and paste

The owner asked for "logos and stickers and the keyframes next", and for copy, cut and paste "like the usual one". Answering PRD-008's open question 3, this lets the user's own **pictures** in, as overlays (logos). **Videos** on the timeline are still studio recordings only. Evidence: `perf/editor-2026-12-02-apple-m3/stage-c-2026-12-03.txt` and the `stage-c-*.png` pictures.

### The document, version 3 (`project.ts`)

- **`transform`** on every clip, title and overlay:
  - `x` and `y` (−1 to 1, a share of the frame from its centre), `scale` (0.05 to 5), `rotation` (−360° to 360°), `opacity` (0 to 1).
  - A clip's transform is applied on top of its fit and motion.
- **`keys`:** up to 40 keyframes per item. Each is a whole transform at a time `t`, eased `smooth` (smoothstep) or `linear` into the next.
  - **Key times:**
    - A **clip's** keys are in its **recording's** time, so trimming or a speed change keeps a keyframe on the picture it was set on.
    - A **title's** or **overlay's** keys are seconds from its start, so moving the item moves its animation with it.
  - **In use:**
    - Before the first keyframe and after the last, the item holds.
    - With no keyframes, a change sets the transform. Once there is one, a change at the playhead sets the keyframe there, or adds one ("auto-key", as in other editors).
    - Removing the last keyframe leaves the item as that keyframe had it. "Clear keyframes" keeps what shows at the playhead.
- **`overlays`** (up to 30), above the clips and below the titles:
  - a **logo**: an `image` media entry (the user's PNG, JPEG or WebP, by SHA-256). It starts at the top right and runs the rest of the video.
  - a **sticker**: one of 12 drawn in code (`stickers.ts`), in one of the five title colours. It lasts 2.5 s.
  - Each is timed like a title, with the same 0.25 s fades.
- **New commands:** `addOverlay`, `overlay`, `removeOverlay`, `transform`, `keyframe` (add or remove at the playhead), `keyEase`, `clearKeys`, `removeMany` and `paste`.
- **Upgrades:** version 1 and 2 projects are read and upgraded (identity transforms, no keys, no overlays). Version 3 reads back byte for byte, and so does a project file with a logo (tested).

### Pictures (RULES 28)

- **Checked before decoding:** a logo goes through `checkPicture` (sizes, then what the bytes say, then the dimensions) before it is decoded, and again every time it is read back (`media.ts`, `decodePicture`).
- **Opening a project file:** every logo in it is checked as a picture, and its size compared with the record, before any of the file is kept.
- **Decoded size:** at most 2048 px for the preview, and once per export at the frame's longest side, then closed.
- **Who may use what:** the Media tab and "Privacy and credits" say that a logo must be the user's to use (RULES 10). The stickers' words (NEW, SALE, LIMITED, PREMIUM, WOW!) are plain English, and no file is drawn from (a test reads `stickers.ts` for `drawImage`, `new Image`, `fetch` and `url(`).

### Working with it (`CanvasHandles.tsx`, `Timeline.tsx`, `panels.tsx`, `EditorDialog.tsx`)

- **On the picture:**
  - Click an item to select it.
  - Drag to move it. The corner handle sizes it, and the round handle turns it (Shift snaps to 15°).
  - Each drag is one undo step.
  - The handles use the boxes the preview last drew (`drawFrame` returns them), so what is grabbed is what is seen. They are hidden while playing.
- **Properties:** "Position and size" has sliders for the five fields, a diamond for a keyframe at the playhead, previous and next keyframe (these seek), Smooth or Linear, Reset and Clear keyframes. An Overlay track sits on the timeline, and every item with keyframes shows diamonds on its bar (click one to seek).
- **Selection:** Shift-, ⌘- or Ctrl-click adds to the selection, on the timeline or the picture. Delete removes everything selected in one step. Escape clears the selection, and closes the editor only when nothing is selected.
- **Copy, Cut, Paste:** ⌘C, ⌘X and ⌘V, or the toolbar.
  - Clips are pasted after the clip under the playhead.
  - Titles and overlays are pasted from the playhead, keeping their spacing.
  - What was pasted is selected.
  - A paste that would pass a limit is refused whole, with a notice.
- **Where the clipboard lives:** only in this page (`clipboard.ts`), never the system's, so nothing leaves the editor. It lasts while the page is open, also across projects. Its files are kept from storage clean-up, and checked to still be there before a paste.

### Found and fixed in the browser check

- **An item could not be grabbed at its first frame.** It is still faded out there, so it reported no box, and the click went to the clip under it, which then moved. Now titles and overlays report their box for their whole span (regression test).
- **Escape closed the editor** even with something selected, through the dialog's own Escape. The editor now hears Escape first while something is selected.

### Checked in the browser (dev, 1600 × 1000; production)

- Through the real file input and the editor's own tiles, handles, sliders, keys and buttons: the steps in the evidence file.
- **The exported file** (1080 × 1350, 330 frames) shows, at the right times:
  - the logo in its corner;
  - the star fading in, then moved and turned between its keyframes, then gone;
  - the pasted logo and star.
- **Reload:** the project was identical, byte for byte.
- **Production build:**
  - the development hook was absent;
  - a logo and a sticker were added;
  - a text file named `.png` was refused ("This is not a PNG, JPEG or WebP picture.");
  - no request left the site;
  - the editor's chunk is 130,070 bytes (40,469 gzipped; stage B's was 29,449), still loaded only when the editor opens.
- **Console,** by message type: no errors. The only warning was the studio's existing `THREE.Clock` deprecation.

### Measured (Apple M3, Chrome headed on Metal, a shared machine)

- **Playing a 4K 60 fps clip with a logo and four stickers, all six items moving on keyframes**, alternated three times with the same clip without them:
  - Both held 60 fps: the median gap was 16.7 ms in every run, and no gap was over 50 ms.
  - The worst gap was 50.0 ms with the overlays and 33.5 ms without.
- **Before the alternated runs, not alternated,** two of four runs with the overlays had long gaps (150 ms, and 117 ms with 7 over 50 ms). Another dev server and browser were using the machine, so these say little either way.
- **Export of the same 8 s at 4K (480 frames):** 9.3 to 24.4 s across five runs. Not alternated, and so not comparable with stage B's 15.9 s.

### Not built (and why)

- **The system clipboard** (pasting into another tab or app): it would put project data where other pages can read it, and a paste from outside would need its own checking. The page's own clipboard does what was asked.
- **Per-property keyframes, curves with handles, motion paths drawn on the picture, masks:** a stage of its own if wanted.
- **The user's own videos on the timeline:** still studio recordings only (PRD-008).
- **Animated sticker presets** (pop, bounce): keyframes do this by hand.

### Not checked

- Safari and Firefox.
- The owner's own browser and a real hand on the mouse (the drags were scripted).
- JPEG and WebP logos in the browser (only PNG; `checkPicture`'s own tests cover the formats).
- Saving and opening a project file with a logo through the UI (the round trip is unit-tested).
- Dragging a title on the picture (the same code as overlays, not driven).
- A keyframed clip, frame by frame, in an exported file.

## The editor as its own page, and a sharper editor (2026-12-03)

The owner asked for the editor to be "a full page on its own so it doesn't look like it is being rendered in a modal", made "as professional and as sharp" as After Effects, CapCut and other editors, with one uniform icon set (ADR-016). Evidence: `perf/editor-2026-12-02-apple-m3/page-2026-12-03.txt` and the `page-*.png` pictures.

### The page (`/studio/edit`)

- **Where the studio lives:** in the `/studio` layout (`app/studio/layout.tsx`, `components/StudioShell.tsx`), not in a page, so it stays mounted while the editor's page is in front.
  - It is hidden (`visibility: hidden`, the same size, so its canvas is not resized), `inert` and `aria-hidden`.
  - It rests as before: the turntable stops and, new, so does the photographer's idle.
  - On return it is the same studio, undo and all.
  - **Why not a page:** with Cache Components, a page that is left is hidden with React's Activity, and every effect's cleanup runs, as on unmount (`node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`). That would have torn down the renderer, the photographer and the listeners, then built them again.
- **Opening the address directly** does not start the studio; it starts the first time `/studio` is shown.
- **The recording goes over in memory** (`studio/edit/handoff.ts`): "Edit video…" leaves it, then `router.push`es to the page. The page reads it, checks it (`probeRecording`), adds it, and clears it only from the effect run that kept it, so an effect run twice cannot lose it. A reload loses a recording not yet taken, as closing the dialog did.
- **The editor's own page under Activity:**
  - Going back to the studio hides it; its effects are cleaned up (decoders closed, an export stopped).
  - Coming back runs them again from the project kept in the browser.
  - Logo thumbnails and waveforms are kept by `media.ts`, as the timeline pictures are, so they are still there when it is shown again.
- **Loading:** `EditorClient.tsx` loads `EditorPage.tsx` with `dynamic(…, { ssr: false })` (RULES 12), so the editor's code still loads only when the page opens (tested, and checked in production). *(2026-12-04: while it loads, the studio's loading screen shows; see "The editor's loading screen".)*
- **Leaving:** "Studio" in the title bar, or the browser's Back. Forward brings the editor back.

### The layout (structure from desktop editors; no brand, mark or colour of theirs)

- **Title bar:**
  - back to the studio;
  - the video's facts;
  - undo and redo;
  - Open and Save for the project file;
  - keyboard shortcuts;
  - Export, which opens a popover (file name, size, picture, length, format, sound; progress and Cancel; Download when done).
- **Panels:**
  - library | viewer | properties over the timeline, flat panels on a darker ground;
  - every gap is a splitter (drag, or arrow keys);
  - the sizes are this device's choice, kept in `localStorage` (`three-lab.studio.edit-layout.v1`, read strictly), never in the edit.
- **Library:** an icon rail, a header with the tab's action (Import logo, Add music), and picture tiles with an add badge. The Effects tiles show the clip's own picture with the effect roughly drawn over it.
- **Viewer:**
  - the frame on a near-black ground;
  - an hours:minutes:seconds:frames timecode;
  - start, frame back, play, frame on, end;
  - the frame's shape;
  - guides (thirds, and the action and title safe areas);
  - full screen.
- **Properties:**
  - collapsible sections, with Transform named as motion-graphics tools name it (Position X and Y, Scale, Rotation, Opacity);
  - keyframe previous, toggle and next in its header;
  - each number can be typed (Enter sets it, Escape puts it back), stepped with ↑ ↓ (Shift: ten), or scrubbed by dragging its label (Shift ten times, Alt a tenth), one undo step per drag;
  - choices as segmented controls; colours as swatches.
- **Timeline:**
  - a toolbar of icon buttons with tooltips and their keys, and a log zoom with ⌘-scroll and "fit";
  - a ruler drawn on a canvas, with major and minor marks and timecodes (to the frame when zoomed in);
  - track names with icons;
  - clips with a name strip and icon badges; transition markers with icons;
  - the music as a waveform on a decibel scale, shaped by its volume and fades, with the volume line;
  - a playhead with a head on the ruler;
  - it follows the playhead while playing.
- **Status bar:** what is happening (export progress, notices, errors), "Kept in this browser", "Nothing is uploaded", and the music-rights and Opus notes.
- **Look:**
  - Geist at 11 to 12 px and Geist Mono for numbers;
  - 1 px lines, 3 to 6 px radii;
  - one blue accent for what is selected and what acts; no blur or glass;
  - one tooltip layer for the page;
  - tokens in `globals.css` (`.ed-root`).
- **Keys:** Home and End are new.

### Found and fixed while checking

- **The waveform looked flat for a quiet song** on a linear scale; it is now drawn in decibels (−48 to 0 dB).
- **Resizing the panels would have started a decode on every move:** the picture is resized on screen at once and read again at its new size only 140 ms after resizing stops (RULES 28j).
- **A slider's width rule outweighed Tailwind's** (unlayered CSS beats `@layer utilities`); the rule was removed.

### Checked (dev and production; numbers in the evidence file)

- A real 6 s recording, made in the studio with the turntable on, went to the page with "Edit video…".
- Studio draws:
  - 8,200 in 2 s before;
  - 0 while the editor was in front;
  - 14,280 after Back;
  - 0 after Forward;
  - 13,600 after the Studio button;
  - the same canvas element throughout.
- The project came back byte for byte after Back and Forward, and the recording was not added twice.
- Opening the address directly did not start the studio.
- Scrub, typed values, splitters, export from the popover, Escape, tooltips and shortcuts all worked.
- 4K 60 fps with five keyed overlays: 60 fps three times, worst gap 33 ms.
- Production:
  - the editor's chunk (71 KB gzipped, from 40 KB) was not loaded until the page opened;
  - no development hook;
  - no request left the site.
- 1440 × 900 at 2× looked at.

### Not checked

- Safari and Firefox.
- The owner's own browser and hand.
- Full screen in a scripted browser.
- Screen-reader use of the new controls beyond their labels.
- Very long edits at high zoom (the ruler and strips lower their pixel ratio past 16,384 and 8,192 px).
- **Seen, and older than this change:** "GL_INVALID_VALUE: glGetProgramiv" warnings during a studio recording (also at commit f654607); not investigated.

## A modern editor (2026-12-03)

The owner found the page "too basic" and asked for "a more modern sleek minimal video editor user interface", sending a screenshot from their own browser. Evidence: `perf/editor-2026-12-02-apple-m3/modern-2026-12-03.txt` and the `modern-*.png` pictures.

### What the screenshot showed: a stylesheet that was not there

- The owner's dev server served an older `globals.css` that lacked the `.ed-root` block defining the editor's colours. The components' classes were there but pointed at undefined variables. So:
  - Export and Play were transparent (Play black on black);
  - every border fell back to white;
  - the type was the body's Arial.
- **Decision:** the editor's colours are set **inline on its root** from `components/edit/theme.ts`. The few styles Tailwind cannot write (slider parts, scrollbars, the tooltip, entrances, loading shimmer) are in a CSS module, `editor.module.css`, which loads with the editor (as the Next docs advise for component styles: `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md`).
- Nothing of the editor is left in `globals.css`.
- **Tested:** every `var(--ed-…)` used is set in `theme.ts`. **Checked in production:** with every stylesheet disabled, the colours stay.
- Restarting a dev server that was started while files were being copied makes it compile the current stylesheet.

### The design

- **Ground and panels:** a near-black ground (#08080a) with soft, rounded panels (14 px) separated by 8 px gutters, which are also the splitters (invisible until hovered).
  - The type is Geist at 12 to 13.5 px, with Geist Mono for numbers.
  - One violet accent (#7c6cff) marks what is selected, on or in progress; the one strong button (Export) is white.
  - Tracks keep their own colours: amber for text, pink for overlays, green for music.
- **Top bar:**
  - Studio, then the title, then a format chip (size, rate, length, sound);
  - "On this device" (its tooltip says where things are kept, that the browser may clear them, and that nothing is uploaded);
  - undo and redo;
  - a ⋯ menu (Open project, Save project, Keyboard shortcuts, Back to the studio);
  - Export, which shows its progress.
- **Library:**
  - its icon rail stands apart, at the far left;
  - picture tiles with an add badge on hover, and a tick and accent ring when chosen;
  - a duration chip on recordings;
  - shimmering placeholders while pictures are made;
  - dashed "add" tiles that say a file can be dropped there.
- **Viewer:** the frame on a dark stage with a soft shadow, a white Play button, frame timecode, shape, guides and full screen. The empty state invites a recording.
- **Properties:**
  - a header with the item's name;
  - **tabs** (a clip: Basic, Colour, Effects, Transition; a title: Text, Animate; a logo or sticker: Style or Picture, Animate; each kind remembers its tab);
  - groups in soft cards;
  - pill-shaped segmented choices;
  - number fields that can still be scrubbed, typed or stepped.
- **Timeline:**
  - **clips joined by a transition meet at a seam halfway through it**, with the marker on the seam; before, they overlapped on the screen (`clipSeams`, tested). Empty cuts show their "+" only on hover.
  - rounded blocks with name and duration strips and icon badges;
  - the waveform;
  - compact rows (28, 28, 60 and 44 px), so every track shows at the default height on a 964 px tall window.
- **New ways of working:**
  - a **right-click menu** on clips, titles, overlays and the music (Split, Duplicate, Transition, Copy, Cut, Paste, Delete);
  - **dropping files anywhere on the page**: logos and music, routed by `dropKind` (tested) and checked exactly as when they are chosen; recordings are refused with a reason;
  - **toasts** in place of the status bar (work in hand and errors stay until done; notices go after 9 s; an export's toast has Cancel, and a finished one Download);
  - "?" opens the shortcuts.

### Checked, measured, not checked

- Checked in dev at 1920 × 964 (the owner's window) and 1440 × 900 at 2×, from a real studio recording, and in production: see the evidence file.
- The editor's chunk is 77 KB gzipped (71 KB before), still loaded only on its page.
- **Not measured again:** 4K playback (no change to the player or drawing).
- **Not checked:** Safari and Firefox; the owner's own browser (their dev server should be restarted).

## The shake, shadcn/ui in the editor, and alignment (2026-12-03)

The owner reported that the view shook up and down while playing and at rest, that the Play icon was not centred, and asked for alignment across the editor and for shadcn/ui components to be used ("instead of building a component from scratch"). Evidence: `perf/editor-2026-12-02-apple-m3/shake-shadcn-alignment-2026-12-03.txt`.

### The shake: a tooltip in the layout

- **What it was.** With the pointer resting on a button, its tooltip appeared as an ordinary block, 19.5 px tall, at the bottom of the page. It squeezed everything above it; when it hid, the page dropped back. Clicking Play leaves the pointer on Play, so it showed while playing and at rest.
- **Why.** `next.config.ts` sends every `.css` file through the Tailwind loader as plain CSS. A CSS module is then not a module: `import css from "./editor.module.css"` gives an empty class map, and no class from it is ever applied. The tooltip, the sliders, the scrollbars and the toasts' entrances had no styles; only the tooltip showed as a fault.
- **Why it was missed.** The checks drove the editor with the keyboard and with scripted clicks, without leaving the pointer anywhere, and the sliders' default look was not noticed in the screenshots. The reproduction came from clicking Play with the mouse and measuring every frame.
- **Decision.**
  - The editor has no stylesheet of its own: no CSS modules anywhere under `src` (tested).
  - Everything that floats (tooltips, menus, popovers, the select's list, dialogs, toasts) is put in one layer inside the editor's root that is fixed and has no size, so nothing in it can take room in the layout (tested).
  - Checks of the editor now include the pointer resting on controls, with the layout measured on every frame.

### shadcn/ui in the editor

- **Used** (from `src/components/ui`, added with the shadcn CLI where missing): Button, Tooltip, Kbd, ToggleGroup (segmented choices), Tabs (the properties' tabs and the library's rail), Select, Slider (a new small size), Input, Card, Spinner, ScrollArea, Skeleton, Separator, Progress, Popover (export), DropdownMenu (the ⋯ menu), ContextMenu (the timeline), Dialog (shortcuts) and Sonner (toasts).
- **Built in the editor, because shadcn/ui has none:** the timeline, the handles on the picture, the scrub-by-dragging number field (over Input), colour swatches, and the splitters (pixel sizes, read strictly from this device's storage; shadcn's Resizable sizes in percentages and keeps its own storage).
- **Theme.** The editor's root carries the `dark` class and sets shadcn/ui's tokens inline, beside its own (`theme.ts`). Radix portals go to the container given by `components/ui/portal.tsx` (the editor's layer), else to the body as before.
- **Changes to the generated files:** `cn` from `@/lib/utils`; icons through `ui/icons.ts` (RULES 16a); Sonner without `next-themes`, pinned at 2.0.8 (MIT, `ASSETS.md`). *(2026-12-03, later the same day: at the owner's request the toasts are Sileo, not Sonner, which is removed; ADR-017. Sonner is no longer in the lists above.)*
- **A trap, tested:** a tooltip around a toggle overwrites the toggle's `data-state` (on/off) with its own (open/closed); the tooltip goes inside the toggle.
- **Cost:** the editor's chunk is 131 KB gzipped (77 KB before), still loaded only on its page.

### Alignment

- **The Play icon:** 17 px in a 40 px button left half a pixel on each side; on a 1× screen the glyph was drawn 0.44 px low and right, and an earlier 1 px nudge added to it. Now 18 px, no nudge.
- **The rule:** an icon and what holds it are both even (or both odd), line heights are whole pixels (the root's is 18 px, not 1.4), and timeline blocks start on whole pixels.
- **Audited in the page** (every selection, every library tab): no icon off its button's centre, no row item off its row's line, no icon on a fractional vertical position; panel edges line up. Left: a few icons that follow words sit on a fractional horizontal position.

## Previews, the playhead's grab, a steady picture, panels that fit (2026-12-03)

The owner asked for a grabbing cursor on the playhead, no flash when the shape changes, a preview of an effect or transition before playing the whole edit, and an Audio tab whose items fit the panel at any width. Evidence: `perf/editor-2026-12-03-previews/`.

### Previews (`studio/edit/preview.ts`, `components/edit/previews.tsx`, `Player.preview`)

- **Hovering a tile** in Effects, Filters or Transitions shows the change in the viewer, with a "Preview · …" badge. The edit is not changed and no undo step is taken. Leaving puts it away, with the playhead where it was.
  - A look (filter, vignette, blur, grain) is drawn on the playhead's frame when the playhead is on the clip, so the frames already read are drawn again and nothing is decoded. Otherwise it is drawn on the clip's middle.
  - A change that moves (a transition, zoom or pan, a fade) plays over the part it changes, silently, in a loop: 0.6 s either side of a transition, at most 6 s of a movement, a fade and 0.8 s after it (`previewPlan`, tested).
- **Clicking** makes the change as one step. A change that moves is then played once; a look moves the playhead onto its clip if it was elsewhere.
- **A preview starts 140 ms after the pointer settles**, so passing over tiles starts no decoder (RULES 28j). Playing (Space) puts a preview away first.
- **Loops:** the next round's decoders are opened 0.75 s before the seam. Opening them at the seam held the picture for 0.6 to 0.7 s every round at 4K; now the worst gap is 17.6 ms.
- **The tiles show the change on the user's clip**, drawn by the one `drawFrame` from the timeline's pictures (no decoding), filling the tile.
  - Transition tiles show the real transition between the clips either side of the cut.
  - A tile moves only while hovered, and holds still with "reduce motion".
  - The CSS approximations they replace are gone.

### The playhead

- Its head and its line can be taken hold of, through an 8 px zone around the line: a hand over them, a closed hand while dragging, anywhere on the timeline.
- It is held where it was taken (no jump).
- The ruler shows a pointer, not a text cursor.

### A steady picture

- `Player.resize(W, H)` replaces setting the canvas's size from the page. It sets the size, which clears the canvas, then at once draws again:
  - at rest, the frames held (at the new size and shape);
  - while playing, a copy of the canvas.
- Then the frames are read at the new size. A shape change or a moved splitter shows no blank frame (0 of 61 to 62 watched in production).

### Panels that fit

- Radix's ScrollArea wraps its content in an inline `display: table`, which grows with its widest line. A long song name pushed the Audio tab 587 px wide inside a 312 px panel, and `truncate` could not work.
- The shared `ui/scroll-area.tsx` now makes it a block (tested). Every library and properties tab was checked with long names at the narrowest, default and widest panel sizes: nothing spills.

### Not checked

- Safari and Firefox.
- The owner's own browser and hand.

## More presets: transitions, effects, filters, stickers (2026-12-03)

The owner asked for many more stickers, effects and transitions to choose from, after research. Evidence: `perf/editor-2026-12-03-presets/`.

### What was looked at, and what was taken

- Read on 2026-12-03, for which kinds of preset editors offer and how they group them (sources 20 to 23 below): CapCut's transition families, DaVinci Resolve's transition bins, and the names in the open gl-transitions collection.
- Only the ideas were taken: the kinds ("iris", "clock wipe", "barn doors", "pixelate", "light leak"…) and the habit of grouping them into families. These are general film and editing terms.
- No code, shader, picture, sticker artwork or preset file was copied or downloaded. Every preset here is drawn by this project's own code (RULES 3, 10, 39), so `ASSETS.md` has nothing to record.
- The stickers carry plain words only ("HOT", "BEST SELLER", "SHOP NOW"); none is a mark.

### What there is now

| | Before | Now | Families in the library |
| --- | --- | --- | --- |
| Transitions | 5 | 28 | Fades; Wipes; Pushes; Shapes; Movement and stylised |
| Effects | 9 | 21 | Light and lens; Film and retro; Movement; Fades |
| Filters | 7 | 19 | Clean; Warm; Cool; Black and white; Soft and film |
| Stickers | 12 | 50 | Shapes; Pointers and marks; Badges; Speech |

- **Transitions added:** blur dissolve; wipes left, up, down and diagonal; clock wipe; barn doors; blinds; bands; pushes right, up and down; slide over; iris open and close; diamond; star; heart; zoom; spin; pixelate; blocks; glitch.
- **Effects added:** soft glow, light leak, edge blur, cinema bars, dust and scratches, scan lines, colour split; and the movements pan up, pan down, handheld sway, pulse and shake.
- **Filters added:** punch, neon, golden hour, ember, rose, frost, teal, dusk, noir, sepia, matte, pastel.
- **Stickers added:** 18 shapes (bolt, flame, crown, gem, sun, moon…), 7 pointers and marks, 11 badges and 2 speech bubbles.
- Every one previews on hover and applies on click like the ones before it. Each effect that is an amount also has a slider in the clip's properties.

### How they are drawn (`studio/edit/compose.ts`, `stickers.ts`)

- **Still Canvas 2D, no shader** (RULES 26). Transitions are clip paths, moves, turns and alpha. Effects are the canvas's filters, gradients and blend modes (`screen`, `lighter`, `multiply`, `soft-light`).
- **Nothing random** (RULES 29). Dust, the glitch's strips and the blocks' order come from `mulberry32`, seeded by the frame's number or the transition's progress, so the same edit gives the same frames.
- **Every size is a share of the frame**, so an export matches the preview (tested for the filters; measured below for the rest).
- **Scratch canvases.** A glow, a colour split, edge blur, and the blur, pixelate and glitch transitions need the picture drawn aside first. `compose.ts` keeps a small pool of scratch canvases by use and size (at most 18; the least recently used are let go), so none is made per frame. They are released when the editor closes and after an export. An edit that uses none of these draws exactly as before.
- **A filter may add a wash:** one colour over the picture alone, with a blend mode that leaves black black, so the bars beside a fitted clip stay black.
- **Movements never show the picture's edge** and never enlarge past `MOTION_SCALE`, so frames are decoded no larger than before (tested in wide, tall and square frames). Sway, pulse and shake go by the seconds, not the clip's length, and use sines, not random numbers.

### The edit's document

- A clip gains seven amounts (`glow`, `leak`, `bars`, `scan`, `split`, `dust`, `focus`), each 0 to 1, with a reducer case, a range and a check in `validateProject` (tested).
- The project is now **version 4**. Versions 1 to 3 are upgraded when read, with the new amounts off (tested). A project file saved from now on is not read by an older build of the studio.
- The first two transitions keep their saved names (`wipe`, `slide`) and are shown as "Wipe right" and "Push left".

### Measured (Apple M3, Chrome on Metal; `perf/editor-2026-12-03-presets/`)

- **Playing 4K 60 fps clips in the viewer (846 × 476), two runs each:** p50 16.7 ms throughout.
  - With every effect on at once: no frame over 34 ms.
  - Through the blur, pixelate, glitch, spin, heart and blocks transitions: no frame over 34 ms on the second run. The first use of the blur dissolve held one frame for 117 ms, and blocks one for 50 ms.
  - These were measured before the last small change to the colour split, which removed a step; not re-measured.
- **The same 3 s edit exported at 3840 × 2160 and at 1280 × 720** (every effect, a glitch transition, four stickers): 4.0 s and 1.0 s to make. The 4K file scaled down against the 720p file: PSNR 34.5 dB average, 29.1 dB at worst; the dust, the glitch's strips and the stickers are in the same places (`export-4k-left-720p-right.jpg`).
- **Production build:** the editor's chunk is 141.8 KB gzipped (134.2 KB before). The presets worked through the real interface with the dev hook absent, and no request left the site.

### Found on the way

- A change that was clicked stopped playing as soon as the pointer left its tile. It now plays to its end; hovering another tile still takes over.
- The colour split left a one-pixel coloured line at the frame's edges; fixed (edge pixels now match the picture without the effect).

### Not checked

- Safari and Firefox.
- The owner's own browser and hand.
- 4K export time with the effects on a long edit (only a 3 s edit was exported).

## Stage D: timeline tools, layers and sound, title animation, templates, output (2026-12-03)

The owner listed what the editor still lacked: reverse, freeze frame, speed ramp, crop, markers and snapping to clip edges; a second video layer, a voice-over and more than one sound; animation presets for titles; stills, GIF and WebM; and templates. All of it is built here. Evidence: `perf/editor-2026-12-03-stage-d/`.

Three of these were non-goals in PRD-008 (recording a voice, more than one music track, GIF export). The owner asked for them, so they are goals now (PRD-008).

### The edit's document, version 5

| Added to | What | In the document |
| --- | --- | --- |
| A clip | Reverse | `reverse` |
| A clip | Freeze frame | `hold`: seconds; the clip is the one picture at `in` |
| A clip | Speed ramp | `ramp`: none, speed up, slow down, hero, surge |
| A clip | Crop | `cropL`, `cropT`, `cropR`, `cropB`: shares of the picture |
| A title | How it comes in and goes out | `animIn`, `animOut`: ten kinds |
| An overlay | A recording as a second video layer | `kind: "video"`, `in` |
| The project | Sounds beside the music | `sounds` |
| The project | Markers | `markers` |

- Each has a reducer case, a limit and a check in `validateProject` (tested). Versions 1 to 4 are upgraded when read. A project saved from now on is not read by an older build.
- **One function says what a clip shows when** (`clipSrc`), for the preview, the export, the timeline's pictures and the keyframes. Reverse, freeze and ramp are all in it.
- **A ramp keeps the clip's length.** Its average speed stays the clip's speed, so nothing else on the timeline moves. A ramped clip cannot be split or frozen (each part would ramp on its own); the editor says so.
- **A freeze frame** is made by one command: the clip is cut at the playhead and a still put in the cut. Its length is dragged like a trim.
- **A template** is one command (`applyTemplate`) and one undo step. It sets every clip's filter, effects, movement and transition, and adds its titles only when the edit has none. A template with a shape of its own makes clips fill it. It never changes cuts, speed, crop, overlays or sound. The eight templates are recipes of the editor's own things (`templates.ts`); none is taken from another editor.

### Playing and exporting

- **Reverse.** A decoder only runs forwards.
  - Preview: frames are read half a second at a time, the next half second while this one plays, and shown last first (`Frames.back`).
  - Export: frames are read six at a time in one forward pass (`backAt`), not one seek per frame.
- **A second video layer** is decoded like a clip, by its own stream. At most three in a project. Recordings have no sound, so it adds none.
- **Sound.** The music and every other sound are one list (`soundParts`), which the preview plays and the export mixes: the same code decides when each starts, how loud and how it fades. Nothing sounds past the end of the picture. Up to eight sounds beside the music.
- **A voice-over** is recorded by the browser from the microphone (`voice.ts`), up to two minutes. It is kept like a song the user brought and checked the same way before it is used. The edit plays silently while it is recorded, so the microphone does not hear it. Nothing is uploaded (tested: the file has no network call).
- **Output:**
  - MP4 as before.
  - WebM: VP9 (or VP8) with Opus, through Mediabunny.
  - GIF: written by this project's own code (`gif.ts`): a 256-colour table for each frame by median cut, a light ordered dither, LZW. No library. At most 30 seconds, 480p and 15 fps, and the editor says a GIF has no sound and is large.
  - PNG: the frame at the playhead.

### The timeline

- **Snapping** (the magnet, on by default; N turns it off; Alt lets one drag go freely). The playhead, a title, an overlay, a sound and the end of a clip stop at clip edges, at the ends of other items, at markers and at the playhead. A line shows where.
- **Markers:** M at the playhead puts one or takes it away; Shift with the arrow keys goes to the next or the last one; a double-click on a flag removes it.
- **Found while checking, and fixed:**
  - The "add a transition" button on each cut covered the middle of the trim handle beside it, so a press there did not trim. This was so for any clip with a neighbour, before this work. A selected clip's handles now sit above the buttons.
  - A marker's flag sat under the playhead's head once it was clicked, so it could not be double-clicked. Flags are now at the top of the ruler.
  - A change played once after a click went on playing when the playhead was moved or another change was made. Moving the playhead or making a change now puts it away.

### Measured (Apple M3, Chrome on Metal)

| | Result |
| --- | --- |
| A reversed clip in the viewer, six moments | The same pixels as the forward clip's mirrored frames (difference 0) |
| A freeze frame, three moments | The same pixels as the frame at the playhead (difference 0) |
| A ramped clip at 1.5 s | The same pixels as the forward frame the ramp says (difference 0) |
| Reversed export against the forward export played backwards | PSNR 48.4 dB (19.1 dB against it unreversed) |
| 4K 60 fps playing: forwards, reversed, ramped, across a freeze, with a video layer (two runs of each, twice) | p50 16.7 ms, p99 16.8 ms; at most one frame over 34 ms in 241 |
| 4K export of 4 s: forwards, reversed | 4.8 s, 5.0 s |
| A voice-over from a test microphone, placed at 1 s for 3.3 s, exported | Sound from 1.5 s to 4.2 s, silence before and after (the test microphone beeps from half a second in) |
| WebM, 12 s at 1280 × 720 with sound | VP9 and Opus, 12.02 s, made in 9.1 s (MP4: 3.5 s) |
| GIF, 13.2 s at 640 × 360, 12 fps | 158 frames, 17.5 MB, made in 4.9 s; reads back in ffmpeg at 12 fps |
| A GIF frame against the same frame of the WebM | PSNR 35.9 dB |
| Editor chunk, gzipped | 201.6 KB (178.1 KB before) |
| Production build | Freeze, marker, template and the GIF, WebM and PNG exports through the real interface; no dev hook; no request left the site |

The first 4K measuring run hung with no output and was stopped; two runs after it completed. The cause was not found.

### Not built, or not checked

- A still sequence (every frame as a PNG) is not built: one still at the playhead is.
- A sound shows as a plain block on the timeline, without its waveform.
- Crop is set by four fields, not by dragging on the picture.
- A voice-over was recorded from Chrome's test microphone only, not a real one, and nobody listened to it.
- Safari and Firefox; the owner's own browser and hand.
- Reverse in the properties was checked in development, not in the production run (the script missed the button).

## Sources (read on 2026-12-02; licences read in the files themselves; weak sources marked)

- **Editors considered:**
  - Remotion: [LICENSE.md](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md), [telemetry](https://www.remotion.dev/docs/telemetry), [web renderer](https://www.remotion.dev/docs/web-renderer).
  - [etro LICENSE](https://github.com/etro-js/etro) (GPL-3.0).
  - Twick: [LICENSE.md](https://github.com/ncounterspecialist/twick), [`@twick/timeline` dependencies](https://www.npmjs.com/package/@twick/timeline).
  - [Diffusion Studio core](https://github.com/diffusionstudio/core).
  - [Omniclip](https://github.com/omni-media/omniclip).
  - [VideoContext](https://github.com/bbc/VideoContext).
- **Mediabunny:** [guides](https://github.com/Vanilagy/mediabunny/tree/main/docs/guide) (converting media files, media sources, media sinks, supported formats), and the installed package's type definitions (1.66.5).
- **Audio:**
  - [MDN, WebCodecs codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection) (AAC and Opus support).
  - [MDN, OfflineAudioContext](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/OfflineAudioContext).
  - Opus in MP4 on Apple and Instagram, weak: [Apple discussions](https://discussions.apple.com/thread/254761042), [a fix guide](https://convertintomp4.com/blog/mp4-wont-play-quicktime-fix), [a Topaz forum post](https://community.topazlabs.com/t/instagram-videos-no-audio-mov/59962).
- **Storage:**
  - [MDN, storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).
  - WebKit: [updates to storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [the 7-day cap](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/).
- **Music rights and stock libraries:**
  - [Instagram, music in videos](https://help.instagram.com/629037417957828).
  - [Mixkit free music licence](https://mixkit.co/license/modal/musicFree/).
  - Pixabay content licence, weak (the page blocked fetching): [summary](https://pixabay.com/service/license-summary/).
  - [Incompetech licences](https://incompetech.com/music/royalty-free/licenses/).
  - [Freesound FAQ](https://freesound.org/help/faq/).
- **Fonts:** [Playfair Display OFL.txt](https://github.com/google/fonts/blob/main/ofl/playfairdisplay/OFL.txt), [Geist OFL.txt](https://github.com/google/fonts/blob/main/ofl/geist/OFL.txt), and Next's font docs (`node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md`).
- **Feature baselines:** [CapCut PC](https://www.capcut.com/resource/pc-professional-video-editor), [Clipchamp features](https://clipchamp.com/en/features/), [Canva video help](https://www.canva.com/help/creating-and-editing-videos/).

20. CapCut, "Free Video Transitions": https://www.capcut.com/tools/free-video-transitions (read 2026-12-03; the transition families it names. A marketing page; the app's own tabs may differ.)
21. CapCut, "Which CapCut Transitions Are Trending in 2026?": https://www.capcut.com/help/capcut-transitions (read 2026-12-03.)
22. gl-transitions, the open collection of GL transitions: https://github.com/gl-transitions/gl-transitions (read 2026-12-03 for the names of kinds only; none of its shaders was read into or copied into this project.)
23. Third-party DaVinci Resolve tutorials listing its transition bins (weak: not Blackmagic's manual, and they disagree on where two transitions sit): https://pixflow.net/blog/davinci-resolve-transitions/ and https://motionarray.com/learn/davinci-resolve/davinci-resolve-transitions-tutorial/ (read 2026-12-03.)

## Owner's changes of 2026-12-03: brass accent, one set of controls, "Clear data on this device"

- **The editor's accent is brass** (`#d9be75`, the landing page's and the viewfinder's), no longer violet (`edit/theme.ts`). Text on a filled accent is the near-black `--ed-on-accent`, never white (white on brass is 1.7:1). The title track moved from amber to a coral orange (`#f0834a`) so a selected clip's brass ring still shows against it. `--primary` (the white filled buttons and selected toggle pills) is unchanged.
- **The slider is stock shadcn/ui again** (radix-nova: a 4 px track, a 12 px thumb). It had drifted (a thick outlined track, a 20 px double-ringed thumb), which the owner saw as "not shadcn". The only additions are the accessible-name props on the thumb and the editor's compact `size="sm"`.
- **One set of controls.** The product dialog ("Your product") and its Relief part now use the same shadcn/ui slider, toggle group, checkbox, input, progress and button as the dock's cards (`components/StudioControls.tsx` holds the shared labelled slider and segmented row). No raw `<input type="range">`, checkbox or hand-made pill remains in them. The dialog stacks on a narrow window: picture, then settings.
- **Clear data on this device**, in the studio (the Share card) and in the editor (the header): `components/ClearDataDialog.tsx` over `components/ui/alert-dialog.tsx`, work in `studio/clearData.ts`. It lists what goes, says it cannot be undone and that nothing was ever sent to a server, focuses Cancel, and reloads when done. It removes only the studio's own keys (`OWN_PREFIXES`; a test covers every key the code writes), the IndexedDB database of brought products and the Journal, the editor's OPFS folder `studio-edit`, and the downloaded depth model. A part the browser will not release is named in an error, never claimed as cleared.
- **The Product card's tab bar** now grows to fit a second row (it was fixed at one row's height, so a long picture name's tab overlapped "From a picture…" and "Import 3D model…").

## The editor's loading screen (2026-12-04)

*Asked for by the owner: the editor's opening did not look like the rest of the studio, and should take after the studio's own. **Accepted by the owner 2026-12-04.***

- **Before:** two lines of grey text, "Opening the editor…": one on the editor's ground while its code arrived (`EditorClient`), one in the viewer while it opened its project (`EditorPage`).
- **Decision: one loading screen for the studio and the editor.** The studio's screen (README 1a "Front door") became a component of its own, `components/LoadingScreen.tsx`: the picture, the dark from the bottom right, the heading, the steps, the bar, "Everything stays on this device", and the fade. It draws what it is given. `StudioBoot` gives it the studio's steps as before (nothing about the studio's opening changed); `components/edit/EditorBoot.tsx` gives it the editor's. A change to how loading looks is now made once.
- **The editor's steps are its real stages** (`studio/edit/boot.ts`, RULES 33: no timer, no percentage): *Opening the editor* (its code, reported by `EditorClient`'s `dynamic` fallback), *Opening your project* (the store in this browser and the kept project; it reads *Adding your recording* while a recording the studio handed over is checked and added), *Loading titles and sound* (the titles' fonts, the sound format). `EditorPage` reports each from the run of its opening effect that is still wanted, then `ready`. `ready` is final: the effect runs again each time the page is shown and must not bring the screen back.
- **One element from the server's first paint** until the editor is ready, drawn by `EditorClient` over the editor (fixed, above the editor's floating layer), so nothing flashes between the code arriving and the project opening.
- **The picture** is the first frame of the studio's own turntable clip (`PICTURES.clipPoster`, already in `public/landing`, ASSETS.md "Landing page pictures"): what the editor is for. Never a picture of the room (RULES 5).
- **Loading only when opened still holds** (RULES 28j): `EditorClient` imports `next/dynamic` and `EditorBoot`; `EditorBoot` imports React, the shared screen, the pictures' list and `edit/boot.ts`, which imports nothing (tested). `theme.ts` is no longer needed before the editor's code.
- **Checked** (headless Chromium, 1440 x 900, development server, 2026-12-04): `/studio/edit` opened directly, with the code held back so step 1 could be seen, and with "Reduce motion"; the steps advance in order, the screen fades and leaves the page, the editor is as before under it; `/studio`'s own loading screen is unchanged. No console errors.
- **Not checked:** arriving from the studio with a recording ("Adding your recording" on screen; it needs a real GPU to record), a production build, and a real slow connection.
