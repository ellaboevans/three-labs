/**
 * Pixel tools for a product picture (PRD-005 R2, ADR-006 §6). Plain functions on RGBA bytes, so
 * they run the same in the browser and in `npm test`. No learned model: the alpha channel if the
 * picture has one, otherwise flood fill of a flat background with a tolerance, and a brush.
 *
 * A mask is one byte per pixel: 1 keeps the pixel, 0 removes it.
 */

export interface Raster {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, rows top to bottom (the layout of ImageData). */
  data: Uint8ClampedArray;
}
export type Mask = Uint8Array;

/**
 * The starting colour tolerance for background removal and click-to-remove. Low on purpose: on a
 * near-white background, light products (a white cup, a cream label) start being eaten from about
 * 12 (measured on the test set; ADR-006 "Phase 3 notes"). The user can raise it.
 */
export const DEFAULT_TOLERANCE = 8;

/** Alpha below this counts as transparent when a mask is made from the alpha channel. */
export const ALPHA_THRESHOLD = 128;

/**
 * Whether the picture's own transparency is a usable cut-out: enough of it is transparent, and
 * most of its border is. A PNG whose alpha channel is fully opaque is treated as having none.
 */
export function hasCutout(img: Raster): boolean {
  const { width: w, height: h, data } = img;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < ALPHA_THRESHOLD) clear++;
  if (clear < w * h * 0.02) return false;
  let border = 0, borderClear = 0;
  const at = (x: number, y: number) => {
    border++;
    if (data[(y * w + x) * 4 + 3] < ALPHA_THRESHOLD) borderClear++;
  };
  for (let x = 0; x < w; x++) {
    at(x, 0);
    at(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    at(0, y);
    at(w - 1, y);
  }
  return borderClear / border > 0.6;
}

export function maskFromAlpha(img: Raster, threshold = ALPHA_THRESHOLD): Mask {
  const m = new Uint8Array(img.width * img.height);
  for (let i = 0; i < m.length; i++) m[i] = img.data[i * 4 + 3] >= threshold ? 1 : 0;
  return m;
}
export const fullMask = (img: Raster): Mask => new Uint8Array(img.width * img.height).fill(1);

/** Tolerance 0..100 as a largest per-channel difference, 0..160. */
const reach = (tolerance: number) => Math.max(0, Math.min(100, tolerance)) * 1.6;
const near = (d: Uint8ClampedArray, i: number, r: number, g: number, b: number, t: number) =>
  Math.abs(d[i] - r) <= t && Math.abs(d[i + 1] - g) <= t && Math.abs(d[i + 2] - b) <= t;

/**
 * Remove the region connected to `seeds` whose colour is within `tolerance` of `colour`. Only
 * pixels still kept are visited. Changes `mask` in place; returns how many pixels were removed.
 */
function fill(img: Raster, mask: Mask, seeds: number[], colour: [number, number, number], tolerance: number): number {
  const { width: w, height: h, data } = img;
  const t = reach(tolerance);
  const [r, g, b] = colour;
  const stack = new Int32Array(w * h);
  let top = 0, removed = 0;
  for (const s of seeds) {
    if (mask[s] && near(data, s * 4, r, g, b, t)) {
      mask[s] = 0;
      removed++;
      stack[top++] = s;
    }
  }
  while (top > 0) {
    const p = stack[--top];
    const x = p % w, y = (p - x) / w;
    const visit = (q: number) => {
      if (mask[q] && near(data, q * 4, r, g, b, t)) {
        mask[q] = 0;
        removed++;
        stack[top++] = q;
      }
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  return removed;
}

/** Click to remove: the area around (x, y) that is close in colour to the pixel clicked. */
export function floodRemove(img: Raster, mask: Mask, x: number, y: number, tolerance: number): number {
  const { width: w, height: h, data } = img;
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= w || yi >= h) return 0;
  const s = yi * w + xi;
  return fill(img, mask, [s], [data[s * 4], data[s * 4 + 1], data[s * 4 + 2]], tolerance);
}

/**
 * Remove a flat background: the colour most of the border shares, flooded inward from every
 * border pixel of that colour. Leaves a product that touches the edge of the picture alone.
 */
export function removeBackground(img: Raster, mask: Mask, tolerance: number): number {
  const { width: w, height: h, data } = img;
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  // the background colour: the per-channel median of the border
  const med = (k: number) => {
    const v = border.map((p) => data[p * 4 + k]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  return fill(img, mask, border, [med(0), med(1), med(2)], tolerance);
}

/** Paint a round brush from (x0, y0) to (x1, y1): value 0 erases, 1 restores. */
export function brushStroke(mask: Mask, w: number, h: number, x0: number, y0: number, x1: number, y1: number, radius: number, value: 0 | 1) {
  const r = Math.max(0.5, radius);
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (r * 0.5)));
  const r2 = r * r;
  for (let s = 0; s <= steps; s++) {
    const cx = x0 + ((x1 - x0) * s) / steps, cy = y0 + ((y1 - y0) * s) / steps;
    const ya = Math.max(0, Math.floor(cy - r)), yb = Math.min(h - 1, Math.ceil(cy + r));
    const xa = Math.max(0, Math.floor(cx - r)), xb = Math.min(w - 1, Math.ceil(cx + r));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) mask[y * w + x] = value;
  }
}

/** The cut-out: the picture with everything the mask removes made transparent. */
export function applyMask(img: Raster, mask: Mask): Raster {
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < mask.length; i++) if (!mask[i]) out[i * 4 + 3] = 0;
  return { width: img.width, height: img.height, data: out };
}

/** Connected parts of the mask (4-connected), largest first: [labels, sizes]. Label 0 is background. */
export function components(mask: Mask, w: number, h: number): { labels: Int32Array; sizes: number[] } {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack = new Int32Array(w * h);
  let next = 1;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || labels[s]) continue;
    let top = 0, n = 0;
    labels[s] = next;
    stack[top++] = s;
    while (top > 0) {
      const p = stack[--top];
      n++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) {
        labels[p - 1] = next;
        stack[top++] = p - 1;
      }
      if (x < w - 1 && mask[p + 1] && !labels[p + 1]) {
        labels[p + 1] = next;
        stack[top++] = p + 1;
      }
      if (y > 0 && mask[p - w] && !labels[p - w]) {
        labels[p - w] = next;
        stack[top++] = p - w;
      }
      if (y < h - 1 && mask[p + w] && !labels[p + w]) {
        labels[p + w] = next;
        stack[top++] = p + w;
      }
    }
    sizes.push(n);
    next++;
  }
  // relabel so 1 is the largest
  const order = sizes.map((n, i) => [n, i]).slice(1).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const map = new Int32Array(next);
  order.forEach(([, old], k) => (map[old] = k + 1));
  for (let i = 0; i < labels.length; i++) labels[i] = map[labels[i]];
  return { labels, sizes: [0, ...order.map(([n]) => n)] };
}

/**
 * Spread the colour of kept pixels a few pixels out into removed ones (alpha unchanged). Texture
 * filtering samples across the silhouette edge, and without this the edge would pick up the
 * removed background's colour (or black) as a dark fringe.
 */
export function bleed(img: Raster, mask: Mask, passes = 4): Raster {
  const { width: w, height: h } = img;
  const out = new Uint8ClampedArray(img.data);
  // 0: removed, not filled yet; 1: has colour (kept, or filled in an earlier pass)
  const have = Uint8Array.from(mask);
  // only the removed pixels touching the outline are visited, then the ring outside them, and so on
  let front: number[] = [];
  const queued = new Uint8Array(w * h);
  const addNeighbours = (p: number, list: number[]) => {
    const x = p % w;
    const visit = (q: number) => {
      if (!have[q] && !queued[q]) {
        queued[q] = 1;
        list.push(q);
      }
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  };
  for (let p = 0; p < mask.length; p++) if (mask[p]) addNeighbours(p, front);
  for (let pass = 0; pass < passes && front.length; pass++) {
    const filled: number[] = [];
    for (const p of front) {
      const x = p % w;
      let r = 0, g = 0, b = 0, n = 0;
      const take = (q: number) => {
        if (!have[q]) return;
        r += out[q * 4];
        g += out[q * 4 + 1];
        b += out[q * 4 + 2];
        n++;
      };
      if (x > 0) take(p - 1);
      if (x < w - 1) take(p + 1);
      if (p >= w) take(p - w);
      if (p < w * (h - 1)) take(p + w);
      if (!n) continue;
      out[p * 4] = r / n;
      out[p * 4 + 1] = g / n;
      out[p * 4 + 2] = b / n;
      filled.push(p);
    }
    // mark this ring as coloured only after all of it is computed, so a pass grows by one pixel
    for (const p of filled) have[p] = 1;
    const next: number[] = [];
    for (const p of filled) addNeighbours(p, next);
    front = next;
  }
  return { width: w, height: h, data: out };
}

/** Intersection over union of two masks: 1 when identical. */
export function iou(a: Mask, b: Mask): number {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) both++;
    if (a[i] || b[i]) either++;
  }
  return either ? both / either : 1;
}
