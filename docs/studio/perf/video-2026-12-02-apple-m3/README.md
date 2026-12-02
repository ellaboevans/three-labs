# Video, stage 1 (turntable): evidence (2026-12-02, Apple M3)

ADR-014 "Stage 1 as built"; PRD-007. Apple M3 MacBook, Chrome 158, headless on ANGLE Metal (a real GPU), load average 3–5 unless stated. Recordings were made through the dialog itself (clicking Video…, the options and Record), driven over the DevTools protocol; files were pulled out of the page and checked with ffprobe and ffmpeg 8.

| File | What |
| --- | --- |
| `ffprobe.txt` | Codec, level, size, frame rate, frame count, duration and colour tags of six recordings: Noir 1080p30 (first run), the watch at 2160p30 written to a file, Daylight 1080p60, the two determinism runs, and the one downloaded from the production build |
| `determinism-d1.framemd5`, `determinism-d2.framemd5` | Every decoded frame's MD5 for two recordings of the same setup, one after the other: 179 of 180 identical; the last differs in 55 of 2,073,600 pixels by at most 2 levels (its packet is one byte longer: the hardware encoder's last packet) |
| `turntable-1080p-frames-0-45-90-179.png` | Frames 0, 45, 90 and 179 of a 180-frame turn: a quarter, a half, and one step short of the start |
| `viewfinder-vs-frame0-noir.png`, `viewfinder-vs-frame0-daylight.png` | The viewfinder (screenshot of its box, with its grid and labels) beside the video's first frame, in each mood: the same framing |
| `watch-2160p-frames-0-45-90-135.png` | The watch at 2160 × 2700, a quarter turn apart, High tier (the mirror on) |
| `dialog-recording.png`, `dialog-done-production.png` | The dialog while recording, and done in the production build |

Measured in the page through development hooks, not saved as files: GPU memory before, during (sampled every 200 ms) and after each recording (the WebGL allocation ledger, `scripts/perf-glmem.js`); frames drawn per second at rest afterwards; which script files loaded at each step; every request outside this site (none); console messages by type (no errors; one warning, three.js's own `THREE.Clock` deprecation, present without video too).

Measured in scratch pages outside the studio, before it was built (ADR-014 "Measured"): encoder support and speed, `readPixels` cost, the colour round trip, Mediabunny's automatic codec level at 4K60.
