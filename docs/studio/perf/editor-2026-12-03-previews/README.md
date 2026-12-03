# Editor: previews, the playhead's grab, a steady picture, panels that fit (2026-12-03)

Apple M3, Chrome (DevTools driver) on Metal, 1920 × 964 at 1× (the owner's window) and 1440 × 900 at 2×.
ADR-015 "Previews, the playhead's grab, a steady picture, panels that fit".

## Reproduced before fixing

- **Shape change flash:** the preview watched frame by frame: blank in 4, 2, 2 and 2 frames after Original → 16:9 → 9:16 → 1:1 → Original
  (setting a canvas's size clears it; the picture came back only after the frames were decoded at the new size).
- **Audio tab:** the scroll area's content box was `display: table`, 587 px wide in a 312 px panel (and in the widest, 560 px),
  so the long song name could not truncate.
- **Playhead:** the cursor over its head was `text` (the head ignored the pointer; the ruler under it had `cursor-text`).

## After

| | Result |
| --- | --- |
| Shape changes (dev, 4 changes; production, 3 through the real Select) | 0 blank frames |
| Audio tab, long song name, at 248, 312 and 560 px | content `block`, as wide as the panel; nothing scrolls sideways |
| Every library tab and every properties tab, long names, three widths (60 views) | nothing visible past a panel's edge (the sliders' invisible grab areas reach 4 px past their tracks: not visible, no scrolling) |
| Cursor over the playhead's head / its line in the tracks / the ruler | grab / grab / pointer; grabbing while dragging, wherever the pointer goes |
| Taking hold of the head 3 px from its centre | no jump (3.000 s at press) |
| Hover Vignette | nothing for 140 ms; then "Preview · Vignette", corners darker, undo unchanged; left: the picture back exactly (same hash) |
| Hover Zoom in | loops over the clip; playhead back to 2.0 s after |
| Hover Cross-dissolve | loops 0.6 s either side of the transition; its tile shows 8 different pictures in one 2.2 s round |
| Click Cross-dissolve | one undo step; played once; playhead back to 2.0 s |
| A quick pass over six tiles (40 ms each) | no preview started |
| Space while looking | plays the edit itself (the look put away first) |
| 4K 60 fps, playing through a transition, 3 runs | p50 16.7 ms; worst 99.9 ms in the first (the song's first decode), 17.7 and 33.4 after |
| 4K 60 fps, a transition preview looping, 2 runs | before the fix, 617 to 700 ms at each loop seam; after, worst 17.6 ms |
| Production | the dev hook absent; the four fixes as above; no request leaves the site |

Console by type: none from the editor (the measuring script's own pixel reads warned about `willReadFrequently`).

Editor chunk 134,177 bytes gzipped (130,742 before).

Not checked: Safari and Firefox; the owner's own browser and hand.

**The disk:** 136 MB were free when a 4K run failed to store its clips (`QuotaExceededError`). This work's own leftovers
(screen-capture frames from the shake investigation and two throwaway browser profiles, about 650 MB) were removed;
the rest of the 202 GB in use is not from this work.
