# Video editor, stage A: evidence (2026-12-02, Apple M3)

PRD-008, ADR-015 "Stage A as built". Apple M3 MacBook, Chrome 158 headless on ANGLE Metal, through the editor's own buttons, keys and mouse over the DevTools protocol; files checked with ffprobe and ffmpeg 8.

| File | What |
| --- | --- |
| `browser-steps.txt` | Every step's result in five runs: e1 (the whole flow, first run; the script's ids were wrong after a split, see ADR-015), e2 (the whole flow, ids looked up; cancel; export), e3 (reload and the project file), e4 (bad files refused), prod (the production build) |
| `ffprobe.txt` | The three exported edits: streams, sizes, frames, durations |
| `export-frames-0.2-1.5-4.0-6.0s.png` | e2's export at 0.2, 1.5, 4.0 and 6.0 s: before the title, the title (Playfair Display), after it, and the 16:9 recording fitted into the 4:5 frame |
| `editor-music-selected.png`, `editor-title-selected.png` | The editor with the music, then a title, selected |
| `editor-refused-tampered-project.png` | A project file with one byte changed, refused |
| `stage-c-2026-12-03.txt` | Stage C (logos, stickers, keyframes, copy and paste): every browser step's result, the production run, and the 4K playback alternated with and without overlays |
| `stage-c-sticker-keyed-turned.png` | A sticker selected on the picture (turned 105°, with its size and turn handles), between two keyframes; diamonds on its bar |
| `stage-c-export-frames-1.05-2.0-3.4-6.6-7.6s.png` | The stage C export: the star fading in, moved and turned, gone; the pasted logo and star; the logo in its corner throughout |
| `stage-c-production-fake-picture-refused.png` | Production: a text file named `.png` refused as a logo |

Scratch measurements before building (ADR-015 "Measured"): decoding, seeking, thumbnails, a trim, storage, and a 7 s edit with a crossfade, a title and music, made in a page outside the studio from earlier recordings.
