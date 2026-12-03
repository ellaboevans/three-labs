# PRD-008: The video editor (cut recordings together, add music and titles, export)

Status: **Proposed.** Asked for by the owner on 2026-12-02: "something that has something like CapCut features or After Effects features … to edit the videos, to cut the videos, to add music … but it lives in the browser", keeping the recording as it is and making editing an option. The owner read the research and recommendations the same day and said "Let's go with your recommendations asap!":
- build it on the studio's own base;
- in stages;
- no music shipped with the studio (users bring their own);
- only studio recordings on the timeline;
- Opus sound where the browser cannot make AAC, labelled;
- two free OFL fonts for titles.

How it is built: ADR-015. Stages A, B and C are built (see "Built" at the end), and the owner accepted them on 2026-12-03 and asked for them to be committed.

## Problem

A turntable video (PRD-007) comes out of the studio as one take. To post it, people cut it, join several takes, add music and a title, and today they need another app for that. The owner wants that last step inside the studio, so a video can be finished before it is exported.

## Who it is for

The same people as the recordings: someone shooting a product in the browser, who wants a finished clip to post or send.

## What it does (each stage ships alone)

| Stage | What | Ships |
| --- | --- | --- |
| **A. Essentials** (CapCut's basics) | A timeline of studio recordings: trim, split, delete, reorder. One music track: volume, fade in and out, where the song starts. Titles: text, serif or sans, three sizes, three positions, timed. Undo and redo. A preview that plays with the music. Export to MP4 (H.264, AAC sound). The project kept in the browser between visits, and in a project file on request | **Built 2026-12-02** |
| **B. A standard editor** | A standard layout (library, player, properties, labelled tracks). Transitions (cross-dissolve, dips to black and white, wipe, slide); speed; filters; brightness, contrast, saturation; effects (vignette, blur, grain, fades, zoom, pan); the frame's shape (16:9, 9:16, 1:1, 4:5); fit or fill; duplicate; title presets, colours and a box; export sizes | **Built 2026-12-03** |
| **C. Closer to After Effects** | Keyframed position, size, turn and opacity on clips, titles and overlays; logos (the user's own pictures) and stickers drawn in code on an overlay track; moving, sizing and turning on the picture; selecting several; copy, cut and paste | **Built 2026-12-03** |
| **D. Timeline tools, layers, output, templates** | Reverse, freeze frame, speed ramp, crop, markers, snapping; a second video layer; a voice-over and other sounds beside the music; title animations; WebM, GIF and a still; templates | **Built 2026-12-03** |

## Requirements (stage A)

- **E1. Optional.** The recording (PRD-007) is unchanged. "Edit video…" after a recording, or "Open the editor" in the Video dialog, opens the editor (since 2026-12-03 its own page, `/studio/edit`); nothing else changes if it is never opened.
- **E2. Studio recordings only.** A clip comes from a recording made in this studio. Each one is checked before it is used: an MP4 with H.264, at most 4096 pixels a side, 10 minutes and 400 MB.
- **E3. Cutting.**
  - Trim a clip by dragging its edges, or by typing its start and end.
  - Split the clip at the playhead (S).
  - Delete a clip (Delete).
  - Reorder clips by dragging, or with Earlier and Later.
  - Every change lands on a whole frame, no clip is shorter than 0.2 s, and the edit is at most 10 minutes and 60 clips.
- **E4. Music.**
  - One song the user brings: MP3, M4A (AAC), WAV and FLAC work everywhere; Ogg where the browser reads it.
  - At most 60 MB and 10 minutes. Its size is checked before it is read, then that the browser can decode it.
  - Volume, fade in and fade out (up to 10 s), and where in the song to start. The music runs the length of the edit.
  - The preview and the export use the same volume curve.
- **E5. Titles.**
  - Up to 20, each up to 80 characters, timed on the timeline, fading in and out over a quarter of a second.
  - Serif (Playfair Display) or sans (Geist), small, medium or large, at the top, middle or bottom.
  - The preview draws them exactly as the export does.
- **E6. Undo.** Every change is one step, up to 100, with ⌘Z and ⇧⌘Z (Ctrl on Windows). A run of quick changes to the same control (a slider, a text box) is one step. The studio's own undo is not touched while the editor is open.
- **E7. Preview.** Plays the edit with its music in real time. It may skip a frame the decoder is late with; the export never does. Space plays and pauses, ← and → step a frame, and clicking or dragging the ruler moves the playhead.
- **E8. Export.**
  - **Frames:** every frame of the edit, at the first clip's size and frame rate, with the other shapes fitted inside it whole on black.
  - **File:** MP4 with H.264 picture, plus AAC sound when there is music, or Opus where the browser cannot make AAC, said in the dialog and the file's summary.
  - **Saving:** to a file the user picks (Chrome, Edge), kept only if it finishes, or offered as a download. It can be cancelled, and nothing is kept then.
  - **Name:** `studio-edit-<W>x<H>-<fps>fps-<seconds>s.mp4`.
- **E9. On this device only** (RULES 2). Clips, music and the exported video are never uploaded.
  - Clips and songs are kept in the browser's private file storage, the project in its local storage, both read back strictly.
  - A project file holds the edit and every clip and song in one file. Opening one checks every byte against its record.
- **E10. Honest.**
  - The dialog says where things are kept, and that the browser may clear them.
  - It says that platforms may mute or claim music the user has no rights to, and that crediting the artist is not permission.
  - It says what sound the export will have.
  - "Privacy and credits" says the same, and credits the fonts.
- **E11. Sandbox** (RULES 8). Never scored, never required by a brief, nothing locked behind it.
- **E12. Cost.** Nothing of the editor loads until it is opened. The live studio's budgets (PRD-002) are unchanged: the editor uses no WebGL.

## Non-goals

- **AI features** (auto-cut, captions, voices): they need models or a server.
- **Motion tracking, masks, green screen:** much work for little gain on studio footage.
- **Stock music:** Pixabay, YouTube Audio Library, Mixkit and Uppbeat forbid redistributing tracks inside an app, or are unclear.
- **The user's own videos** on the timeline: the owner chose studio recordings only. *(Photos: since 2026-12-03 the user's own pictures may be added as logos on the overlay track, at the owner's request, checked like product pictures; never as clips.)*
- ~~Recording a voice; more than one music track; GIF export.~~ *The owner asked for all three on 2026-12-03; they are built (stage D).*
- **Phones.**

## Success measures

- A 7 to 11 s edit of two recordings with music and a title exports in a few seconds on the M3 (measured: 0.9 to 1.3 s).
- What plays in the preview is what the file shows (same drawing code; checked by eye).
- A project survives a reload, and a saved project file opens to the same edit (checked: byte for byte).
- Damaged or wrong files are refused with a reason, and the project is left as it was (checked).

## Open questions for the owner

1. ~~Stage B: which first, transitions or speed and zoom?~~ Both built, 2026-12-03.
2. Should the editor be reachable from Studio view as well (today: the Video dialog, in Camera view)?
3. ~~Stage C (keyframes), and the user's own pictures for logos and stickers: wanted?~~ Yes ("let's try logos and stickers and the keyframes next", 2026-12-03); built.

## Built

**Stage D, 2026-12-03, awaiting the owner's acceptance.**
- Timeline: reverse, freeze frame, speed ramp, crop, markers, snapping to clip edges.
- Layers and sound: a recording over the picture; a voice-over recorded here; up to eight sounds beside the music.
- Titles: ten ways in and out.
- Output: WebM, GIF and a still, beside MP4.
- Templates: eight, each applied in one step.
- Details, measurements and what was not built: ADR-015 "Stage D".

**Toasts and type, 2026-12-03, awaiting the owner's acceptance.**
- The editor's messages are Sileo toasts, the package the owner chose: a pill that opens into a card, one variant for each kind of message, a short title and a detail.
- An export's toast shows its progress and can cancel it; a made video's can download it.
- The whole app, not only the editor, is now set in Geist.
- Details: ADR-017.

**More presets, 2026-12-03, awaiting the owner's acceptance.**
- 28 transitions (5 before), 21 effects (9), 19 filters (7) and 50 stickers (12), in families in the library.
- All drawn in code; nothing copied or downloaded.
- Each previews on hover and applies on click; each effect amount has a slider in the properties.
- Details: ADR-015 "More presets".

**Previews, the playhead's grab, a steady picture, panels that fit, 2026-12-03, awaiting the owner's acceptance.**
- Hovering an effect, filter or transition shows it in the viewer before it is made: moving ones play the part they change, in a loop. Clicking makes it and plays it once.
- The tiles show each change on the user's own clip.
- The playhead takes a grab cursor.
- Changing the shape no longer flashes.
- The Audio tab, and every other panel, fits its width.
- Details: ADR-015.

**The shake fixed, shadcn/ui throughout, alignment, 2026-12-03, awaiting the owner's acceptance.**
- The shake was a tooltip taking room in the page each time it showed; everything that floats now sits in a layer that cannot.
- The editor's controls are the app's shadcn/ui components.
- The Play icon and every other icon sit on whole pixels, centred.
- Details: ADR-015 "The shake, shadcn/ui in the editor, and alignment".

**A modern editor, 2026-12-03, awaiting the owner's acceptance.** The owner asked for a more modern, sleek, minimal editor.
- Their screenshot showed a stale stylesheet, not the design: the colours now live on the editor itself, so that cannot happen again.
- New design: soft rounded panels; a ⋯ menu; tabbed properties in cards; clips meeting at their transitions; a right-click menu; files dropped anywhere; toasts.
- Details: ADR-015 "A modern editor".

**Its own page, a sharper editor, one icon set, 2026-12-03, awaiting the owner's acceptance.** The owner asked for a full page instead of a dialog, a look as sharp as desktop editors, and uniform icons from one library.
- The editor is `/studio/edit`; the studio waits behind it, mounted and resting, and is as it was on return.
- It is laid out as desktop editors are: resizable panels, a timecode to the frame, scrubbable numbers, a drawn ruler, a waveform for the music, an export popover and a status bar.
- Every icon in the app is now Phosphor (ADR-016).
- Details: ADR-015 "The editor as its own page".

**Stage C, 2026-12-03, accepted by the owner (2026-12-03).** Asked for by the owner: "logos and stickers and the keyframes next", and copy, cut and paste "like the usual one".
- **Built:**
  - logos (the user's PNG, JPEG or WebP, checked before they are decoded);
  - 12 stickers drawn in code;
  - keyframes on every clip, title and overlay (smooth or linear, auto-keying, diamonds on the timeline);
  - handles on the picture to move, size and turn (Shift snaps the turn);
  - selecting several items with Shift- or ⌘-click;
  - ⌘C, ⌘X and ⌘V, and toolbar buttons.
- **The clipboard** is the page's own and never the system's: nothing leaves the editor.
- **Checked:** in dev and production, and in the exported frames. At 4K 60 fps with five keyed overlays the preview holds 60 fps, alternated with the same clip without them.
- **Details and what was not checked:** ADR-015 "Stage C as built".

**Stage B, 2026-12-03, accepted by the owner (2026-12-03).** The owner asked for a standard editor's layout and its effects, with a CapCut screenshot as the reference. Built: the layout above and every item in the stage B row. What was checked, measured and left out: ADR-015 "Stage B as built". Not built: a second video or logo layer (it needs the user's own pictures, which the owner left out), keyframes (stage C).

**Performance pass, 2026-12-03** (the owner's report: blank timeline pictures, and slow). The studio now rests behind the open editor; timeline pictures cost a frame each and are never left blank; dragging the playhead and typing no longer pile up decoding; 4K plays at 60 fps. Numbers: ADR-015 "Performance pass".

**Stage A, 2026-12-02, accepted by the owner (2026-12-03).** Details, measurements and what was not checked: ADR-015 "Stage A as built"; evidence `perf/editor-2026-12-02-apple-m3/`.

| | Status |
| --- | --- |
| E1 optional | Met: "Edit video…" and "Open the editor" in the Video dialog; the recording is unchanged |
| E2 recordings | Met: checked on the way in (format, codec, size, length); a project file's media are checked by hash |
| E3 cutting | Met: drag-trim (1.0 s exactly in the browser check), split (S), delete (Delete), drag-reorder, Earlier and Later; limits tested |
| E4 music | Met: MP3 added, volume set, fades heard in the file (RMS rises over 1 s, falls over 2 s); random bytes posing as MP3 refused |
| E5 titles | Met: drawn in Playfair Display in the preview and the file, at its times |
| E6 undo | Met: undo and redo of reorders; the studio's setup unchanged by ⌘Z in the editor (checked) |
| E7 preview | Met: plays and pauses with the music; 1.33 s of playback in 1.6 s of wall time on first play (song decoding first) |
| E8 export | Met: 210 frames in 0.86 s, 330 in 1.28 s, AAC; cancel kept nothing. Opus path not tried (Chrome makes AAC) |
| E9 on this device | Met: no request leaves the site (dev and production); the project survived a reload byte for byte; the saved file opened byte for byte; a tampered file refused |
| E10 honest | Met: the dialog's notes and "Privacy and credits" |
| E11 sandbox | Met: never scored |
| E12 cost | Met: editor code 17 KB gzipped, loaded only when opened; the serif font only when the editor opens |
