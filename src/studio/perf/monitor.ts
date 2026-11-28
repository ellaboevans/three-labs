/**
 * Live frame statistics, shared between the in-canvas probe (which writes them)
 * and the DOM overlay (which reads them a few times a second). Development only.
 */

const RING = 120;

export const live = {
  /** Interval between frames, most recent RING frames. */
  frameMs: new Float32Array(RING),
  head: 0,
  filled: 0,
  /** Main-thread time spent inside the last frame (scene updates plus submitting draw calls). */
  cpuMs: 0,
  /** Totals for the last frame across every pass (shadow, transmission, mirror, post). */
  calls: 0,
  triangles: 0,
  textures: 0,
  geometries: 0,
  programs: 0,
  renderer: "",
};

export function pushFrame(ms: number) {
  live.frameMs[live.head] = ms;
  live.head = (live.head + 1) % RING;
  if (live.filled < RING) live.filled++;
}

export function percentile(sorted: ArrayLike<number>, n: number, p: number) {
  if (n === 0) return 0;
  const i = (n - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Chrome-only, and coarse unless Chrome runs with --enable-precise-memory-info. */
export function jsHeapMB(): number | null {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return mem ? mem.usedJSHeapSize / 1048576 : null;
}
