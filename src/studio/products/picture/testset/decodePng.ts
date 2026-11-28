/**
 * Tests only (Node): decode an 8-bit PNG (greyscale, RGB, RGBA, palette; not interlaced) into RGBA,
 * so `npm test` can classify the test-set pictures without a dependency.
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import type { Raster } from "../raster";

export function decodePng(file: string): Raster {
  const b = readFileSync(file);
  let o = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0;
  const idat: Buffer[] = [];
  let palette: Buffer | null = null, trns: Buffer | null = null;
  while (o < b.length) {
    const len = b.readUInt32BE(o), kind = b.toString("ascii", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len);
    if (kind === "IHDR") {
      w = d.readUInt32BE(0);
      h = d.readUInt32BE(4);
      depth = d[8];
      type = d[9];
      interlace = d[12];
    } else if (kind === "PLTE") palette = d;
    else if (kind === "tRNS") trns = d;
    else if (kind === "IDAT") idat.push(d);
    o += 12 + len;
  }
  if (depth !== 8 || interlace) throw new Error(`unsupported PNG (${depth}-bit, interlace ${interlace})`);
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type as 0 | 2 | 3 | 4 | 6];
  if (!bpp) throw new Error(`unsupported colour type ${type}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = new Uint8ClampedArray(w * h * 4);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      cur[x] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const q = (y * w + x) * 4, s = x * bpp;
      if (type === 6) out.set(cur.subarray(s, s + 4), q);
      else if (type === 2) out.set([cur[s], cur[s + 1], cur[s + 2], 255], q);
      else if (type === 0) out.set([cur[s], cur[s], cur[s], 255], q);
      else if (type === 4) out.set([cur[s], cur[s], cur[s], cur[s + 1]], q);
      else {
        const i = cur[s];
        out.set([palette![i * 3], palette![i * 3 + 1], palette![i * 3 + 2], trns && i < trns.length ? trns[i] : 255], q);
      }
    }
    [prev, cur] = [cur, prev];
  }
  return { width: w, height: h, data: out };
}
