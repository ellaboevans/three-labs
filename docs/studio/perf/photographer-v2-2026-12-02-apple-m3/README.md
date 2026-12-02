# Photographer v2 adopted — evidence (2026-12-02, Apple M3)

ADR-005 "Photographer v2 adopted", PRD-002 "Photographer v2 adopted: results".

| File | How |
| --- | --- |
| `perf-crew-v1-a.json`, `perf-crew-v2-a.json`, `perf-crew-v1-b.json`, `perf-crew-v2-b.json` | `node scripts/perf.mjs --url "http://localhost:3171/studio?crew=<v1\|v2>" --scenes walk,set,shoot,gallery --pass vsync --no-ablations --tier medium --idle --headless --duration 5000`, in that order, minutes apart, with the screens' preview fix in both. Noir |

Also measured in the browser through development hooks (not saved as files): his idle ticks per second (`__crewV2.stats().idleTicks`) near and in view, looking away, from 18 m and with "Reduce motion"; foot slip and wrist error over light moves (`__crewV2.stats()`); the screens' preview compared with a fresh draw after a move (`__preview`); the v1 fallback with his file blocked (Chrome's `Network.setBlockedURLs`); console messages by type and every request outside this site.

Chrome headless on ANGLE Metal, a real GPU. Frame times sit at the display's 16.7 ms throughout and do not separate v1 from v2; the counters are exact.
