/**
 * A GIF writer (PRD-008 stage D, ADR-015 "Stage D"): GIF89a, looping, written here in code with no
 * library. Each frame gets its own table of 256 colours, chosen from its pixels by median cut, with
 * a light ordered dither so that soft gradients (a studio backdrop) do not band; then it is packed
 * with LZW. Nothing is random: the same frames give the same file (RULES 29).
 *
 * A GIF has no sound, 256 colours a frame and times in hundredths of a second, and it is large for
 * what it shows. The editor says so where it offers it.
 */

/** A 4 × 4 ordered-dither pattern, as offsets either side of zero. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v - 7.5) / 16);
/** How strongly a pixel is nudged before it is matched to a colour (in levels of 255; half a 5-bit step). */
const DITHER = 4;

interface Box {
  r0: number;
  r1: number;
  g0: number;
  g1: number;
  b0: number;
  b1: number;
  count: number;
}

/** A frame's colours: up to 256 of them, how many, and which one each coarse colour (5 bits a channel) uses, filled in as they are asked for. */
export interface Palette {
  colors: Uint8Array;
  count: number;
  /** By coarse colour: the colour's number, or -1 until it has been worked out. */
  lookup: Int16Array;
}

/** Up to 256 colours for these pixels, chosen by median cut. */
export function palette(rgba: Uint8ClampedArray | Uint8Array, pixels: number): Palette {
  const hist = new Uint32Array(32768);
  for (let i = 0, p = 0; i < pixels; i++, p += 4) hist[((rgba[p] >> 3) << 10) | ((rgba[p + 1] >> 3) << 5) | (rgba[p + 2] >> 3)]++;
  const shrink = (b: Box): Box => {
    let r0 = 32, r1 = -1, g0 = 32, g1 = -1, b0 = 32, b1 = -1, count = 0;
    for (let r = b.r0; r <= b.r1; r++)
      for (let g = b.g0; g <= b.g1; g++)
        for (let bl = b.b0; bl <= b.b1; bl++) {
          const n = hist[(r << 10) | (g << 5) | bl];
          if (!n) continue;
          count += n;
          if (r < r0) r0 = r;
          if (r > r1) r1 = r;
          if (g < g0) g0 = g;
          if (g > g1) g1 = g;
          if (bl < b0) b0 = bl;
          if (bl > b1) b1 = bl;
        }
    return { r0, r1, g0, g1, b0, b1, count };
  };
  const boxes: Box[] = [shrink({ r0: 0, r1: 31, g0: 0, g1: 31, b0: 0, b1: 31, count: 0 })];
  while (boxes.length < 256) {
    // split the box that holds the most pixels and can still be split, across its longest side, at its median
    let pick = -1, most = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.count > most && (b.r1 > b.r0 || b.g1 > b.g0 || b.b1 > b.b0)) {
        most = b.count;
        pick = i;
      }
    }
    if (pick < 0) break;
    const b = boxes[pick];
    const dr = b.r1 - b.r0, dg = b.g1 - b.g0, db = b.b1 - b.b0;
    const axis = dg >= dr && dg >= db ? 1 : dr >= db ? 0 : 2;
    const lo = axis === 0 ? b.r0 : axis === 1 ? b.g0 : b.b0, hi = axis === 0 ? b.r1 : axis === 1 ? b.g1 : b.b1;
    let seen = 0, cut = lo;
    for (let v = lo; v < hi; v++) {
      for (let x = axis === 0 ? b.g0 : b.r0; x <= (axis === 0 ? b.g1 : b.r1); x++)
        for (let y = axis === 2 ? b.g0 : b.b0; y <= (axis === 2 ? b.g1 : b.b1); y++) seen += hist[axis === 0 ? (v << 10) | (x << 5) | y : axis === 1 ? (x << 10) | (v << 5) | y : (x << 10) | (y << 5) | v];
      cut = v;
      if (seen * 2 >= b.count) break;
    }
    const a = { ...b }, c = { ...b };
    if (axis === 0) {
      a.r1 = cut;
      c.r0 = cut + 1;
    } else if (axis === 1) {
      a.g1 = cut;
      c.g0 = cut + 1;
    } else {
      a.b1 = cut;
      c.b0 = cut + 1;
    }
    boxes.splice(pick, 1, shrink(a), shrink(c));
  }
  const colors = new Uint8Array(768);
  const live = boxes.filter((b) => b.count > 0);
  live.forEach((b, i) => {
    let r = 0, g = 0, bl = 0;
    for (let x = b.r0; x <= b.r1; x++)
      for (let y = b.g0; y <= b.g1; y++)
        for (let z = b.b0; z <= b.b1; z++) {
          const n = hist[(x << 10) | (y << 5) | z];
          if (!n) continue;
          // a coarse colour stands for the middle of its step
          r += n * (x * 8 + 4);
          g += n * (y * 8 + 4);
          bl += n * (z * 8 + 4);
        }
    colors[i * 3] = Math.round(r / b.count);
    colors[i * 3 + 1] = Math.round(g / b.count);
    colors[i * 3 + 2] = Math.round(bl / b.count);
  });
  return { colors, count: live.length, lookup: new Int16Array(32768).fill(-1) };
}

/** The nearest of the chosen colours to a coarse colour (worked out once for each one a frame uses, not for all 32,768). */
function nearest(p: Palette, v: number): number {
  const r = ((v >> 10) & 31) * 8 + 4, g = ((v >> 5) & 31) * 8 + 4, bl = (v & 31) * 8 + 4;
  const { colors, count } = p;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < count; i++) {
    const dr = r - colors[i * 3], dg = g - colors[i * 3 + 1], db = bl - colors[i * 3 + 2];
    const d = dr * dr + dg * dg + db * db;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return (p.lookup[v] = best);
}

/** Each pixel's colour number, with the ordered dither. */
export function indexFrame(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, pal: Palette): Uint8Array {
  const out = new Uint8Array(width * height);
  const lim = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const { lookup } = pal;
  for (let y = 0, p = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, p += 4, i++) {
      const d = BAYER[(y & 3) * 4 + (x & 3)] * DITHER;
      const v = ((lim(rgba[p] + d) >> 3) << 10) | ((lim(rgba[p + 1] + d) >> 3) << 5) | (lim(rgba[p + 2] + d) >> 3);
      const k = lookup[v];
      out[i] = k >= 0 ? k : nearest(pal, v);
    }
  return out;
}

/** The LZW table: an open hash of (the code so far, the next colour) to its code. Never more than 4,096 entries in 16,384 places. */
const HASH = 1 << 14;
const hashKeys = new Int32Array(HASH), hashCodes = new Int16Array(HASH);

/** LZW as GIF wants it: 8-bit colour numbers in, a stream of sub-blocks out (codes of 9 to 12 bits, a clear when the table fills). */
export function lzw(indices: Uint8Array): Uint8Array {
  // packed bytes, then cut into sub-blocks of at most 255
  let bytes = new Uint8Array(Math.max(1024, indices.length >> 1));
  let n = 0;
  let acc = 0, bits = 0;
  const emit = (code: number, size: number) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      if (n === bytes.length) {
        const more = new Uint8Array(bytes.length * 2);
        more.set(bytes);
        bytes = more;
      }
      bytes[n++] = acc & 255;
      acc >>>= 8;
      bits -= 8;
    }
  };
  const CLEAR = 256, END = 257;
  let size = 9, next = 258;
  hashKeys.fill(-1);
  emit(CLEAR, size);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let h = ((k << 6) ^ prefix) & (HASH - 1);
    while (hashKeys[h] !== -1 && hashKeys[h] !== key) h = (h + 1) & (HASH - 1);
    if (hashKeys[h] === key) {
      prefix = hashCodes[h];
      continue;
    }
    emit(prefix, size);
    if (next < 4096) {
      hashKeys[h] = key;
      hashCodes[h] = next++;
      // the reader's table is one entry behind: the width grows once the code after the last that fits has been used
      if (next > 1 << size && size < 12) size++;
    } else {
      emit(CLEAR, size);
      hashKeys.fill(-1);
      size = 9;
      next = 258;
    }
    prefix = k;
  }
  if (indices.length) emit(prefix, size);
  emit(END, size);
  if (bits > 0) emit(0, 8 - bits);
  const out = new Uint8Array(n + Math.ceil(n / 255) + 1);
  let o = 0;
  for (let at = 0; at < n; at += 255) {
    const len = Math.min(255, n - at);
    out[o++] = len;
    out.set(bytes.subarray(at, at + len), o);
    o += len;
  }
  out[o] = 0;
  return out;
}

const le16 = (v: number) => [v & 255, (v >> 8) & 255];

/** A frame's time in hundredths of a second, so that the times add up to the video's (frame `i` of a video at `fps`). */
export const gifDelay = (i: number, fps: number) => Math.max(2, Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps));

export class GifWriter {
  private parts: Uint8Array[] = [];
  readonly frames = { count: 0 };
  constructor(private width: number, private height: number) {
    // header; a screen of this size with no table of its own; then "play it for ever"
    this.parts.push(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, ...le16(width), ...le16(height), 0x70, 0, 0]));
    this.parts.push(Uint8Array.from([0x21, 0xff, 0x0b, ...Array.from("NETSCAPE2.0", (c) => c.charCodeAt(0)), 0x03, 0x01, 0, 0, 0]));
  }
  /** Add a frame: its pixels (RGBA, this writer's size), shown for `delay` hundredths of a second. */
  add(rgba: Uint8ClampedArray | Uint8Array, delay: number) {
    const pal = palette(rgba, this.width * this.height);
    const data = lzw(indexFrame(rgba, this.width, this.height, pal));
    const { colors } = pal;
    // how long it shows (and: leave it in place for the next); where it goes, with its own 256 colours; the colours; the pixels
    this.parts.push(Uint8Array.from([0x21, 0xf9, 0x04, 0x04, ...le16(delay), 0, 0]));
    this.parts.push(Uint8Array.from([0x2c, 0, 0, 0, 0, ...le16(this.width), ...le16(this.height), 0x87]));
    this.parts.push(colors, Uint8Array.from([8]), data);
    this.frames.count++;
  }
  get bytes() {
    return this.parts.reduce((n, p) => n + p.length, 0) + 1;
  }
  finish(): Blob {
    return new Blob([...this.parts.map((p) => p.buffer as ArrayBuffer), Uint8Array.from([0x3b]).buffer as ArrayBuffer], { type: "image/gif" });
  }
}
