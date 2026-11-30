/**
 * Picture products in the browser (PRD-005 R1–R9, ADR-006): open a picture file safely, keep the
 * original and the cut-out on this device, and read them back. Nothing here, or anywhere else,
 * sends a picture over the network: decoding uses the browser's own image decoder on bytes
 * already in memory, and storage is IndexedDB.
 */
import { contentKey, storeGet, storePrune, storePut } from "../localStore";
import { checkPicture, pictureName, workSize } from "./files";
import { hasCutout, maskFromAlpha, type Mask, type Raster } from "./raster";
import { analyse, type Silhouette } from "./silhouette";
import { readDepth, storeDepth, type DepthMap, type StoredDepth } from "../../relief/depthMap";

export type OpenResult =
  | { ok: true; name: string; original: Raster; hadCutout: boolean; reduced: boolean; sourceSize: [number, number] }
  | { ok: false; error: string };

const DECODE_TIMEOUT_MS = 15_000;
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Decode image bytes at the working size into RGBA. Rejects if the bytes are not a picture. */
async function decode(blob: Blob, w: number, h: number): Promise<Raster> {
  const size = workSize(w, h);
  // resizing while decoding keeps a huge photo from ever being held at full size
  const bmp = await withTimeout(createImageBitmap(blob, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high", premultiplyAlpha: "none" }), DECODE_TIMEOUT_MS);
  try {
    const c = document.createElement("canvas");
    c.width = size.width;
    c.height = size.height;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error("no 2d");
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, size.width, size.height);
    return { width: d.width, height: d.height, data: d.data };
  } finally {
    bmp.close();
  }
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** Open a picture the user picked or dropped. Never throws. */
export async function openPicture(file: File): Promise<OpenResult> {
  try {
    if (file.size === 0) return { ok: false, error: "The file is empty." };
    const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
    const check = checkPicture(head, file.size);
    if (!check.ok) return check;
    await pause(); // let the page draw before decoding
    let original: Raster;
    try {
      original = await decode(file, check.width, check.height);
    } catch (e) {
      const slow = e instanceof Error && e.message === "timeout";
      return { ok: false, error: slow ? "The picture took too long to open and was stopped." : "The picture is damaged and could not be opened." };
    }
    return {
      ok: true,
      name: pictureName(file.name),
      original,
      hadCutout: hasCutout(original),
      reduced: original.width !== check.width,
      sourceSize: [check.width, check.height],
    };
  } catch {
    return { ok: false, error: `The picture could not be read (${mb(file.size)}).` };
  }
}

/** PNG bytes of a raster (the browser's own encoder). */
export async function encodePng(r: Raster): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = r.width;
  c.height = r.height;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png"));
}

interface StoredPicture {
  name: string;
  original: Blob;
  cutout: Blob;
  /** Relief only: the depth map made on this device for the original (validated when read back). */
  depth?: StoredDepth;
  savedAt: string;
}

/**
 * Store a picture product on this device and make it ready for the turntable. `ready` is the
 * editor's own open picture (its analysis and prepared texture are reused, not recomputed).
 */
export async function savePicture(ready: OpenPicture): Promise<{ key: string; stored: boolean }> {
  const { name, original, cutout } = ready;
  const [o, c] = await Promise.all([encodePng(original), encodePng(cutout)]);
  const key = await contentKey(new Uint8Array(await c.arrayBuffer()));
  const stored = await storePut("pictures", key, { name, original: o, cutout: c, savedAt: new Date().toISOString(), ...(ready.depth ? { depth: storeDepth(ready.depth) } : {}) } satisfies StoredPicture);
  // the picture is ready for the turntable now, whether or not it could be stored
  entries.set(key, { status: "ready", picture: ready });
  emit();
  return { key, stored };
}

/** Remove stored pictures the current setup no longer refers to. */
export const prunePictures = (keep: string[]) => storePrune("pictures", keep);

/** The stored files, for export. */
export async function readPictureFiles(key: string): Promise<{ name: string; original: Blob; cutout: Blob; depth: DepthMap | null } | null> {
  const v = await storeGet<StoredPicture>("pictures", key);
  return v && v.original instanceof Blob && v.cutout instanceof Blob ? { name: v.name, original: v.original, cutout: v.cutout, depth: readDepth(v.depth) } : null;
}

/* ------------------------------------------------------------------ */
/* Pictures open in this session                                       */
/* ------------------------------------------------------------------ */

export interface OpenPicture {
  name: string;
  original: Raster;
  /** The cut-out: the original with the removed parts transparent. */
  cutout: Raster;
  mask: Mask;
  silhouette: Silhouette;
  /** Relief only: the estimated depth of the original, when there is one (a shared link has none). */
  depth?: DepthMap | null;
}
export type PictureEntry = { status: "loading" } | { status: "ready"; picture: OpenPicture } | { status: "missing"; error: string };

const entries = new Map<string, PictureEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const subscribePictures = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const pictureEntry = (key: string | null): PictureEntry | null => (key ? (entries.get(key) ?? null) : null);

/** Make sure a stored picture is open, reading it back from this device if needed. */
export function ensurePicture(key: string, name: string) {
  if (entries.has(key)) return;
  entries.set(key, { status: "loading" });
  emit();
  void (async () => {
    const stored = await readPictureFiles(key);
    let entry: PictureEntry = { status: "missing", error: `"${name}" is not on this device (it may have come in a shared link, or been removed). Upload the same picture to restore it.` };
    if (stored) {
      // stored data is untrusted too: the same checks as a fresh file
      const [o, c] = await Promise.all([
        openPicture(new File([stored.original], "original.png", { type: "image/png" })),
        openPicture(new File([stored.cutout], "cutout.png", { type: "image/png" })),
      ]);
      if (o.ok && c.ok && c.original.width === o.original.width && c.original.height === o.original.height) {
        const mask = maskFromAlpha(c.original);
        entry = { status: "ready", picture: { name: stored.name, original: o.original, cutout: c.original, mask, silhouette: analyse(c.original, mask), depth: stored.depth } };
      } else {
        entry = { status: "missing", error: `"${name}" could not be opened again. ${!o.ok ? o.error : !c.ok ? c.error : "Its files do not match."}` };
      }
    }
    entries.set(key, entry);
    emit();
  })();
}
