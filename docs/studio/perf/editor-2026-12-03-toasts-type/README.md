# Toasts (Sileo) and the typeface (Geist), 2026-12-03

Apple M3, Chrome (DevTools driver) on Metal, 1600 × 1000 and 1920 × 964 at 1×. ADR-017.

## Pictures

| File | What it shows |
| --- | --- |
| `toasts-every-kind.jpg` | Each variant in the editor, open: success, info, warning; error, export running (open), export running (pill); video saved, video ready, export failed; export cancelled, (empty), success as a pill |
| `toasts-loading-and-stacked.jpg` | The loading pill; a notice above it |
| `toasts-real-export.jpg` | From a real export and a refused file: (a notice fading), exporting at 65%; a song given as a logo; the video made |
| `production-toast.jpg` | The production build: "Video ready" after a real export |
| `typefaces-geist-inter-dmsans-plex-manrope.jpg` | The Lighting card in Geist, Inter, DM Sans, IBM Plex Sans and Manrope, in that order (the four alternatives in a test browser only) |
| `entry-before-arial.jpg`, `entry-after-geist.jpg` | The entry screen |
| `studio-before-arial.jpg`, `studio-after-geist.jpg` | The studio (after: with the Camera card open) |

## Measured

| | Result |
| --- | --- |
| Reduce motion asked for, before the wrapper's fix | The toast moved as with motion allowed: its height changed over 550 ms (20 values), its opacity over 384 ms |
| Reduce motion, after | The pill and opacity change in one step; the height in 4 steps over 182 ms (the pill, then the card 150 ms later) |
| The page while a toast shows, pointer resting on Export (97 frames) | Top 0, scroll 0, height 1000 throughout |
| An export's toast while it runs | 12 different progress readings seen; the toast and its title drawn again 0 times |
| 4K 60 fps playing, no toast, 3 runs | p50 16.7 ms; p99 16.8; over 34 ms: 0, 0, 0 of 241 |
| 4K 60 fps playing, toasts over it, 3 runs (alternated) | p50 16.7 ms; p99 33.3; over 34 ms: 0, 2, 1 of about 238; worst 50 ms |
| Fit, Geist: entry, both views, every dock card (16 views) | Nothing cut off or past its card |
| Fit, Arial, the same 16 views (for comparison) | The same |
| Production: typeface on the entry screen, the studio, the editor | Geist, Geist, Geist; font files from the site itself |
| Production: Sileo's stylesheet in the studio | Absent (it is in the editor's chunk only) |
| Production: ⌘C with nothing selected; with a clip; a song as a logo; Dismiss; export, Cancel in the toast; export, made | info; success; error with the reason; gone; "Export cancelled"; "Video ready" with Download |
| Editor chunk, gzipped | 178,075 bytes (141,837 before) |
| Requests leaving the site, development and production | None |

Console by type: none from the app in the runs kept (one exception came from the measuring script passing nothing to a development-only hook; the hook now takes it).

Not checked: Safari and Firefox; the owner's own browser; the studio's dialogs and the Daylight mood in Geist; a screen reader.
