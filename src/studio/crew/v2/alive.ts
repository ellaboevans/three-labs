/**
 * What keeps the photographer alive at rest (PRD-004 R10, R12; ADR-005 "Photographer v2 adopted"):
 * when his idle may run, and when he blinks. Plain functions, no three.js or DOM, so they are
 * unit-tested (crewV2.test.ts).
 *
 * The idle is his breathing and weight shift, authored by the owner (8 s loop). It costs a frame of
 * the whole studio each time it moves, so it runs at a low rate and only when someone could see it
 * (RULES 23 as amended): in Studio view, on screen, near, the tab in front, and not with "Reduce
 * motion". Otherwise he holds still and the canvas stays idle, as before.
 *
 * Blinks follow a fixed, seeded schedule on his own clock, so the same moment always looks the same
 * (RULES 29): every 2.4 to 5.6 s, a fifth of a second each.
 */
import { mulberry32 } from "../../../dataviz/rng";

/** Frames a second while only the idle moves. */
export const IDLE_HZ = 12;
/** Beyond this distance from the camera he does not breathe (metres). */
export const IDLE_MAX_DISTANCE = 12;

export interface IdleScene {
  /** Drawn at all: Studio view, not first person. */
  visible: boolean;
  /** A job is running: frames are coming anyway. */
  busy: boolean;
  reducedMotion: boolean;
  /** The page is hidden (another tab, minimised). */
  pageHidden: boolean;
  /** Camera to his chest, metres. */
  distance: number;
  /** His bounds touch the view. */
  inView: boolean;
}

/** May the idle move this tick? */
export function idleMayRun(s: IdleScene): boolean {
  return s.visible && !s.busy && !s.reducedMotion && !s.pageHidden && s.inView && s.distance <= IDLE_MAX_DISTANCE;
}

/** One blink: eyes close, stay a moment, open (seconds). */
export const BLINK = { close: 0.07, hold: 0.04, open: 0.09 } as const;
const BLINK_LEN = BLINK.close + BLINK.hold + BLINK.open;
/** The schedule: 64 gaps, then it repeats. */
const GAPS = (() => {
  const rnd = mulberry32(1877);
  const out: number[] = [];
  let t = 1.2;
  for (let i = 0; i < 64; i++) {
    out.push(t);
    t += 2.4 + rnd() * 3.2;
  }
  return { starts: out, period: t };
})();

/** How closed the eyes are at time `t` on his clock: 0 open, 1 shut. */
export function blinkAt(t: number): number {
  if (!Number.isFinite(t) || t < 0) return 0;
  const u = t % GAPS.period;
  // the last blink that started at or before u
  let lo = 0, hi = GAPS.starts.length - 1;
  if (u < GAPS.starts[0]) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (GAPS.starts[mid] <= u) lo = mid;
    else hi = mid - 1;
  }
  const d = u - GAPS.starts[lo];
  if (d >= BLINK_LEN) return 0;
  if (d < BLINK.close) return d / BLINK.close;
  if (d < BLINK.close + BLINK.hold) return 1;
  return 1 - (d - BLINK.close - BLINK.hold) / BLINK.open;
}

/** The schedule's first blink starts and its length, for the tests. */
export const BLINK_SCHEDULE = { first: GAPS.starts.slice(0, 8), period: GAPS.period, length: BLINK_LEN };
