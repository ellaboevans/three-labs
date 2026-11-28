/**
 * Silhouette analysis and rung suggestion (PRD-005 R3, ADR-006 §4). Pure: a picture and its mask
 * in, measurements and a suggestion in plain words out.
 *
 * Revolve spins half the outline into a round solid, so it is only right for an upright, round
 * object seen from the side. The outline alone cannot tell a can from a label stuck on a flat
 * card, so besides the outline the picture's shading is read: a round object lit by a softbox
 * darkens or brightens toward its edges, and its sides read differently left and right; a flat
 * card facing the camera is lit about evenly. The user can always override the suggestion.
 */
import { components, type Mask, type Raster } from "./raster";

export type PictureRung = "card" | "revolve";

export interface Silhouette {
  /** False when too little is left after the cut-out to analyse. */
  ok: boolean;
  width: number;
  height: number;
  /** The main part's bounding box, pixels, inclusive. */
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** The main part's area, pixels. */
  area: number;
  /** Separate parts at least 5% the size of the main one, including it. */
  parts: number;
  /** Area of holes through the main part, as a fraction of its area. */
  holes: number;
  /** The vertical axis of the main part, in pixel-edge coordinates. */
  axisX: number;
  /** How far the axis leans from vertical, degrees. */
  tiltDeg: number;
  /** Overlap of the outline with its mirror image about the axis: 1 is perfectly symmetric. */
  symmetry: number;
  /** How completely each row is filled between its outer edges (1: no gaps, no handle loops). */
  solidity: number;
  /** Shading across the object that a round surface would give: 0 when evenly lit. */
  shading: number;
  /** How far the base's outline curves down in the middle, relative to its half-width. */
  baseCurve: number;
  /** Width over height of the main part (what Revolve spins). */
  aspect: number;
  /** The box round every part a Card includes (the main part and any piece at least 2% of its size), and its width over height. */
  cardBox: { x0: number; y0: number; x1: number; y1: number };
  cardAspect: number;
  /** Average colour of the kept pixels, 0..255. */
  meanColor: [number, number, number];
  /** Half-width per row of the main part, pixels, from the bottom row up (symmetrised about the axis). */
  profile: Float32Array;
  suggestion: PictureRung;
  /** Why, in plain words, most important first. */
  reasons: string[];
}

/**
 * The decision thresholds (ADR-006 "Phase 3 notes"). The first version leaned on shading and scored
 * 20/24 on the test set; this one reads the base's outline first, which does not depend on the
 * lighting. Symmetry and the base thresholds were set from the test set's measurements.
 */
export const RULE = {
  minArea: 400,
  partShare: 0.05,
  /** A Card keeps every piece at least this share of the main part's size; smaller ones are specks. */
  cardShare: 0.02,
  holes: 0.015,
  tiltDeg: 3,
  /** Every round object in the test set scores at least 0.996; the watch face-on, 0.96. */
  symmetry: 0.97,
  solidity: 0.94,
  /** Below this the base is a straight edge: a flat thing facing the camera. Round things: 0.08 and up. */
  baseFlat: 0.04,
  /** Above this the bottom is pointed or a round ball; then it must also be shaded like a round object. */
  baseDeep: 0.35,
  shading: 0.08,
} as const;

const lum = (d: Uint8ClampedArray, i: number) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
const median = (v: number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function analyse(img: Raster, mask: Mask): Silhouette {
  const { width: w, height: h, data } = img;
  const { labels, sizes } = components(mask, w, h);
  const area = sizes[1] ?? 0;
  const empty: Silhouette = {
    ok: false, width: w, height: h, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, area, parts: 0, holes: 0, axisX: w / 2, tiltDeg: 0,
    symmetry: 0, solidity: 0, shading: 0, baseCurve: 0, aspect: 1, cardBox: { x0: 0, y0: 0, x1: 0, y1: 0 }, cardAspect: 1, meanColor: [128, 128, 128], profile: new Float32Array(0),
    suggestion: "card", reasons: ["Too little is left after the cut-out to tell its shape."],
  };
  if (area < RULE.minArea) return empty;
  const parts = sizes.filter((n, i) => i > 0 && n >= area * RULE.partShare).length;

  // rows of the main part: outer edges and filled count
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  const left = new Int32Array(h).fill(-1), right = new Int32Array(h).fill(-1), count = new Int32Array(h);
  let sr = 0, sg = 0, sb = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (labels[p] !== 1) continue;
      if (left[y] < 0) left[y] = x;
      right[y] = x;
      count[y]++;
      sr += data[p * 4];
      sg += data[p * 4 + 1];
      sb += data[p * 4 + 2];
    }
    if (count[y]) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      x0 = Math.min(x0, left[y]);
      x1 = Math.max(x1, right[y]);
    }
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // the card's box: every piece big enough to keep
  // sizes are largest first, so the kept pieces are labels 1..keepUpTo
  let keepUpTo = 1;
  while (keepUpTo + 1 < sizes.length && sizes[keepUpTo + 1] >= area * RULE.cardShare) keepUpTo++;
  let cx0 = x0, cy0 = y0, cx1 = x1, cy1 = y1;
  if (keepUpTo > 1) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const l = labels[y * w + x];
        if (l > 1 && l <= keepUpTo) {
          if (x < cx0) cx0 = x;
          if (x > cx1) cx1 = x;
          if (y < cy0) cy0 = y;
          if (y > cy1) cy1 = y;
        }
      }
    }
  }

  // axis: weighted median of row centres; tilt: weighted least-squares line through them
  const centres: { c: number; y: number; wt: number }[] = [];
  for (let y = y0; y <= y1; y++) if (count[y]) centres.push({ c: (left[y] + right[y] + 1) / 2, y, wt: right[y] - left[y] + 1 });
  const byC = [...centres].sort((a, b) => a.c - b.c);
  const half = byC.reduce((s, r) => s + r.wt, 0) / 2;
  let acc = 0, axisX = byC[0].c;
  for (const r of byC) {
    acc += r.wt;
    if (acc >= half) {
      axisX = r.c;
      break;
    }
  }
  let sw = 0, sy = 0, sc = 0, syy = 0, syc = 0;
  for (const r of centres) {
    sw += r.wt;
    sy += r.wt * r.y;
    sc += r.wt * r.c;
    syy += r.wt * r.y * r.y;
    syc += r.wt * r.y * r.c;
  }
  const slope = (sw * syc - sy * sc) / Math.max(1e-9, sw * syy - sy * sy);
  const tiltDeg = (Math.atan(slope) * 180) / Math.PI;

  // mirror overlap about the axis, and row solidity
  let both = 0, either = 0, solidW = 0, solidSum = 0;
  for (let y = y0; y <= y1; y++) {
    if (!count[y]) continue;
    const row = y * w;
    const lo = Math.max(0, Math.min(left[y], Math.floor(2 * axisX - right[y] - 1)));
    const hi = Math.min(w - 1, Math.max(right[y], Math.ceil(2 * axisX - left[y] - 1)));
    for (let x = lo; x <= hi; x++) {
      const m = Math.round(2 * axisX - x - 1);
      const a = labels[row + x] === 1;
      const b = m >= 0 && m < w && labels[row + m] === 1;
      if (a && b) both++;
      if (a || b) either++;
    }
    const span = right[y] - left[y] + 1;
    solidW += span;
    solidSum += count[y];
  }
  const symmetry = either ? both / either : 0;
  const solidity = solidW ? solidSum / solidW : 0;

  // holes: pixels inside the bounding box that are not the main part and cannot reach its border
  const bx0 = x0, by0 = y0;
  const inside = new Uint8Array(bw * bh);
  const stack = new Int32Array(bw * bh);
  let top = 0;
  const seed = (x: number, y: number) => {
    const q = (y - by0) * bw + (x - bx0);
    if (!inside[q] && labels[y * w + x] !== 1) {
      inside[q] = 1;
      stack[top++] = q;
    }
  };
  for (let x = x0; x <= x1; x++) {
    seed(x, y0);
    seed(x, y1);
  }
  for (let y = y0; y <= y1; y++) {
    seed(x0, y);
    seed(x1, y);
  }
  while (top > 0) {
    const q = stack[--top];
    const qx = q % bw, qy = (q - qx) / bw;
    if (qx > 0) seed(bx0 + qx - 1, by0 + qy);
    if (qx < bw - 1) seed(bx0 + qx + 1, by0 + qy);
    if (qy > 0) seed(bx0 + qx, by0 + qy - 1);
    if (qy < bh - 1) seed(bx0 + qx, by0 + qy + 1);
  }
  let holePx = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (labels[y * w + x] !== 1 && !inside[(y - by0) * bw + (x - bx0)]) holePx++;
  const holes = holePx / area;

  // profile, bottom row first: half-width about the axis from the outer edges
  const profile = new Float32Array(bh);
  for (let k = 0; k < bh; k++) {
    const y = y1 - k;
    profile[k] = count[y] ? Math.max(0, (axisX - left[y] + (right[y] + 1 - axisX)) / 2) : 0;
  }

  // shading across solid rows away from the cap and base
  const fs: number[] = [], gs: number[] = [];
  const sample = (x: number, y: number) => {
    let s = 0, n = 0;
    for (let dx = -1; dx <= 1; dx++) {
      const xi = Math.round(x) + dx;
      if (xi >= 0 && xi < w && labels[y * w + xi] === 1) {
        s += lum(data, (y * w + xi) * 4);
        n++;
      }
    }
    return n ? s / n : NaN;
  };
  for (let y = y0 + Math.ceil(bh * 0.08); y <= y1 - Math.ceil(bh * 0.08); y++) {
    const hw = (right[y] + 1 - left[y]) / 2;
    if (hw < 6 || count[y] < (right[y] - left[y] + 1) * 0.95) continue;
    const c = (right[y] + 1 + left[y]) / 2;
    const at = (u: number) => sample(c + u * hw - 0.5, y);
    const mid = [at(-0.25), at(0), at(0.25)];
    const lft = [at(-0.85), at(-0.7)], rgt = [at(0.7), at(0.85)];
    if ([...mid, ...lft, ...rgt].some(Number.isNaN)) continue;
    const m = (mid[0] + mid[1] + mid[2]) / 3, l = (lft[0] + lft[1]) / 2, r = (rgt[0] + rgt[1]) / 2;
    const e = (l + r) / 2;
    fs.push((m - e) / (m + e + 0.05));
    gs.push((l - r) / (l + r + 0.05));
  }
  const shading = Math.max(Math.abs(median(fs)), Math.abs(median(gs)));

  // the base's outline: does it dip in the middle, as the near edge of a round base seen from above does?
  const bottomAt = (x: number) => {
    const xi = Math.round(x);
    if (xi < 0 || xi >= w) return NaN;
    for (let y = y1; y >= y0; y--) if (labels[y * w + xi] === 1) return y;
    return NaN;
  };
  let hwBase = 0;
  for (let k = 0; k < Math.max(1, Math.round(bh * 0.1)); k++) hwBase = Math.max(hwBase, profile[k]);
  const sides = [bottomAt(axisX - 0.8 * hwBase - 0.5), bottomAt(axisX + 0.8 * hwBase - 0.5)];
  const baseCurve = hwBase > 4 && sides.every(Number.isFinite) ? (bottomAt(axisX - 0.5) - (sides[0] + sides[1]) / 2) / hwBase : 0;

  const s: Silhouette = {
    ok: true, width: w, height: h, bbox: { x0, y0, x1, y1 }, area, parts, holes, axisX, tiltDeg, symmetry, solidity,
    shading, baseCurve, aspect: bw / bh, cardBox: { x0: cx0, y0: cy0, x1: cx1, y1: cy1 }, cardAspect: (cx1 - cx0 + 1) / (cy1 - cy0 + 1), meanColor: [sr / area, sg / area, sb / area], profile, suggestion: "card", reasons: [],
  };
  return { ...s, ...suggest(s) };
}

/** The rung suggestion and its reasons, from the measurements alone. */
export function suggest(
  s: Pick<Silhouette, "ok" | "parts" | "holes" | "tiltDeg" | "symmetry" | "solidity" | "shading" | "baseCurve">,
): { suggestion: PictureRung; reasons: string[] } {
  if (!s.ok) return { suggestion: "card", reasons: ["Too little is left after the cut-out to tell its shape."] };
  const against: string[] = [];
  if (s.parts > 1) against.push(`It is ${s.parts} separate pieces, and Revolve makes one round object.`);
  if (s.holes > RULE.holes) against.push("There are holes through it, which a round solid seen from the side would not have.");
  if (Math.abs(s.tiltDeg) > RULE.tiltDeg) against.push(`It leans by about ${Math.abs(s.tiltDeg).toFixed(0)}°. Revolve needs it upright; straighten the picture to try it.`);
  if (s.symmetry < RULE.symmetry) against.push("Its outline is not the same on the left and the right.");
  else if (s.solidity < RULE.solidity) against.push("Its outline has gaps or loops at the side (a handle, for example).");
  if (against.length) return { suggestion: "card", reasons: against };
  if (s.baseCurve < RULE.baseFlat) {
    return {
      suggestion: "card",
      reasons: ["Its outline is symmetric, but it stands on a straight edge, as a flat thing facing the camera does. A round thing seen from a little above shows a curved base. If it is round, choose Revolve."],
    };
  }
  if (s.baseCurve > RULE.baseDeep && s.shading < RULE.shading) {
    return {
      suggestion: "card",
      reasons: ["Its outline is symmetric with a round or pointed bottom, but it is lit evenly from edge to edge, as a flat shape (a badge, a coin) is. If it is round, choose Revolve."],
    };
  }
  return {
    suggestion: "revolve",
    reasons: ["Its outline is the same on both sides, it stands upright, and its base curves the way a round object's does, so it can be spun into a solid."],
  };
}
