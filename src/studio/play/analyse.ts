/**
 * The frame analyser (PRD-003 "Scoring from the rendered frame", ADR-010).
 *
 * Pure functions on pixels: no React, three.js or DOM, so every metric is unit-tested on fixed
 * reference images (analyse.test.ts). The input is a small copy of the captured picture (about
 * 512 px on its long side) and two masks the studio renders with an ID pass when it captures:
 * where the product is, and where its label (or a watch's dial) faces the camera.
 *
 * Every metric gives a score from 0 to 100 and at least one sentence a photographer would say,
 * with the number behind it. Nothing here is random and nothing depends on the time, so the same
 * pixels always give the same review (RULES 29).
 *
 * Brightness here is the sRGB value of a pixel as it is shown (0 to 255), weighted for the eye
 * (0.2126 R + 0.7152 G + 0.0722 B). "Burnt out" means a channel at 250 or more; "pure black" a
 * brightness of 8 or less.
 */

/* ------------------------------------------------------------------ */
/* Inputs and outputs                                                   */
/* ------------------------------------------------------------------ */

export interface Shot {
  w: number;
  h: number;
  /** RGBA, sRGB, as captured (after tone mapping and the film grain). */
  rgba: Uint8ClampedArray | Uint8Array;
  /** 1 where the product is seen, 0 elsewhere. */
  subject: Uint8Array;
  /** 1 where the label (or a watch's dial) faces the camera; null when the product has none. */
  label: Uint8Array | null;
}

/** What the scene document says about the setup, for the constraints and for concrete tips. */
export interface SetupFacts {
  /** Lights switched on with some power. */
  lightsOn: number;
  /** Those lights' colour temperature (kelvin) and power. */
  lights: { temp: number; intensity: number }[];
  /** The product on the turntable: "bottle", "watch", "ring", "import" or "picture". */
  product: string;
  /** The viewfinder's aspect, for example "4:5". */
  aspect: string;
}

export const METRIC_KEYS = ["exposure", "label", "edgeLight", "separation", "composition", "colour", "technical", "constraints"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export type Tone = "dark" | "balanced" | "bright";
export type Temperature = "warm" | "neutral" | "cool" | "any";
export type BackgroundTone = "dark" | "light" | "any";

/** What a brief asks of each metric. A metric that is absent is not scored. */
export interface Goals {
  exposure?: { tone: Tone; weight: number };
  label?: { weight: number };
  edgeLight?: { weight: number };
  separation?: { weight: number };
  composition?: { fill: [number, number]; allowCrop: boolean; weight: number };
  colour?: { temperature: Temperature; background: BackgroundTone; weight: number };
  technical?: { focus: "label" | "product"; weight: number };
  constraints?: { maxLights: number | null; product: string; aspect: string | null; weight: number };
}

export interface MetricResult {
  key: MetricKey;
  label: string;
  /** 0 to 100, a whole number. */
  score: number;
  weight: number;
  /** Plain sentences; the first is the headline. Never empty. */
  reasons: string[];
  /** The one thing to try next, or null when there is nothing to fix. */
  tip: string | null;
  /** The measurements behind the score, for tests and the dev tools. */
  measured: Record<string, number>;
}

export interface Review {
  /** Weighted mean of the scored metrics, 0 to 100. */
  overall: number;
  /** 1 to 5. Never 0: there is no failing a brief (RULES 8). */
  stars: 1 | 2 | 3 | 4 | 5;
  /** One line: the stars in words and the most useful tip. */
  summary: string;
  metrics: MetricResult[];
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  exposure: "Exposure",
  label: "Label",
  edgeLight: "Edge light",
  separation: "Separation",
  composition: "Composition",
  colour: "Colour",
  technical: "Focus and noise",
  constraints: "Brief",
};

/* ------------------------------------------------------------------ */
/* Thresholds (calibrated on the reference images; see ADR-010)        */
/* ------------------------------------------------------------------ */

export const T = {
  clip: 250,
  black: 8,
  /** Share of the product that may be burnt out before it counts: specular highlights are fine. */
  clipAllowed: 0.03,
  tone: {
    dark: { band: [10, 95] as [number, number], crushAllowed: 0.6, words: "low-key" },
    balanced: { band: [50, 165] as [number, number], crushAllowed: 0.12, words: "balanced" },
    bright: { band: [105, 230] as [number, number], crushAllowed: 0.03, words: "high-key" },
  },
  /**
   * The label: contrast is the spread between its darkest and lightest printing; sharpness the
   * steepest steps in brightness inside it (the 99th percentile of neighbour-to-neighbour
   * differences), which does not depend on the size of the letters. Turned away: the label covers
   * less than `turnedAway` of the product.
   */
  label: { contrastLo: 45, contrastHi: 120, sharpLo: 60, sharpHi: 95, glareAllowed: 0.06, darkP95: 95, smallShare: 0.012, turnedAway: 0.15 },
  /**
   * An edge line: within `band` (of the product's width) of its outline, something at least `min`
   * bright and `rise` brighter than the strip just inside it (label included). A line, then, not a
   * product that is bright all over; and a light reflected in glass, which sits a little inside the
   * outline, counts. A side "has" an edge line when lines run along `side` of its height.
   */
  edge: { rise: 70, min: 180, band: 0.08, side: 0.2, full: 0.4 },
  /** Outline is "clear" where inside and outside differ by this much (brightness, or half the colour distance). */
  separation: { diff: 22, lo: 0.3, hi: 0.85 },
  composition: { tightMargin: 0.03, centreSlack: 0.12 },
  /** Light colour, kelvin (power-weighted, averaged in mireds): warm at or below, cool at or above. */
  colour: { warmK: 4300, neutralK: [4800, 6600] as [number, number], coolK: 7000, darkBg: 50, lightBg: 170 },
  /** Outline width in pixels at the analysis size (the median along it): crisp at or under `sharp`, soft at or over `soft`. */
  focus: { sharp: 2.0, soft: 3.5, minContrast: 30 },
  noise: { allowed: 3.5 },
  /** Fewer product pixels than this and nothing can be judged. */
  minSubject: 400,
} as const;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const round = (v: number) => Math.round(v);

/** Brightness of every pixel, 0 to 255. */
export function lumaOf(s: Pick<Shot, "w" | "h" | "rgba">): Float32Array {
  const n = s.w * s.h;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.2126 * s.rgba[i * 4] + 0.7152 * s.rgba[i * 4 + 1] + 0.0722 * s.rgba[i * 4 + 2];
  return y;
}

/** The value at `q` (0 to 1) of a list, by sorting a copy. */
function quantile(values: ArrayLike<number>, q: number): number {
  if (values.length === 0) return 0;
  const s = Float64Array.from(values as ArrayLike<number>).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}

/** Area-average a picture to a smaller size. Deterministic; used by the studio before analysing. */
export function downsample(src: Uint8ClampedArray | Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw, fy = sh / dh;
  for (let dy = 0; dy < dh; dy++) {
    const y0 = dy * fy, y1 = (dy + 1) * fy;
    for (let dx = 0; dx < dw; dx++) {
      const x0 = dx * fx, x1 = (dx + 1) * fx;
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let sy = Math.floor(y0); sy < Math.min(sh, Math.ceil(y1)); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.min(sw, Math.ceil(x1)); sx++) {
          const wgt = wy * (Math.min(x1, sx + 1) - Math.max(x0, sx));
          const i = (sy * sw + sx) * 4;
          r += src[i] * wgt;
          g += src[i + 1] * wgt;
          b += src[i + 2] * wgt;
          a += src[i + 3] * wgt;
          wsum += wgt;
        }
      }
      const o = (dy * dw + dx) * 4;
      out[o] = r / wsum;
      out[o + 1] = g / wsum;
      out[o + 2] = b / wsum;
      out[o + 3] = a / wsum;
    }
  }
  return out;
}

/** Mask pixels with all four neighbours also in the mask. */
function erode(m: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(m.length);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (m[i] && m[i - 1] && m[i + 1] && m[i - w] && m[i + w]) out[i] = 1;
    }
  return out;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  count: number;
  cx: number;
  cy: number;
}
function boxOf(m: Uint8Array, w: number, h: number): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (m[y * w + x]) {
        count++;
        sx += x;
        sy += y;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return count ? { x0, y0, x1, y1, count, cx: sx / count, cy: sy / count } : null;
}

/** Where a set of pixels sits on the product, in words: "near the top", "on the left side", "all over". */
function whereOnProduct(points: { x: number; y: number }[], b: Box): string {
  if (points.length === 0) return "";
  const grid = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const bw = Math.max(1, b.x1 - b.x0 + 1), bh = Math.max(1, b.y1 - b.y0 + 1);
  for (const p of points) {
    const col = Math.min(2, Math.floor(((p.x - b.x0) / bw) * 3));
    const row = Math.min(2, Math.floor(((p.y - b.y0) / bh) * 3));
    grid[row * 3 + col]++;
  }
  const rows = [grid[0] + grid[1] + grid[2], grid[3] + grid[4] + grid[5], grid[6] + grid[7] + grid[8]];
  const cols = [grid[0] + grid[3] + grid[6], grid[1] + grid[4] + grid[7], grid[2] + grid[5] + grid[8]];
  const n = points.length;
  const r = rows.indexOf(Math.max(...rows)), c = cols.indexOf(Math.max(...cols));
  const rowWords = ["near the top", "across the middle", "near the bottom"][r];
  const colWords = ["on the left side", "down the middle", "on the right side"][c];
  if (rows[r] / n >= 0.6 && cols[c] / n >= 0.6 && c !== 1) return `mostly ${rowWords}, ${colWords}`;
  if (rows[r] / n >= 0.6) return `mostly ${rowWords}`;
  if (cols[c] / n >= 0.6) return `mostly ${colWords}`;
  return "spread over the product";
}

/* ------------------------------------------------------------------ */
/* Shared measurements                                                 */
/* ------------------------------------------------------------------ */

interface Prep {
  s: Shot;
  y: Float32Array;
  box: Box | null;
  interior: Uint8Array;
}
function prepare(s: Shot): Prep {
  return { s, y: lumaOf(s), box: boxOf(s.subject, s.w, s.h), interior: erode(s.subject, s.w, s.h) };
}

const notInFrame = (key: MetricKey, weight: number): MetricResult => ({
  key,
  label: METRIC_LABELS[key],
  score: 0,
  weight,
  reasons: ["The product is not in the frame, so this cannot be judged."],
  tip: "Pick one of the shots in Camera view to bring the product back into the frame.",
  measured: {},
});

/* ------------------------------------------------------------------ */
/* 1. Exposure                                                         */
/* ------------------------------------------------------------------ */

export function exposure(p: Prep, tone: Tone, weight: number): MetricResult {
  const { s, y, box } = p;
  if (!box || box.count < T.minSubject) return notInFrame("exposure", weight);
  const t = T.tone[tone];
  const clipped: { x: number; y: number }[] = [];
  const crushed: { x: number; y: number }[] = [];
  const values: number[] = [];
  for (let py = box.y0; py <= box.y1; py++)
    for (let px = box.x0; px <= box.x1; px++) {
      const i = py * s.w + px;
      if (!s.subject[i]) continue;
      values.push(y[i]);
      if (s.rgba[i * 4] >= T.clip || s.rgba[i * 4 + 1] >= T.clip || s.rgba[i * 4 + 2] >= T.clip) clipped.push({ x: px, y: py });
      else if (y[i] <= T.black) crushed.push({ x: px, y: py });
    }
  const n = values.length;
  const clipFrac = clipped.length / n, crushFrac = crushed.length / n;
  const median = quantile(values, 0.5);
  const [lo, hi] = t.band;
  const off = median < lo ? lo - median : median > hi ? median - hi : 0;
  const clipPenalty = Math.min(60, Math.max(0, clipFrac - T.clipAllowed) * 100 * 10);
  const crushPenalty = Math.min(30, Math.max(0, crushFrac - t.crushAllowed) * 100 * 1.5);
  const tonePenalty = Math.min(45, off * 1.2);
  const score = round(Math.max(0, 100 - clipPenalty - crushPenalty - tonePenalty));
  const reasons: string[] = [];
  let tip: string | null = null;
  if (clipFrac > T.clipAllowed) {
    reasons.push(`Highlights are burnt out on ${pct(clipFrac)} of the product, ${whereOnProduct(clipped, box)}.`);
    tip = "Lower the power of the brightest light, move it further away, or lower the exposure.";
  }
  if (crushFrac > t.crushAllowed) {
    reasons.push(`${pct(crushFrac)} of the product is pure black with no detail, ${whereOnProduct(crushed, box)}.`);
    tip ??= "Add some fill light, or raise the exposure.";
  }
  if (off > 0) {
    const dark = median < lo;
    reasons.push(`The product reads too ${dark ? "dark" : "bright"} for a ${t.words} shot (brightness ${round(median)} of 255; this brief wants ${lo} to ${hi}).`);
    tip ??= dark ? "Raise the exposure, or the power of the key light." : "Lower the exposure, or the power of the key light.";
  }
  if (reasons.length === 0) reasons.push(`Well exposed for a ${t.words} shot: brightness ${round(median)} of 255, and only ${pct(clipFrac)} of the product burnt out.`);
  else if (clipFrac <= T.clipAllowed) reasons.push(`Highlights hold their detail (${pct(clipFrac)} burnt out).`);
  return { key: "exposure", label: METRIC_LABELS.exposure, score, weight, reasons, tip, measured: { clipFrac, crushFrac, median } };
}

/* ------------------------------------------------------------------ */
/* 2. Label legibility                                                 */
/* ------------------------------------------------------------------ */

/** The steepest step from a pixel to its right or lower neighbour. */
const step = (y: Float32Array, w: number, i: number) => Math.max(Math.abs(y[i + 1] - y[i]), Math.abs(y[i + w] - y[i]));

/** How much of the product the label covers, and the label's own measurements (shared with the focus metric). */
function labelStats(p: Prep) {
  const { s, y } = p;
  if (!s.label) return null;
  let area = 0, subj = 0;
  for (let i = 0; i < s.label.length; i++) {
    if (s.label[i]) area++;
    if (s.subject[i]) subj++;
  }
  const inner = erode(s.label, s.w, s.h);
  const vals: number[] = [];
  const steps: number[] = [];
  let glare = 0;
  for (let py = 1; py < s.h - 1; py++)
    for (let px = 1; px < s.w - 1; px++) {
      const i = py * s.w + px;
      if (!inner[i]) continue;
      vals.push(y[i]);
      if (inner[i + 1] && inner[i + s.w]) steps.push(step(y, s.w, i));
      if (s.rgba[i * 4] >= T.clip && s.rgba[i * 4 + 1] >= T.clip && s.rgba[i * 4 + 2] >= T.clip) glare++;
    }
  const ofProduct = subj ? area / subj : 0;
  return {
    visible: vals.length >= 40 && ofProduct >= T.label.turnedAway,
    ofProduct,
    share: area / (s.w * s.h),
    contrast: quantile(vals, 0.95) - quantile(vals, 0.05),
    p95: quantile(vals, 0.95),
    sharp: quantile(steps, 0.99),
    glareFrac: vals.length ? glare / vals.length : 0,
  };
}
const labelSharpness = (sharp: number) => clamp01((sharp - T.label.sharpLo) / (T.label.sharpHi - T.label.sharpLo));

export function labelLegibility(p: Prep, weight: number): MetricResult | null {
  const { box } = p;
  const L = T.label;
  const st = labelStats(p);
  if (!st) return null; // this product has no label: not scored
  if (!box || box.count < T.minSubject) return notInFrame("label", weight);
  if (!st.visible) {
    return {
      key: "label",
      label: METRIC_LABELS.label,
      score: 35,
      weight,
      reasons: [`The label is turned away from the camera: it is only ${pct(st.ofProduct)} of the product as seen, so it cannot be read.`],
      tip: "Turn the camera (Angle around the set) until the label faces the lens.",
      measured: { ofProduct: st.ofProduct, share: st.share },
    };
  }
  const cScore = clamp01((st.contrast - L.contrastLo) / (L.contrastHi - L.contrastLo));
  const sScore = labelSharpness(st.sharp);
  let score = 100 * (0.5 * cScore + 0.5 * sScore);
  if (st.glareFrac > L.glareAllowed) score -= Math.min(40, (st.glareFrac - L.glareAllowed) * 100 * 2);
  if (st.share < L.smallShare) score -= 15;
  score = round(Math.max(0, score));
  const reasons: string[] = [];
  let tip: string | null = null;
  if (st.glareFrac > L.glareAllowed) {
    reasons.push(`Glare washes out ${pct(st.glareFrac)} of the label.`);
    tip = "Move the light that reflects in the label further to the side, or make it smaller.";
  }
  if (st.p95 < L.darkP95) {
    reasons.push(`The label is too dark to read (its lightest part is ${round(st.p95)} of 255).`);
    tip ??= "Put some light on the front of the product: raise the key, add fill, or raise the exposure.";
  } else if (cScore < 0.5 && st.glareFrac <= L.glareAllowed) {
    reasons.push(`The label's printing is washed out: only ${round(st.contrast)} of 255 between its darkest and lightest parts.`);
    tip ??= "Lower the exposure or the light on the label so the print stands out from the paper.";
  }
  if (sScore < 0.5) {
    reasons.push("The label is soft: its printing is blurred.");
    tip ??= "Use a smaller aperture (a higher f-number), or a shot that faces the label.";
  }
  if (st.share < L.smallShare) {
    reasons.push(`The label is small in the frame (${pct(st.share)} of it).`);
    tip ??= "Move closer, or use a longer lens.";
  }
  if (reasons.length === 0) reasons.push("The label is sharp and readable.");
  return { key: "label", label: METRIC_LABELS.label, score, weight, reasons, tip, measured: { contrast: st.contrast, sharp: st.sharp, glareFrac: st.glareFrac, share: st.share, ofProduct: st.ofProduct } };
}

/* ------------------------------------------------------------------ */
/* 3. Edge light                                                       */
/* ------------------------------------------------------------------ */

export function edgeLight(p: Prep, weight: number): MetricResult {
  const { s, y, box, interior } = p;
  if (!box || box.count < T.minSubject) return notInFrame("edgeLight", weight);
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;
  const band = Math.max(2, round(T.edge.band * bw));
  // the middle of the product: its interior away from both sides
  const mids: number[] = [];
  for (let py = box.y0; py <= box.y1; py++) {
    let xl = -1, xr = -1;
    for (let px = box.x0; px <= box.x1; px++) if (s.subject[py * s.w + px]) { if (xl < 0) xl = px; xr = px; }
    if (xl < 0) continue;
    for (let px = xl + band; px <= xr - band; px++) {
      const i = py * s.w + px;
      if (interior[i] && !(s.label && s.label[i])) mids.push(y[i]);
    }
  }
  const mid = quantile(mids, 0.5);
  /** Mean brightness of the strip just inside the band. */
  const inner = (py: number, from: number, dir: 1 | -1) => {
    let sum = 0, n = 0;
    for (let k = band; k < 3 * band; k++) {
      const i = py * s.w + from + dir * k;
      if (s.subject[i]) {
        sum += y[i];
        n++;
      }
    }
    return n ? sum / n : mid;
  };
  let rows = 0, left = 0, right = 0;
  for (let py = box.y0 + round(bh * 0.1); py <= box.y1 - round(bh * 0.1); py++) {
    let xl = -1, xr = -1;
    for (let px = box.x0; px <= box.x1; px++) if (s.subject[py * s.w + px]) { if (xl < 0) xl = px; xr = px; }
    if (xl < 0 || xr - xl < 3 * band) continue;
    rows++;
    let ml = 0, mr = 0;
    for (let k = 0; k < band; k++) {
      ml = Math.max(ml, y[py * s.w + xl + k]);
      mr = Math.max(mr, y[py * s.w + xr - k]);
    }
    if (ml >= Math.max(inner(py, xl, 1) + T.edge.rise, T.edge.min)) left++;
    if (mr >= Math.max(inner(py, xr, -1) + T.edge.rise, T.edge.min)) right++;
  }
  const covL = rows ? left / rows : 0, covR = rows ? right / rows : 0;
  let score = 100 * clamp01((covL + covR) / 2 / T.edge.full);
  if (Math.min(covL, covR) < T.edge.side) score = Math.min(score, 60);
  score = round(score);
  const reasons: string[] = [];
  let tip: string | null = null;
  if (covL >= T.edge.side && covR >= T.edge.side) reasons.push(`Bright edge lines run down both sides of the product (${pct(covL)} of its height on the left, ${pct(covR)} on the right).`);
  else if (covL >= T.edge.side || covR >= T.edge.side) {
    const [has, lacks, c] = covL >= covR ? ["left", "right", covR] : ["right", "left", covL];
    reasons.push(`There is an edge line on the ${has} side but not on the ${lacks} (${pct(c)} of the height).`);
    tip = `Add a strip light behind the product on the ${lacks}, or move the one there further behind it.`;
  } else {
    reasons.push(`No clear edge lines: the product's sides are not much brighter than its middle (lines along ${pct(covL)} of the left side and ${pct(covR)} of the right).`);
    tip = "Put strip lights behind the product on both sides (the Glass edge setup does this), with black cards in front to keep its middle dark.";
  }
  return { key: "edgeLight", label: METRIC_LABELS.edgeLight, score, weight, reasons, tip, measured: { covL, covR, mid } };
}

/* ------------------------------------------------------------------ */
/* 4. Separation                                                       */
/* ------------------------------------------------------------------ */

/** Inside and outside of the outline at its left, right and top: mean colour over `k` pixels each side. */
interface EdgeSample {
  side: "left" | "right" | "top";
  /** Inside and outside brightness. */
  yi: number;
  yo: number;
  diff: number;
  /** Pixel position on the outline, and the direction outward. */
  x: number;
  y: number;
  dx: number;
  dy: number;
}
function outlineSamples(p: Prep): EdgeSample[] {
  const { s, y, box } = p;
  if (!box) return [];
  const k = Math.max(2, round(0.012 * Math.max(s.w, s.h)));
  const out: EdgeSample[] = [];
  const mean = (x: number, yy: number, dx: number, dy: number, inside: boolean) => {
    let r = 0, g = 0, b = 0, l = 0, n = 0;
    for (let j = 0; j < k; j++) {
      const px = x + dx * j, py = yy + dy * j;
      if (px < 0 || py < 0 || px >= s.w || py >= s.h) break;
      const i = py * s.w + px;
      if (!!s.subject[i] !== inside) break;
      r += s.rgba[i * 4];
      g += s.rgba[i * 4 + 1];
      b += s.rgba[i * 4 + 2];
      l += y[i];
      n++;
    }
    return n ? { r: r / n, g: g / n, b: b / n, l: l / n, n } : null;
  };
  const push = (side: EdgeSample["side"], x: number, yy: number, dx: number, dy: number) => {
    const inn = mean(x, yy, -dx, -dy, true);
    const outp = mean(x + dx, yy + dy, dx, dy, false);
    if (!inn || !outp) return; // the outline is at the frame's edge here
    const colour = Math.hypot(inn.r - outp.r, inn.g - outp.g, inn.b - outp.b);
    out.push({ side, yi: inn.l, yo: outp.l, diff: Math.max(Math.abs(inn.l - outp.l), colour / 2), x, y: yy, dx, dy });
  };
  const bh = box.y1 - box.y0 + 1;
  for (let py = box.y0 + round(bh * 0.05); py <= box.y1 - round(bh * 0.05); py++) {
    let xl = -1, xr = -1;
    for (let px = box.x0; px <= box.x1; px++) if (s.subject[py * s.w + px]) { if (xl < 0) xl = px; xr = px; }
    if (xl < 0) continue;
    push("left", xl, py, -1, 0);
    push("right", xr, py, 1, 0);
  }
  for (let px = box.x0; px <= box.x1; px++) {
    let yt = -1;
    for (let py = box.y0; py <= box.y1; py++) if (s.subject[py * s.w + px]) { yt = py; break; }
    if (yt >= 0) push("top", px, yt, 0, -1);
  }
  return out;
}

/** What to try when the product blends in, given the background the brief asks for. */
function separationTip(background: BackgroundTone): string {
  if (background === "dark") return "Trace its edges with strip lights behind it on both sides (the Glass edge setup does this); the backdrop can stay dark.";
  if (background === "light") return "Give it a darker edge: black cards beside it, or less light spilling onto the backdrop behind it.";
  return "Add a rim light behind the product, or pick a backdrop much lighter or darker than it.";
}

export function separation(p: Prep, weight: number, background: BackgroundTone = "any"): MetricResult {
  const { box } = p;
  if (!box || box.count < T.minSubject) return notInFrame("separation", weight);
  const samples = outlineSamples(p);
  const sides = { left: [0, 0], right: [0, 0], top: [0, 0] } as Record<EdgeSample["side"], [number, number]>;
  const diffs: number[] = [];
  for (const e of samples) {
    sides[e.side][1]++;
    if (e.diff >= T.separation.diff) sides[e.side][0]++;
    diffs.push(e.diff);
  }
  const clear = samples.length ? samples.filter((e) => e.diff >= T.separation.diff).length / samples.length : 0;
  const score = round(100 * clamp01((clear - T.separation.lo) / (T.separation.hi - T.separation.lo)));
  const blends = (Object.keys(sides) as EdgeSample["side"][]).filter((k) => sides[k][1] > 4 && sides[k][0] / sides[k][1] < 0.5);
  const reasons: string[] = [];
  let tip: string | null = null;
  if (clear >= 0.8) reasons.push(`The product stands clear of the backdrop (${pct(clear)} of its outline).`);
  else if (blends.length) {
    const words = blends.map((b) => (b === "top" ? "top" : `${b} side`));
    const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
    reasons.push(`The product blends into the backdrop at the ${list}: only ${pct(clear)} of its outline stands clear (inside and outside differ by ${round(quantile(diffs, 0.5))} of 255 at a typical point).`);
    tip = separationTip(background);
  } else {
    reasons.push(`The outline is only partly clear of the backdrop (${pct(clear)} of it).`);
    tip = separationTip(background);
  }
  return { key: "separation", label: METRIC_LABELS.separation, score, weight, reasons, tip, measured: { clear, medianDiff: quantile(diffs, 0.5) } };
}

/* ------------------------------------------------------------------ */
/* 5. Composition                                                      */
/* ------------------------------------------------------------------ */

export function composition(p: Prep, fill: [number, number], allowCrop: boolean, weight: number): MetricResult {
  const { s, box } = p;
  if (!box || box.count < T.minSubject) return notInFrame("composition", weight);
  const { w, h } = s;
  const size = Math.max((box.x1 - box.x0 + 1) / w, (box.y1 - box.y0 + 1) / h);
  const m = { top: box.y0 / h, bottom: (h - 1 - box.y1) / h, left: box.x0 / w, right: (w - 1 - box.x1) / w };
  const cut = (Object.keys(m) as (keyof typeof m)[]).filter((k) => (k === "top" ? box.y0 === 0 : k === "bottom" ? box.y1 === h - 1 : k === "left" ? box.x0 === 0 : box.x1 === w - 1));
  const tight = (Object.keys(m) as (keyof typeof m)[]).filter((k) => !cut.includes(k) && m[k] < T.composition.tightMargin);
  const [lo, hi] = fill;
  const offSize = size < lo ? lo - size : size > hi ? size - hi : 0;
  const offCentre = Math.max(0, Math.abs(box.cx / w - 0.5) - T.composition.centreSlack);
  let score = 100;
  if (!allowCrop) score -= 30 * cut.length + 10 * tight.length;
  score -= Math.min(50, offSize * 100 * 1.2);
  score -= Math.min(25, offCentre * 200);
  score = round(Math.max(0, score));
  const reasons: string[] = [];
  let tip: string | null = null;
  if (cut.length && !allowCrop) {
    reasons.push(`The product is cut off at the ${cut.join(" and ")} of the frame.`);
    tip = "Move the camera back (Distance) or use a wider lens (Focal length).";
  }
  if (offSize > 0) {
    reasons.push(`The product fills ${pct(size)} of the frame; this brief wants ${pct(lo)} to ${pct(hi)}.`);
    tip ??= size < lo ? "Move the camera closer (Distance), or use a longer lens (Focal length)." : "Move the camera back (Distance), or use a wider lens (Focal length).";
  }
  if (tight.length && !allowCrop) {
    reasons.push(`The product is very close to the ${tight.join(" and ")} edge${tight.length > 1 ? "s" : ""} of the frame.`);
    tip ??= tight.includes("top") ? "Lower the lens height a little, or move back." : "Move back a little, or use a wider lens.";
  }
  if (offCentre > 0) {
    reasons.push(`The product sits off to the ${box.cx / w < 0.5 ? "left" : "right"} (${pct(Math.abs(box.cx / w - 0.5))} from the centre).`);
    tip ??= "Use the Angle around the set slider to bring it back to the middle.";
  }
  if (reasons.length === 0) reasons.push(`Well framed: the product fills ${pct(size)} of the frame with room on every side.`);
  return { key: "composition", label: METRIC_LABELS.composition, score, weight, reasons, tip, measured: { size, cut: cut.length, tight: tight.length, cx: box.cx / w, cy: box.cy / h } };
}

/* ------------------------------------------------------------------ */
/* 6. Colour                                                           */
/* ------------------------------------------------------------------ */

/**
 * The light's colour temperature: the lights' kelvin averaged in mireds (1,000,000 / K, the scale
 * on which equal steps look equal), weighted by power. Taken from the setup, not the picture: a
 * picture alone cannot tell warm light from a warm-coloured product (ADR-010 "Colour").
 */
export function lightKelvin(facts: SetupFacts): number | null {
  const on = facts.lights.filter((l) => l.intensity > 0);
  const w = on.reduce((a, l) => a + l.intensity, 0);
  if (!w) return null;
  return 1e6 / (on.reduce((a, l) => a + (1e6 / l.temp) * l.intensity, 0) / w);
}

export function colour(p: Prep, temperature: Temperature, background: BackgroundTone, facts: SetupFacts, weight: number): MetricResult {
  const { s, y } = p;
  let bgSum = 0, bgN = 0;
  for (let i = 0; i < s.w * s.h; i++)
    if (!s.subject[i]) {
      bgSum += y[i];
      bgN++;
    }
  const bg = bgN ? bgSum / bgN : 0;
  const C = T.colour;
  const k = lightKelvin(facts);
  let score = 100;
  const reasons: string[] = [];
  let tip: string | null = null;
  const kWords = k === null ? "no light" : `${Math.round(k / 100) * 100} K`;
  const reads = k === null ? "unlit" : k <= C.warmK ? "warm (amber)" : k >= C.coolK ? "cool (blue)" : k >= C.neutralK[0] && k <= C.neutralK[1] ? "neutral (daylight white)" : k < C.neutralK[0] ? "slightly warm" : "slightly cool";
  if (temperature !== "any" && k !== null) {
    // distance from the wanted range, in mireds
    const m = 1e6 / k;
    const miss =
      temperature === "warm" ? Math.max(0, 1e6 / C.warmK - m) : temperature === "cool" ? Math.max(0, m - 1e6 / C.coolK) : Math.max(0, 1e6 / C.neutralK[1] - m, m - 1e6 / C.neutralK[0]);
    score -= Math.min(50, miss * 0.6);
    if (miss > 0) {
      reasons.push(`The light is ${reads} (about ${kWords}); this brief wants it ${temperature}.`);
      tip =
        temperature === "warm"
          ? "Lower the lights' colour temperature, towards 3000 K."
          : temperature === "cool"
            ? "Raise the lights' colour temperature, towards 7500 K."
            : "Set the lights' colour temperature near 5600 K.";
    } else reasons.push(`The light is ${reads} (about ${kWords}), as this brief asks.`);
  } else reasons.push(`The light is ${reads}${k === null ? "" : ` (about ${kWords})`}.`);
  if (background !== "any") {
    const miss = background === "dark" ? Math.max(0, bg - C.darkBg) : Math.max(0, C.lightBg - bg);
    score -= Math.min(50, miss * 0.8);
    if (miss > 0) {
      reasons.push(`The background is too ${background === "dark" ? "light" : "dark"} for this brief (brightness ${round(bg)} of 255; it wants ${background === "dark" ? `under ${C.darkBg}` : `over ${C.lightBg}`}).`);
      tip ??= background === "dark" ? "Pick a darker backdrop (Ink or Slate), or keep the lights off it." : "Pick a light backdrop (Snow) and light it: the High-key setup does this.";
    } else reasons.push(`The background is ${background}, as asked (brightness ${round(bg)} of 255).`);
  }
  return { key: "colour", label: METRIC_LABELS.colour, score: round(Math.max(0, score)), weight, reasons, tip, measured: { kelvin: k ?? 0, background: bg } };
}

/* ------------------------------------------------------------------ */
/* 7. Focus and noise                                                  */
/* ------------------------------------------------------------------ */

/** Outline width (pixels) where inside and outside differ enough to tell: contrast over the steepest step. */
function outlineWidths(p: Prep): { region: 0 | 1 | 2; width: number }[] {
  const { s, y, box } = p;
  if (!box) return [];
  const out: { region: 0 | 1 | 2; width: number }[] = [];
  const bh = box.y1 - box.y0 + 1;
  const at = (x: number, yy: number) => (x < 0 || yy < 0 || x >= s.w || yy >= s.h ? -1 : y[yy * s.w + x]);
  for (const e of outlineSamples(p)) {
    if (e.side === "top") continue;
    // brightness across the outline, 4 px either side
    const prof: number[] = [];
    for (let j = -4; j <= 4; j++) prof.push(at(e.x + e.dx * j, e.y + e.dy * j));
    if (prof.some((v) => v < 0)) continue;
    const inside = (prof[0] + prof[1]) / 2, outside = (prof[7] + prof[8]) / 2;
    const c = Math.abs(inside - outside);
    if (c < T.focus.minContrast) continue;
    let g = 0;
    for (let j = 0; j < prof.length - 1; j++) g = Math.max(g, Math.abs(prof[j + 1] - prof[j]));
    if (g <= 0) continue;
    const region = Math.min(2, Math.floor(((e.y - box.y0) / bh) * 3)) as 0 | 1 | 2;
    out.push({ region, width: c / g });
  }
  return out;
}

/** Grain: robust spread of brightness around its 3 × 3 mean, in flat parts of the background. */
function noiseLevel(p: Prep): number {
  const { s, y } = p;
  const res: number[] = [];
  for (let py = 1; py < s.h - 1; py += 2)
    for (let px = 1; px < s.w - 1; px += 2) {
      const i = py * s.w + px;
      if (s.subject[i]) continue;
      let mn = 255, mx = 0, sum = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const v = y[i + dy * s.w + dx];
          sum += v;
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
      if (mx - mn > 40 || y[i] < 10 || y[i] > 245) continue; // an edge, or clipped
      res.push(Math.abs(y[i] - sum / 9));
    }
  return res.length > 100 ? 1.4826 * quantile(res, 0.5) * 1.125 : 0;
}

export function technical(p: Prep, focus: "label" | "product", weight: number): MetricResult {
  const { box } = p;
  if (!box || box.count < T.minSubject) return notInFrame("technical", weight);
  const widths = outlineWidths(p);
  const byRegion = [0, 1, 2].map((r) => quantile(widths.filter((w) => w.region === r).map((w) => w.width), 0.5));
  const counts = [0, 1, 2].map((r) => widths.filter((w) => w.region === r).length);
  const all = quantile(widths.map((w) => w.width), 0.5);
  const lab = labelStats(p);
  const F = T.focus;
  const sharpness = (wd: number) => clamp01((F.soft - wd) / (F.soft - F.sharp));
  const noise = noiseLevel(p);
  const reasons: string[] = [];
  let tip: string | null = null;
  // Where the product has a label (or a dial) facing the camera, focus is judged on its printing:
  // a glass bottle's outline is soft by nature even when it is in focus. Otherwise on the outline.
  const useLabel = !!lab?.visible;
  const focusScore = useLabel ? labelSharpness(lab.sharp) : widths.length ? sharpness(all) : 0.6;
  const names = ["top", "middle", "bottom"];
  const valid = [0, 1, 2].filter((r) => counts[r] >= 6);
  const sharpest = valid.length ? valid.reduce((a, b) => (byRegion[b] < byRegion[a] ? b : a)) : -1;
  if (focus === "label" && !useLabel) reasons.push("The label does not face the camera, so focus is judged on the product's outline.");
  if (focusScore >= 0.6) reasons.push(useLabel ? "In focus: the printing on the product is crisp." : `The product is in focus: its outline is crisp (about ${all.toFixed(1)} px wide at this size).`);
  else if (useLabel && sharpest >= 0 && sharpness(byRegion[sharpest]) >= 0.6) {
    reasons.push(`The focus is on the ${names[sharpest]} of the product, not the label: the label is soft.`);
    tip = "Pick a shot that faces the label, or use a smaller aperture (higher f-number) so more is sharp.";
  } else if (useLabel) {
    reasons.push("The label is out of focus.");
    tip = "Use a smaller aperture (higher f-number), or a shot that faces the label.";
  } else {
    reasons.push(`The product is soft: its outline is blurred (about ${all.toFixed(1)} px wide at this size).`);
    tip = "Use a smaller aperture (a higher f-number) so the whole product is sharp.";
  }
  let score = 100 * (0.3 + 0.7 * focusScore);
  if (noise > T.noise.allowed) {
    score -= Math.min(40, (noise - T.noise.allowed) * 10);
    reasons.push(`The picture is noisy: flat areas vary by about ${noise.toFixed(1)} of 255 from pixel to pixel.`);
    tip ??= "Grain shows most in flat, mid-grey areas: a darker or lighter backdrop hides it.";
  } else reasons.push("Clean: no visible noise.");
  return { key: "technical", label: METRIC_LABELS.technical, score: round(Math.max(0, score)), weight, reasons, tip, measured: { outline: all, top: byRegion[0], middle: byRegion[1], bottom: byRegion[2], noise, focusScore, labelSharp: lab?.sharp ?? -1 } };
}

/* ------------------------------------------------------------------ */
/* 8. Constraints (from the scene document, not the picture)           */
/* ------------------------------------------------------------------ */

const PRODUCT_WORDS: Record<string, string> = { bottle: "bottle", watch: "watch", ring: "ring", import: "your 3D model", picture: "your product from a picture" };

export function constraints(facts: SetupFacts, c: NonNullable<Goals["constraints"]>): MetricResult {
  let score = 100;
  const reasons: string[] = [];
  let tip: string | null = null;
  if (c.product !== "any" && facts.product !== c.product) {
    score -= 40;
    reasons.push(`This brief is for the ${PRODUCT_WORDS[c.product] ?? c.product}; you shot ${PRODUCT_WORDS[facts.product] ? `the ${PRODUCT_WORDS[facts.product]}` : facts.product}.`.replace("the your", "your"));
    tip = `Pick the ${PRODUCT_WORDS[c.product] ?? c.product} under Product.`;
  }
  if (c.maxLights !== null && facts.lightsOn > c.maxLights) {
    score -= 30 * (facts.lightsOn - c.maxLights);
    reasons.push(`You used ${facts.lightsOn} lights; this brief allows ${c.maxLights}.`);
    tip ??= "Switch a light off (select it, then untick its \"light on\" box).";
  }
  if (c.aspect !== null && facts.aspect !== c.aspect) {
    score -= 25;
    reasons.push(`Framed ${facts.aspect}; this brief asks for ${c.aspect}.`);
    tip ??= `Pick ${c.aspect} under Exposure and lens.`;
  }
  if (reasons.length === 0) {
    const parts = [`${facts.lightsOn} light${facts.lightsOn === 1 ? "" : "s"}`, facts.aspect];
    reasons.push(`Within the brief: ${parts.join(", ")}.`);
  }
  return { key: "constraints", label: METRIC_LABELS.constraints, score: round(Math.max(0, score)), weight: c.weight, reasons, tip, measured: { lightsOn: facts.lightsOn } };
}

/* ------------------------------------------------------------------ */
/* The review                                                          */
/* ------------------------------------------------------------------ */

export const STAR_THRESHOLDS = [88, 74, 58, 40] as const;
export function starsFor(overall: number): Review["stars"] {
  const [five, four, three, two] = STAR_THRESHOLDS;
  return overall >= five ? 5 : overall >= four ? 4 : overall >= three ? 3 : overall >= two ? 2 : 1;
}
const STAR_WORDS = { 5: "Excellent", 4: "Strong", 3: "Good", 2: "Getting there", 1: "A start" } as const;

/** Analyse a shot against a brief's goals. Never throws; a shot without the product still gets a review. */
export function analyse(shot: Shot, goals: Goals, facts: SetupFacts): Review {
  const p = prepare(shot);
  const metrics: MetricResult[] = [];
  const lab = goals.label ? labelLegibility(p, goals.label.weight) : null;
  if (goals.exposure) metrics.push(exposure(p, goals.exposure.tone, goals.exposure.weight));
  if (goals.label && lab) metrics.push(lab);
  if (goals.edgeLight) metrics.push(edgeLight(p, goals.edgeLight.weight));
  if (goals.separation) metrics.push(separation(p, goals.separation.weight, goals.colour?.background ?? "any"));
  if (goals.composition) metrics.push(composition(p, goals.composition.fill, goals.composition.allowCrop, goals.composition.weight));
  if (goals.colour) metrics.push(colour(p, goals.colour.temperature, goals.colour.background, facts, goals.colour.weight));
  if (goals.technical) metrics.push(technical(p, goals.technical.focus, goals.technical.weight));
  if (goals.constraints) metrics.push(constraints(facts, goals.constraints));
  const scored = metrics.filter((m) => m.weight > 0);
  const wsum = scored.reduce((a, m) => a + m.weight, 0);
  const overall = wsum ? round(scored.reduce((a, m) => a + m.score * m.weight, 0) / wsum) : 0;
  const stars = starsFor(overall);
  // the most useful tip: from the metric that loses the most weighted points
  const worst = [...scored].filter((m) => m.tip).sort((a, b) => (100 - b.score) * b.weight - (100 - a.score) * a.weight)[0];
  const summary = `${STAR_WORDS[stars]}: ${stars} of 5 stars, ${overall} of 100.${worst ? ` Next: ${worst.tip}` : ""}`;
  return { overall, stars, summary, metrics };
}
