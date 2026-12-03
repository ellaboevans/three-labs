/**
 * Checks on a picture file before it is decoded, and the zip used to export a product. Pure.
 */
import { imageSize } from "../glbValidate";

export const PICTURE_LIMITS = {
  /** Whole file. */
  maxBytes: 25 * 1024 * 1024,
  /** Refused above this on either side, before decoding. */
  maxSide: 16384,
  /** Refused above this many pixels, before decoding (a 40-megapixel photo is about 160 MB decoded). */
  maxPixels: 50_000_000,
  /** The picture is worked on at most this large on its longer side; larger ones are reduced when opened. */
  workSide: 1536,
  /** Too small to make anything of. */
  minSide: 32,
  nameLength: 80,
} as const;

export type PictureFormat = "png" | "jpeg" | "webp";
export type PictureCheck = { ok: true; format: PictureFormat; width: number; height: number } | { ok: false; error: string };

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** What kind of file the first bytes say this is. */
export function sniff(b: Uint8Array): PictureFormat | "glb" | "gltf" | "gif" | "svg" | "other" {
  const s = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length >= 8 && b[0] === 0x89 && s(1, 3) === "PNG") return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 12 && s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return "webp";
  if (b.length >= 4 && s(0, 4) === "glTF") return "glb";
  if (b.length >= 6 && s(0, 3) === "GIF") return "gif";
  const head = s(0, Math.min(b.length, 256)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  if (head.startsWith("{")) return "gltf";
  return "other";
}

/**
 * Check a picture from its size and first bytes (64 KB is plenty for any header). Never throws.
 * Decoding happens afterwards; a file that passes here can still turn out to be damaged.
 */
export function checkPicture(head: Uint8Array, fileSize: number, use: "product" | "overlay" = "product"): PictureCheck {
  const L = PICTURE_LIMITS;
  if (fileSize === 0) return { ok: false, error: "The file is empty." };
  if (fileSize > L.maxBytes) return { ok: false, error: `The picture is ${mb(fileSize)}. The limit is ${mb(L.maxBytes)}.` };
  const kind = sniff(head);
  if (kind === "gif" || kind === "svg") return { ok: false, error: `${kind.toUpperCase()} pictures are not supported. Save it as a PNG (with transparency if you can), JPEG or WebP.` };
  if (kind !== "png" && kind !== "jpeg" && kind !== "webp") return { ok: false, error: "This is not a PNG, JPEG or WebP picture." };
  let size: { w: number; h: number } | null = null;
  try {
    size = imageSize(head);
  } catch {
    size = null;
  }
  if (!size || !(size.w > 0) || !(size.h > 0)) return { ok: false, error: "The picture is damaged: its size could not be read." };
  if (Math.max(size.w, size.h) > L.maxSide || size.w * size.h > L.maxPixels) {
    return { ok: false, error: `The picture is ${size.w} × ${size.h} pixels, too large to open here. Make it smaller than ${L.maxSide} pixels on a side and ${L.maxPixels / 1e6} megapixels.` };
  }
  if (Math.min(size.w, size.h) < L.minSide) return { ok: false, error: `The picture is ${size.w} × ${size.h} pixels, too small to ${use === "overlay" ? "use" : "make a product from"}.` };
  return { ok: true, format: kind, width: size.w, height: size.h };
}

/** The size to work at: the picture's own, or reduced so its longer side is `workSide`. */
export function workSize(w: number, h: number): { width: number; height: number } {
  const k = Math.min(1, PICTURE_LIMITS.workSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** A display name from a file name. */
export function pictureName(fileName: string): string {
  const base = fileName.replace(/[\u0000-\u001f]/g, "").replace(/\.[a-z0-9]{1,5}$/i, "").trim();
  return (base || "My product").slice(0, PICTURE_LIMITS.nameLength);
}

/* ------------------------------------------------------------------ */
/* Zip (stored, no compression): the export format (ADR-006 §9)        */
/* ------------------------------------------------------------------ */

let crcTable: Uint32Array | null = null;
export function crc32(b: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip file of the given entries, stored without compression (PNG and GLB are already compact). */
export function makeZip(files: { name: string; data: Uint8Array }[], date: Date): Uint8Array {
  const enc = new TextEncoder();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // names are UTF-8
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, day, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, day, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, f.data);
    centrals.push(central);
    offset += local.length + f.data.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let o = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, o);
    o += part.length;
  }
  return out;
}
