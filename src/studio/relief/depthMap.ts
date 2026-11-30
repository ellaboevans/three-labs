/**
 * The depth map of a picture (Phase 8a), as plain numbers: no three.js, no browser, so it is
 * unit-tested. The model gives "disparity": larger means nearer, and only up to an unknown scale
 * and offset. It is stored as 16-bit numbers 0 (farthest in the picture) to 65535 (nearest) over
 * the whole original picture, linear, so nothing is lost when the cut-out is edited later.
 */

/** The model's working size (a multiple of 14, as the network needs). */
export const DEPTH_SIZE = 518;

export interface DepthMap {
  width: number;
  height: number;
  /** Row-major, row 0 at the top of the picture. */
  data: Uint16Array;
}

/** Scale the model's raw output to 0..65535 (linear, whole picture). A flat picture gives a flat map. */
export function packDepth(raw: Float32Array, width: number, height: number): DepthMap {
  const data = new Uint16Array(width * height);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!(hi > lo)) return { width, height, data };
  const k = 65535 / (hi - lo);
  for (let i = 0; i < data.length; i++) data[i] = Number.isFinite(raw[i]) ? Math.round((raw[i] - lo) * k) : 0;
  return { width, height, data };
}

/** What is stored on this device (and read back): the numbers as bytes. */
export interface StoredDepth {
  width: number;
  height: number;
  data: ArrayBuffer;
}
export const storeDepth = (d: DepthMap): StoredDepth => ({ width: d.width, height: d.height, data: d.data.buffer.slice(d.data.byteOffset, d.data.byteOffset + d.data.byteLength) as ArrayBuffer });

/** Stored data is untrusted: a depth map is used only if it is exactly the size it says. */
export function readDepth(v: unknown): DepthMap | null {
  if (!v || typeof v !== "object") return null;
  const { width, height, data } = v as Partial<StoredDepth>;
  if (typeof width !== "number" || typeof height !== "number" || !Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (width < 14 || height < 14 || width > 2048 || height > 2048) return null;
  if (!(data instanceof ArrayBuffer) || data.byteLength !== width * height * 2) return null;
  return { width, height, data: new Uint16Array(data.slice(0)) };
}

/** Depth at a point of the picture (u, v in 0..1, v down), bilinear, 0..1. */
export function sampleDepth(d: DepthMap, u: number, v: number): number {
  const x = Math.min(d.width - 1, Math.max(0, u * d.width - 0.5));
  const y = Math.min(d.height - 1, Math.max(0, v * d.height - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(d.width - 1, x0 + 1), y1 = Math.min(d.height - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const a = d.data[y0 * d.width + x0], b = d.data[y0 * d.width + x1], c = d.data[y1 * d.width + x0], e = d.data[y1 * d.width + x1];
  return ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy) / 65535;
}

/** The model's input: RGBA picture to 1×3×518×518 floats, resized to a square, ImageNet-normalised. */
export const MEAN = [0.485, 0.456, 0.406] as const;
export const STD = [0.229, 0.224, 0.225] as const;
export function toModelInput(rgba: Uint8ClampedArray, size = DEPTH_SIZE): Float32Array {
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[k * n + i] = (rgba[i * 4 + k] / 255 - MEAN[k]) / STD[k];
  return out;
}

/**
 * How far an estimate is from the truth, the way the spike measured it (the model's depth is
 * only known up to scale and offset, so the estimate is first fitted to the true inverse depth
 * over the object, then compared). `truth` is view depth in centimetres, 0 outside the object.
 */
export interface DepthScore {
  pixels: number;
  /** Mean |estimate − truth| over the object, as a percentage of the object's own depth range. */
  errorPctOfDepthRange: number;
  meanAbsErrorCm: number;
  /** Pearson correlation between the estimate and the true inverse depth. */
  pearsonR: number;
}
export function scoreDepth(estimate: ArrayLike<number>, truth: ArrayLike<number>): DepthScore {
  const idx: number[] = [];
  for (let i = 0; i < truth.length; i++) if (truth[i] > 0) idx.push(i);
  const n = idx.length;
  if (n < 3) return { pixels: n, errorPctOfDepthRange: NaN, meanAbsErrorCm: NaN, pearsonR: NaN };
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const i of idx) {
    const x = estimate[i], y = 1 / truth[i];
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const den = n * sxx - sx * sx;
  const a = den ? (n * sxy - sx * sy) / den : 0;
  const b = (sy - a * sx) / n;
  let abs = 0, tmin = Infinity, tmax = 0;
  for (const i of idx) {
    const est = 1 / Math.max(a * estimate[i] + b, 1e-6);
    abs += Math.abs(est - truth[i]);
    tmin = Math.min(tmin, truth[i]);
    tmax = Math.max(tmax, truth[i]);
  }
  const mx = sx / n, my = sy / n;
  let cxy = 0, cxx = 0, cyy = 0;
  for (const i of idx) {
    const x = estimate[i] - mx, y = 1 / truth[i] - my;
    cxy += x * y;
    cxx += x * x;
    cyy += y * y;
  }
  return { pixels: n, errorPctOfDepthRange: (100 * (abs / n)) / (tmax - tmin || 1), meanAbsErrorCm: abs / n, pearsonR: cxx && cyy ? cxy / Math.sqrt(cxx * cyy) : NaN };
}
