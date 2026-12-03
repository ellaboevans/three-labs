/**
 * How the editor writes times (ADR-015 "A sharper editor"): lengths as people say them, and
 * positions on the timeline as editors write them, to the frame. Plain functions, unit-tested.
 */

/** A length, as people say it: 0:04.5. */
export const formatTime = (t: number) => {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

/** A time on the timeline in hours, minutes, seconds and frames (00:00:04:15), rounded to the nearest frame. */
export function timecode(t: number, fps: number): string {
  const r = Math.max(1, Math.round(fps));
  const f = Math.max(0, Math.round(t * r));
  const ff = f % r, s = Math.floor(f / r);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(ff)}`;
}

/**
 * The ruler's spacing at `pps` pixels a second: a labelled mark at least 96 px apart, smaller marks
 * between (never closer than 6 px), and whether the labels need frames (marks under a second apart).
 */
export function rulerSteps(pps: number, fps: number): { major: number; minor: number; frames: boolean } {
  const f = 1 / fps;
  const options: [number, number][] = [
    [f, f], [2 * f, f], [5 * f, f], [10 * f, 2 * f], [0.5, 0.1], [1, 0.2], [2, 0.5], [5, 1], [10, 2], [15, 5], [30, 5], [60, 10], [120, 30], [300, 60],
  ];
  const [major, minor] = options.find(([m]) => m * pps >= 96) ?? [600, 120];
  return { major, minor: minor * pps >= 6 ? minor : major, frames: major < 1 };
}
